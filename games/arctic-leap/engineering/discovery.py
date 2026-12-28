"""Read-only GitHub discovery for the trusted engineering allocator.

No production imports, GitHub writes, agent credentials or network listener.
The operator supplies policy; GitHub prose is not authority.
"""
import json
import re
import time
from urllib.request import Request, build_opener, HTTPRedirectHandler
from ledger import require, issue_id, paths, open_pr_paths, canonical

REPO = "wvsever/IceCrisis"
SHA = re.compile(r"[a-f0-9]{40}")
MAX_CALLS = 160
MAX_BYTES = 4 * 1024 * 1024

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

class GitHub:
    """Fixed repository, GET only, bounded response and call count."""
    def __init__(self, token):
        require(isinstance(token, str) and token and not any(c.isspace() for c in token),
                "READ_TOKEN_REQUIRED")
        self.token = token
        self.opener = build_opener(NoRedirect())
        self.calls = 0
        self.deadline = time.monotonic() + 50

    def get(self, path):
        require(re.fullmatch(r"(?:(?:issues|pulls)(?:/[0-9]+(?:/files|/events)?)?|actions/runs(?:/[0-9]+)?|branches/main|git/(?:commits|trees)/[a-f0-9]{40})(?:\?[a-zA-Z0-9_=&]+)?", path),
                "INVALID_API_PATH")
        remaining = self.deadline - time.monotonic()
        require(self.calls < MAX_CALLS and remaining > 0, "DISCOVERY_BUDGET")
        self.calls += 1
        request = Request("https://api.github.com/repos/" + REPO + "/" + path,
                          headers={"Authorization": "Bearer " + self.token,
                                   "Accept": "application/vnd.github+json",
                                   "X-GitHub-Api-Version": "2022-11-28",
                                   "User-Agent": "arctic-engineering-discovery"})
        with self.opener.open(request, timeout=min(5, remaining)) as response:
            data = response.read(MAX_BYTES + 1)
        require(len(data) <= MAX_BYTES and time.monotonic() <= self.deadline,
                "DISCOVERY_BUDGET")
        return json.loads(data)

def pages(api, path, limit, key):
    """Require a terminal short page, unique identities, and bounded size."""
    out = {}
    for page in range(1, limit // 100 + 2):
        sep = "&" if "?" in path else "?"
        rows = api.get(f"{path}{sep}per_page=100&page={page}")
        require(isinstance(rows, list) and len(rows) <= 100, "INVALID_PAGE")
        for row in rows:
            require(isinstance(row, dict), "INVALID_PAGE_ROW")
            ident = key(row)
            require(ident not in out, "DUPLICATE_PAGE_ENTRY")
            out[ident] = row
            require(len(out) <= limit, "DISCOVERY_LIMIT")
        if len(rows) < 100:
            return out
    raise ValueError("INCOMPLETE_PAGINATION")

def number(row):
    return issue_id(row.get("number"))

def pr_binding(row):
    require(row.get("state") == "open", "PR_NOT_OPEN")
    head, base = row["head"], row["base"]
    require(all(isinstance(x.get("sha"), str) and SHA.fullmatch(x["sha"])
                for x in (head, base)), "INVALID_PR_REVISION")
    require((base.get("repo") or {}).get("full_name") == REPO,
            "UNEXPECTED_PR_REPOSITORY")
    require(isinstance(base.get("ref"), str) and isinstance(row.get("updated_at"), str),
            "INVALID_PR_BINDING")
    return (head["sha"], base["sha"], base["ref"], row["updated_at"])

def discovery_pr_binding(row):
    head=row["head"]
    return (pr_binding(row),head.get("ref"),(head.get("repo") or {}).get("full_name"))

def engineering_issue_from_branch(row):
    head=row["head"]
    if (head.get("repo") or {}).get("full_name")!=REPO:
        return None
    branch=head.get("ref")
    match=re.fullmatch(r"arctic-leap/engineering/([1-9][0-9]{0,9})/[1-9][0-9]{0,18}/[a-f0-9]{64}",branch or "")
    if match is None:
        return None
    return issue_id(int(match.group(1)))

def issue_binding(row):
    require(row.get("state") == "open" and isinstance(row.get("updated_at"), str),
            "INVALID_ISSUE_BINDING")
    return canonical({k: row.get(k) for k in
                      ("state", "updated_at", "title", "body", "labels", "assignees")})

def file_name(row):
    value = row.get("filename")
    require(isinstance(value, str) and value, "INVALID_CHANGED_FILE")
    return value

def read_policy(policy):
    """Strict operator allowlist; unclassified issues are reported, not claimed."""
    require(isinstance(policy, dict) and len(policy) <= 500, "INVALID_POLICY")
    result = {}
    for n, rule in policy.items():
        issue_id(n)
        require(n != 70 and isinstance(rule, dict) and
                set(rule) == {"scope", "priority", "dependencies"}, "INVALID_POLICY")
        scope = paths(rule["scope"])
        priority = rule["priority"]
        deps = rule["dependencies"]
        require(type(priority) is int and 0 <= priority <= 100 and
                isinstance(deps, list) and len(deps) <= 64, "INVALID_POLICY")
        for dep in deps:
            issue_id(dep)
        require(n not in deps and len(set(deps)) == len(deps), "INVALID_DEPENDENCIES")
        result[n] = dict(scope=scope, priority=priority, dependencies=deps)
    return result

def discover(api, policy, clock=time.time, dependency_verifier=None):
    """Trusted adapter snapshot; double-read detects observed drift, not an atomic GitHub view.

    Dependencies remain blocked unless a trusted acceptance provider verifies them.
    No issue becomes eligible merely because GitHub calls it closed.
    """
    rules = read_policy(policy)
    started = int(clock())
    all_issues = pages(api, "issues?state=open&sort=created&direction=asc", 500, number)
    prs = pages(api, "pulls?state=open&sort=created&direction=asc", 100, number)
    issues = {n: row for n, row in all_issues.items() if "pull_request" not in row}
    issue_keys = {n: issue_binding(row) for n, row in issues.items()}
    pr_keys = {n: discovery_pr_binding(row) for n, row in prs.items()}
    changed = set()
    mentioned = set()
    for n, row in prs.items():
        detail = api.get(f"pulls/{n}")
        require(number(detail) == n and discovery_pr_binding(detail) == pr_keys[n], "PR_DRIFT")
        count = detail.get("changed_files")
        require(type(count) is int and 0 <= count < 3000, "PR_FILE_LIMIT")
        files = pages(api, f"pulls/{n}/files", min(count, 2999), file_name)
        require(len(files) == count, "INCOMPLETE_PR_FILES")
        for name, file in files.items():
            changed.add(name)
            if file.get("status") in ("renamed","copied"):
                previous = file.get("previous_filename")
                require(isinstance(previous, str) and previous, "MISSING_RENAME_SOURCE")
                changed.add(previous)
            if len(changed) > 5000:
                raise ValueError("PR_PATH_LIMIT")
        after = api.get(f"pulls/{n}")
        require(number(after) == n and discovery_pr_binding(after) == pr_keys[n] and
                after.get("changed_files") == count, "PR_DRIFT")
        bound_issue=engineering_issue_from_branch(detail)
        if bound_issue is not None:
            mentioned.add(bound_issue)
        # A mention is only conservative blocking evidence, never verified closure.
        for value in (detail.get("body"), detail.get("title")):
            if isinstance(value, str):
                mentioned.update(int(x) for x in re.findall(r"(?<!\w)#([1-9][0-9]{0,9})\b", value))
                mentioned.update(int(x) for x in re.findall(
                    r"https://github\.com/wvsever/IceCrisis/issues/([1-9][0-9]{0,9})\b", value, re.I))
    needed=sorted({dep for n in issues if n in rules
                   for dep in rules[n]["dependencies"] if dep not in issues})
    verified={} if dependency_verifier is None else dependency_verifier(api,needed,set(issues))
    require(isinstance(verified,dict) and set(verified)<=set(needed),"INVALID_DEPENDENCY_EVIDENCE")
    final_prs = pages(api, "pulls?state=open&sort=created&direction=asc", 100, number)
    require({n: discovery_pr_binding(row) for n, row in final_prs.items()} == pr_keys, "PR_INVENTORY_DRIFT")
    final_all = pages(api, "issues?state=open&sort=created&direction=asc", 500, number)
    require({n: issue_binding(row) for n, row in final_all.items()
             if "pull_request" not in row} == issue_keys, "ISSUE_INVENTORY_DRIFT")
    observed = int(clock())
    require(0 <= observed - started <= 50, "DISCOVERY_EXPIRED")
    rows = []
    for n in sorted(issues):
        rule = rules.get(n)
        if not rule or n == 70:
            continue
        rows.append(dict(issue=n, scope=rule["scope"], priority=rule["priority"],
                         eligible=True, openPR=n in mentioned,
                         dependenciesSatisfied=all(dep in verified for dep in rule["dependencies"])))
    snapshot = dict(complete=True, observedAt=started, openPRPathsComplete=True,
                    openPRPaths=sorted(changed), openPRNumbers=sorted(prs), issues=rows)
    if verified:
        snapshot["dependencyEvidence"]={str(n):verified[n] for n in sorted(verified)}
    open_pr_paths(snapshot)
    require(len(canonical(snapshot)) <= 450000, "SNAPSHOT_LIMIT")
    return {"snapshot": snapshot,
            "unclassifiedIssues": sorted(set(issues) - set(rules)),
            "dependencyBlockedIssues": sorted(r["issue"] for r in rows if not r["dependenciesSatisfied"]),
            "openPRHeads": {str(n): list(pr_keys[n][0][:3]) for n in sorted(prs)},
            "durationSeconds": observed-started}
