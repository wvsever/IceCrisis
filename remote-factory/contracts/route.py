"""REF-02 read-only routing. Never checkout or execute request-branch content."""
from __future__ import annotations

import argparse
import json
import re
import subprocess
from pathlib import Path
from typing import Any

from validate import REGISTRY, validate_request

REPOSITORY = "wvsever/IceCrisis"
BRANCH = re.compile(r"remote-factory/requests/[A-Za-z0-9][A-Za-z0-9_-]{3,63}")
PATH = re.compile(r"factory-requests/rf-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.json")
SHA = re.compile(r"[0-9a-f]{40}")
DIGEST = re.compile(r"[0-9a-f]{64}")
MAX_BRANCH_COMMITS = 128
ENTRY = REGISTRY["operations"]["visual.capture"]
WORKFLOW = "arctic-leap-visual-playtesting.yml"
# Hard stop, not an environment-variable or requester-controlled toggle.
ACTIVATED = False


class RouteError(ValueError):
    pass


def exact(value: Any, pattern: re.Pattern) -> str:
    if not isinstance(value, str) or not pattern.fullmatch(value):
        raise RouteError("invalid transport identifier")
    return value


class Git:
    def __init__(self, cwd: Path):
        self.cwd = cwd

    def run(self, *args: str) -> bytes:
        return subprocess.run(["git", *args], cwd=self.cwd, check=True,
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                              timeout=60).stdout

    def ancestor(self, ancestor: str, descendant: str) -> bool:
        result = subprocess.run(["git", "merge-base", "--is-ancestor", ancestor, descendant],
                                cwd=self.cwd, capture_output=True, timeout=60)
        if result.returncode not in (0, 1):
            raise RouteError("cannot verify ancestry")
        return result.returncode == 0

    def commit(self, sha: str) -> str:
        exact(sha, SHA)
        if self.run("cat-file", "-t", sha).strip() != b"commit":
            raise RouteError("not a commit")
        return sha


def push_identity(event: dict, event_sha: str) -> tuple[str, str]:
    """Bind immutable push identity; sender is NOT authorization."""
    if (event.get("repository", {}).get("full_name") != REPOSITORY
            or event.get("deleted") is not False or event.get("forced") is not False):
        raise RouteError("wrong repository, deletion or forced push")
    ref = event.get("ref", "")
    if not isinstance(ref, str) or not ref.startswith("refs/heads/"):
        raise RouteError("not a branch push")
    branch = exact(ref.removeprefix("refs/heads/"), BRANCH)
    commit = exact(event.get("after"), SHA)
    if commit != exact(event_sha, SHA) or commit == "0" * 40:
        raise RouteError("push SHA mismatch")
    return branch, commit


def discover(git: Git, branch: str, commit: str, tip: str, main: str) -> list[dict]:
    """Pinned push/recovery snapshot; never attribute older commits to current actor.

    All branch commits must be linear, append-only, request-only. Bound each
    commit and whole history before reading request blobs. A later branch tip
    is allowed only if the pinned event commit remains its ancestor.
    """
    exact(branch, BRANCH)
    for sha in (commit, tip, main):
        git.commit(sha)
    if not git.ancestor(commit, tip):
        raise RouteError("pinned commit not on fetched request branch")
    base = git.run("merge-base", "--all", main, commit).decode("ascii").splitlines()
    if len(base) != 1:
        raise RouteError("non-unique trusted merge base")
    base = exact(base[0], SHA)
    if git.run("ls-tree", base, "--", "factory-requests"):
        raise RouteError("trusted base contains request namespace")
    history = git.run("rev-list", "--reverse", "--parents",
                      f"--max-count={MAX_BRANCH_COMMITS + 1}", f"{base}..{commit}").decode("ascii").splitlines()
    if len(history) > MAX_BRANCH_COMMITS:
        raise RouteError("request branch history exceeds limit")
    previous = base
    pending = []
    for line in history:
        parts = line.split()
        if len(parts) != 2 or parts[1] != previous:
            raise RouteError("request history must be linear")
        current = exact(parts[0], SHA)
        changes = git.run("diff", "--name-status", "-z", "--no-renames", previous, current)
        fields = changes.split(b"\0")
        if fields[-1] != b"" or len(fields) % 2 != 1:
            raise RouteError("malformed Git change inventory")
        if not 1 <= (len(fields) - 1) // 2 <= ENTRY["limits"]["maxRequestsPerCommit"]:
            raise RouteError("invalid request batch size")
        for status, raw_path in zip(fields[0:-1:2], fields[1:-1:2]):
            if status != b"A":
                raise RouteError("request branches may only add files")
            path = exact(raw_path.decode("ascii"), PATH)
            row = git.run("ls-tree", "-z", current, "--", path)
            match = re.fullmatch(rb"100644 blob ([0-9a-f]{40})\t([^\0]+)\0", row)
            if not match or match[2] != raw_path:
                raise RouteError("request must be an ordinary non-executable blob")
            blob = match[1].decode("ascii")
            size = int(git.run("cat-file", "-s", blob))
            if size > ENTRY["limits"]["maxRequestBytes"]:
                raise RouteError("request exceeds byte limit")
            raw = git.run("cat-file", "blob", blob)
            if len(raw) != size:
                raise RouteError("incomplete request bytes")
            request, digest = validate_request(raw, branch, path)
            if not git.ancestor(request["baseCommit"], main) or not git.ancestor(request["baseCommit"], base):
                raise RouteError("request base is not trusted branch ancestry")
            pending.append({"request": request, "requestSha256": digest,
                            "requestCommit": current, "requestBlob": blob,
                            "branch": branch, "path": path})
        previous = current
    if previous != commit:
        raise RouteError("incomplete request history")
    return pending


def dispatch_plan(row: dict, resolved: dict, main: str) -> dict:
    """Pure plan for REF-04's durable intent; not admission or a network call.

    REF-05 supplies a trusted verified resolution, never the request itself.
    Caller must verify ancestry, eligibility and artifact hashes separately.
    """
    request = row["request"]
    if (request["operation"] != "visual.capture" or ENTRY["workflow"] != WORKFLOW
            or ENTRY["dispatchRef"] != "main"):
        raise RouteError("unregistered workflow")
    exact(main, SHA)
    for key in ("gameCommit", "selectionCommit"):
        exact(resolved[key], SHA)
    for key in ("revision", "glbSha256", "levelsSha256"):
        exact(resolved[key], DIGEST)
    if "selection" in request["parameters"] and any(
            resolved[k] != v for k, v in request["parameters"]["selection"].items()):
        raise RouteError("resolved selection differs from requested selection")
    fixed = ENTRY["fixedInputs"]
    if fixed != {"model_stage": "DEV", "profile": "comprehensive",
                 "catalogue_slice": "adult-dev-initial", "backend": "both",
                 "build_run": "off", "resource_report": False}:
        raise RouteError("unexpected registry mapping")
    mapping = ENTRY["resolvedInputMapping"]
    if mapping != {"commit": "gameCommit", "model_revision": "revision",
                   "model_selection_commit": "selectionCommit"}:
        raise RouteError("unexpected resolved input mapping")
    digest = exact(row["requestSha256"], DIGEST)
    request_id = exact(request["requestId"], re.compile(PATH.pattern.removeprefix("factory-requests/").removesuffix(r"\.json")))
    correlation = f"{request_id}:{digest}"
    return {"workflow": WORKFLOW, "ref": "main", "trustedMainCommit": main,
            "requestCommit": exact(row["requestCommit"], SHA), "requestSha256": digest,
            "correlationKey": correlation, "expectedRunName": f"REF {correlation}",
            "inputs": {**fixed, **{name: resolved[key] for name, key in mapping.items()}},
            "dispatchEnabled": False}


def correlate(plan: dict, runs: list[dict]) -> dict | None:
    """Only exact, unique correlation can be reconciled; never resend on None."""
    matches = [r for r in runs if r.get("display_title") == plan["expectedRunName"]
               and r.get("event") == "workflow_dispatch"
               and r.get("head_branch") == "main"
               and r.get("head_sha") == plan["trustedMainCommit"]
               and r.get("path") == f".github/workflows/{WORKFLOW}"]
    if len(matches) > 1:
        raise RouteError("ambiguous downstream correlation")
    if not matches:
        return None
    run = matches[0]
    for key in ("id", "run_attempt"):
        if type(run.get(key)) is not int or run[key] < 1:
            raise RouteError("invalid run identity")
    return {"workflow": WORKFLOW, "runId": run["id"], "attempt": run["run_attempt"]}


def main() -> None:
    parser = argparse.ArgumentParser(description="Inactive REF-02 read-only snapshot inspection")
    parser.add_argument("--repo", type=Path, default=Path.cwd())
    parser.add_argument("--branch", required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--tip", required=True)
    parser.add_argument("--main", required=True)
    args = parser.parse_args()
    rows = discover(Git(args.repo), args.branch, args.commit, args.tip, args.main)
    # No claims, responses, actor attribution, dispatch or privileged effects.
    print(json.dumps({"dispatchEnabled": ACTIVATED, "requests": [
        {k: v for k, v in row.items() if k != "request"} for row in rows
    ]}, sort_keys=True))


if __name__ == "__main__":
    main()
