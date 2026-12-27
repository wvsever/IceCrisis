"""Read-only exact PR registration evidence; no GitHub or production writes."""
from discovery import REPO, pr_binding, number, pages, file_name
from ledger import require, engineering_branch, open_pr_paths, issue_id
import time

def binding(row, pr, branch, head, base):
    require(number(row)==pr and pr_binding(row)[:3]==(head,base,"main"),
            "PR_BINDING_MISMATCH")
    h=row["head"]
    require((h.get("repo") or {}).get("full_name")==REPO and h.get("ref")==branch,
            "PR_BINDING_MISMATCH")
    require(row.get("draft") is False,"PR_NOT_READY")
    count=row.get("changed_files")
    require(type(count) is int and 0<count<3000,"PR_FILE_LIMIT")
    return (pr_binding(row),h["ref"],count,row["draft"])

def observe_registration(api, session, *, issue, fence, pr, head, base, clock=time.time):
    """Observe only the requested same-repository PR and both sides of renames.

    The branch namespace binds a claim, not exclusive GitHub authorship.
    GitHub can change after the final observation; no atomic remote lock exists.
    """
    issue_id(issue); issue_id(pr)
    require(issue!=70,"ISSUE_NOT_AUTHORIZED")
    started=int(clock())
    branch=engineering_branch(session,issue,fence)
    first=binding(api.get(f"pulls/{pr}"),pr,branch,head,base)
    count=first[2]
    files=pages(api,f"pulls/{pr}/files",count,file_name)
    require(len(files)==count,"INCOMPLETE_PR_FILES")
    changed=set()
    for name,row in files.items():
        status=row.get("status")
        require(status in ("added","removed","modified","renamed","copied","changed"),
                "INVALID_FILE_STATUS")
        changed.add(name)
        if status in ("renamed","copied"):
            previous=row.get("previous_filename")
            require(isinstance(previous,str) and previous,"MISSING_RENAME_SOURCE")
            changed.add(previous)
    after=binding(api.get(f"pulls/{pr}"),pr,branch,head,base)
    require(first==after,"PR_DRIFT")
    require(0<=int(clock())-started<=50,"DISCOVERY_EXPIRED")
    result=dict(kind="engineering-pr-observation-v1",observedAt=started,
                issue=issue,fence=fence,pr=pr,head=head,base=base,branch=branch,
                openPRPathsComplete=True,openPRPaths=sorted(changed))
    open_pr_paths(result)
    return result
