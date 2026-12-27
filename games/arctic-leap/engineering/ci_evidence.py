"""Read-only, bounded exact-head workflow observations, not merge authorization."""
import re
import time
from discovery import REPO, SHA
from ledger import require, issue_id, canonical, open_pr_paths
from registration import observe_registration

MAX_RUNS=200
WORKFLOW_PATH=re.compile(r"\.github/workflows/[A-Za-z0-9_.-]+\.ya?ml")

def positive(value):
    require(type(value) is int and 0<value<=9223372036854775807,"INVALID_RUN_ID")
    return value

def read_ci_policy(policy):
    """Operator supplies a nonempty explicit required workflow set per issue."""
    require(isinstance(policy,dict) and len(policy)<=500,"INVALID_CI_POLICY")
    result={}
    for issue,rules in policy.items():
        issue_id(issue)
        require(issue!=70 and isinstance(rules,list) and 0<len(rules)<=32,"INVALID_CI_POLICY")
        out=[]
        for rule in rules:
            require(isinstance(rule,dict) and set(rule)=={"workflowId","path"},"INVALID_CI_POLICY")
            positive(rule["workflowId"])
            require(isinstance(rule["path"],str) and WORKFLOW_PATH.fullmatch(rule["path"]),
                    "INVALID_CI_POLICY")
            out.append(dict(rule))
        require(len({x["workflowId"] for x in out})==len(out) and
                len({x["path"] for x in out})==len(out),"INVALID_CI_POLICY")
        result[issue]=sorted(out,key=lambda x:x["workflowId"])
    return result

def inventory(api, head):
    require(isinstance(head,str) and SHA.fullmatch(head),"INVALID_REVISION")
    found={}
    total=None
    for page in range(1,4):
        value=api.get(f"actions/runs?head_sha={head}&event=pull_request&per_page=100&page={page}")
        require(isinstance(value,dict),"INVALID_RUN_PAGE")
        n=value.get("total_count")
        rows=value.get("workflow_runs")
        require(type(n) is int and 0<=n<=MAX_RUNS and
                isinstance(rows,list) and len(rows)<=100,"RUN_INVENTORY_LIMIT")
        require(total is None or total==n,"CI_INVENTORY_DRIFT")
        total=n
        for row in rows:
            require(isinstance(row,dict),"INVALID_RUN")
            ident=positive(row.get("id"))
            require(ident not in found,"DUPLICATE_RUN")
            found[ident]=row
        if len(rows)<100:
            require(len(found)==total,"INCOMPLETE_RUN_INVENTORY")
            return found
    raise ValueError("INCOMPLETE_RUN_INVENTORY")

def summary(row, pr, head, base, branch):
    ident=positive(row.get("id"))
    workflow=positive(row.get("workflow_id"))
    number=positive(row.get("run_number"))
    attempt=positive(row.get("run_attempt"))
    require(row.get("head_sha")==head and row.get("head_branch")==branch
            and row.get("event")=="pull_request"
            and (row.get("repository") or {}).get("full_name")==REPO
            and (row.get("head_repository") or {}).get("full_name")==REPO,
            "RUN_BINDING_MISMATCH")
    require(isinstance(row.get("path"),str) and isinstance(row.get("status"),str)
            and isinstance(row.get("updated_at"),str),"INVALID_RUN")
    conclusion=row.get("conclusion")
    require(conclusion is None or isinstance(conclusion,str),"INVALID_RUN")
    links=row.get("pull_requests")
    require(isinstance(links,list) and len(links)<=100,"INVALID_RUN_ASSOCIATIONS")
    binding="head-branch-only"
    if links:
        # Never turn an explicit conflicting PR/base association into success.
        matching=[x for x in links if isinstance(x,dict) and x.get("number")==pr
                  and (x.get("head") or {}).get("sha")==head
                  and (x.get("base") or {}).get("sha")==base
                  and (x.get("base") or {}).get("ref")=="main"]
        binding="explicit-pr-base" if len(matching)==1 and len(links)==1 else "association-mismatch"
    return dict(runId=ident,workflowId=workflow,runNumber=number,attempt=attempt,
                path=row["path"],status=row["status"],conclusion=conclusion,
                binding=binding,updatedAt=row["updated_at"])

def select(rows, required, pr, head, base, branch):
    selected=[]
    for rule in required:
        matches=[row for row in rows.values() if row.get("workflow_id")==rule["workflowId"]]
        if not matches:
            selected.append(dict(rule,status="missing",conclusion=None,binding="none"))
            continue
        candidates=[summary(row,pr,head,base,branch) for row in matches]
        require(len({x["runNumber"] for x in candidates})==len(candidates),"DUPLICATE_RUN_NUMBER")
        latest=max(candidates,key=lambda x:x["runNumber"])
        require(latest["path"]==rule["path"],"WORKFLOW_PATH_MISMATCH")
        selected.append(latest)
    return selected

def observe_ci(api, session, required, original, *, issue, fence, pr, head, base, clock=time.time):
    started=int(clock())
    rules=read_ci_policy({issue:required})[issue]
    args=dict(issue=issue,fence=fence,pr=pr,head=head,base=base,clock=clock)
    current=observe_registration(api,session,**args)
    require(open_pr_paths(current)==open_pr_paths(original),"REGISTRATION_DRIFT")
    branch=current["branch"]
    first=inventory(api,head)
    runs=select(first,rules,pr,head,base,branch)
    for run in runs:
        if "runId" in run:
            detail=api.get(f'actions/runs/{run["runId"]}')
            require(summary(detail,pr,head,base,branch)==run,"CI_INVENTORY_DRIFT")
    second=inventory(api,head)
    require(set(first)==set(second) and
            select(second,rules,pr,head,base,branch)==runs,"CI_INVENTORY_DRIFT")
    after=observe_registration(api,session,**args)
    require(open_pr_paths(after)==open_pr_paths(current) and after["branch"]==branch,
            "REGISTRATION_DRIFT")
    require(0<=int(clock())-started<=50,"DISCOVERY_EXPIRED")
    return dict(kind="engineering-ci-observation-v1",observedAt=started,
                registration=current,required=rules,runs=runs)
