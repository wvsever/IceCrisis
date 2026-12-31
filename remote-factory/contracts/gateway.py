"""Inactive native gateway entry point. Read-only; no dispatch or admission."""
import json
import os
from pathlib import Path

from route import ACTIVATED, BRANCH, SHA, Git, discover, exact, push_identity, RouteError


def main():
    if not ACTIVATED:
        raise RouteError("REF gateway is disabled; owner/security qualification required")
    # Future activation must be a reviewed change, not a requester-controlled input.
    git = Git(Path.cwd())
    event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_bytes())
    main_sha = exact(git.run("rev-parse", "HEAD").decode().strip(), SHA)
    if os.environ.get("GITHUB_EVENT_NAME") == "push":
        branch, commit = push_identity(event, os.environ["GITHUB_SHA"])
    elif os.environ.get("GITHUB_EVENT_NAME") == "workflow_dispatch":
        if os.environ.get("GITHUB_REF") != "refs/heads/main":
            raise RouteError("recovery requires main")
        if event.get("repository", {}).get("full_name") != "wvsever/IceCrisis":
            raise RouteError("wrong repository")
        branch = exact(event["inputs"]["request_branch"], BRANCH)
        commit = exact(event["inputs"]["request_commit"], SHA)
    else:
        raise RouteError("unsupported event")
    # Branch grammar excludes refspec and argument injection. Fetch data only.
    tracking = "refs/remotes/origin/" + branch
    git.run("fetch", "--no-tags", "origin", f"+refs/heads/{branch}:{tracking}")
    tip = exact(git.run("rev-parse", tracking).decode().strip(), SHA)
    rows = discover(git, branch, commit, tip, main_sha)
    # This is discovery only. No current-push actor attribution for old requests.
    print(json.dumps({"dispatchEnabled": False, "requestCount": len(rows),
                      "requestCommits": sorted({r["requestCommit"] for r in rows})}))


if __name__ == "__main__":
    main()
