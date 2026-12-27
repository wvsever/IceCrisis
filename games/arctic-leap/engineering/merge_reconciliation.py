"""Operator-side read-only reconciliation of immutable registered engineering work.

No issue mutation, lease mutation, agent endpoint or production import.
Only normal two-parent merges are currently supported.
"""
import hashlib
import json
import time
from discovery import REPO, SHA, pages, number
from ci_evidence import inventory, select, read_ci_policy, positive
from ledger import require, canonical, identity, issue_id, open_pr_paths, registered_event

MAX_ANCESTRY=64
MAX_TREE=4096

def revision(value):
    require(isinstance(value,str) and SHA.fullmatch(value),"INVALID_REVISION")
    return value

def commit(api, sha):
    row=api.get("git/commits/"+revision(sha))
    require(row.get("sha")==sha,"COMMIT_BINDING_MISMATCH")
    parents=row.get("parents")
    require(isinstance(parents,list) and len(parents)<=16,"INVALID_PARENTS")
    return revision(row["tree"]["sha"]),[revision(p["sha"]) for p in parents]

def main_head(api):
    row=api.get("branches/main")
    require(row.get("name")=="main","MAIN_BINDING_MISMATCH")
    return revision(row["commit"]["sha"])

def tree(api, sha):
    row=api.get("git/trees/"+revision(sha)+"?recursive=1")
    require(row.get("sha")==sha and row.get("truncated") is False,"INCOMPLETE_TREE")
    entries=row.get("tree")
    require(isinstance(entries,list) and len(entries)<=MAX_TREE,"TREE_LIMIT")
    result={}
    seen=set()
    for entry in entries:
        path=entry.get("path")
        require(isinstance(path,str) and path and len(path)<=4096 and
                all(x not in ("",".","..") for x in path.split("/")) and
                "\x00" not in path and path not in seen,"INVALID_TREE_PATH")
        seen.add(path)
        typ,mode=entry.get("type"),entry.get("mode")
        require((typ,mode) in (("tree","040000"),("blob","100644"),("blob","100755"),
                              ("blob","120000"),("commit","160000")),"INVALID_TREE_ENTRY")
        digest=revision(entry.get("sha"))
        if typ!="tree":
            result[path]=(typ,mode,digest)
    return result

def merged_pr(api, pr, head, branch):
    row=api.get(f"pulls/{pr}")
    require(number(row)==pr and row.get("state")=="closed" and row.get("merged") is True
            and isinstance(row.get("merged_at"),str),"PR_NOT_MERGED")
    h,b=row["head"],row["base"]
    require(h.get("sha")==head and h.get("ref")==branch and b.get("ref")=="main"
            and all((v.get("repo") or {}).get("full_name")==REPO for v in (h,b)),
            "MERGE_PR_BINDING_MISMATCH")
    return dict(merge=revision(row.get("merge_commit_sha")),mergedAt=row["merged_at"],
                reportedBase=revision(b.get("sha")))

def issue_state(api, issue):
    row=api.get(f"issues/{issue}")
    require(number(row)==issue and "pull_request" not in row and
            row.get("state") in ("open","closed") and isinstance(row.get("updated_at"),str),
            "ISSUE_BINDING_MISMATCH")
    return {k:row.get(k) for k in ("state","state_reason","closed_at","updated_at")}

def closure_events(api, issue):
    rows=pages(api,f"issues/{issue}/events",500,lambda r:positive(r.get("id")))
    result=[]
    for n,row in rows.items():
        if row.get("event") in ("closed","reopened"):
            require(isinstance(row.get("created_at"),str),"INVALID_ISSUE_EVENT")
            digest=row.get("commit_id")
            if digest is not None:
                revision(digest)
            result.append(dict(id=n,event=row["event"],commit=digest,createdAt=row["created_at"]))
    return sorted(result,key=lambda r:(r["createdAt"],r["id"]))

def prior_ci(db, session, ci_request, registration_request, issue, fence, pr, head, base, required):
    registration=registered_event(db,session,registration_request,issue,fence,pr,head,base)
    row=db.execute("SELECT input,result FROM events WHERE session=? AND request=?",
                   (session,identity(ci_request))).fetchone()
    require(row is not None,"CI_RECEIPT_REQUIRED")
    inp,res=json.loads(row[0]),json.loads(row[1])
    require(inp.get("serviceRequest") is True and inp.get("action")=="verify-ci"
            and inp.get("registrationRequest")==registration_request
            and res.get("status")=="ci-observed" and res.get("ciVerified") is True
            and all(res.get(k)==v for k,v in dict(issue=issue,fence=fence,pr=pr,head=head,base=base).items()),
            "CI_RECEIPT_REQUIRED")
    snapshot=inp["snapshot"]
    require(snapshot.get("required")==required and
            hashlib.sha256(canonical(snapshot).encode()).hexdigest()==res.get("evidenceDigest"),
            "CI_POLICY_OR_EVIDENCE_CHANGED")
    return registration,snapshot,res["evidenceDigest"]

def observe_merge(api, registration, ci, *, issue, pr, head, base, clock=time.time):
    started=int(clock())
    branch=registration["branch"]
    before=merged_pr(api,pr,head,branch)
    merge=before["merge"]
    main=main_head(api)
    merge_tree,parents=commit(api,merge)
    require(len(parents)==2 and parents[1]==head,"UNSUPPORTED_OR_WRONG_MERGE_PARENTAGE")
    # Prove reachability on main's first-parent history, not merely PR state.
    cursor=main
    main_tree=None
    for _ in range(MAX_ANCESTRY+1):
        if cursor==merge:
            if main_tree is None:
                main_tree=merge_tree
            break
        digest,ancestors=commit(api,cursor)
        if main_tree is None:
            main_tree=digest
        require(bool(ancestors),"MERGE_NOT_ON_MAIN")
        cursor=ancestors[0]
    else:
        raise ValueError("MERGE_ANCESTRY_LIMIT")
    parent_tree,_=commit(api,parents[0])
    head_tree,_=commit(api,head)
    cache={}
    def read(digest):
        if digest not in cache:
            cache[digest]=tree(api,digest)
        return cache[digest]
    prior,merged,authored,current=map(read,(parent_tree,merge_tree,head_tree,main_tree))
    changed=set(p for p in prior.keys()|merged.keys() if prior.get(p)!=merged.get(p))
    registered=set(open_pr_paths(registration))
    require(bool(changed) and changed<=registered,"MERGE_SCOPE_MISMATCH")
    require(all(merged.get(p)==authored.get(p) for p in registered),"MERGE_CONTENT_MISMATCH")
    drift=sorted(p for p in registered if current.get(p)!=merged.get(p))
    # Re-observe current latest required runs; old success cannot hide a rerun.
    runs=select(inventory(api,head),ci["required"],pr,head,base,branch)
    require(runs==ci["runs"],"CI_RECEIPT_SUPERSEDED")
    state=issue_state(api,issue)
    events=closure_events(api,issue) if state["state"]=="closed" else []
    linked=bool(state["state"]=="closed" and state["state_reason"]=="completed" and
                events and events[-1]["event"]=="closed" and events[-1]["commit"]==merge)
    require(issue_state(api,issue)==state and
            (state["state"]!="closed" or closure_events(api,issue)==events),"ISSUE_STATE_DRIFT")
    require(select(inventory(api,head),ci["required"],pr,head,base,branch)==runs and
            merged_pr(api,pr,head,branch)==before and main_head(api)==main,"MERGE_OBSERVATION_DRIFT")
    require(0<=int(clock())-started<=50,"DISCOVERY_EXPIRED")
    return dict(kind="engineering-merge-observation-v1",observedAt=started,
                issue=issue,pr=pr,head=head,base=base,merge=merge,main=main,
                mergeParents=parents,registeredBaseAtMerge=parents[0]==base,
                actualChangedPaths=sorted(changed),currentPathDrift=drift,
                issueState=state,issueEvents=events,closureLinkVerified=linked,
                ciRuns=runs)

def reconcile(ledger, api_factory, session, request, *, issue, fence, pr, head, base,
              registration_request, ci_request, required):
    """Trusted operator entry point. Expired claims may have historical merges.

    Idempotent event writes; no release or reassignment of an active successor.
    A historical replay is never current merge or closure authority.
    """
    identity(session); identity(request); identity(registration_request); identity(ci_request)
    issue_id(issue); issue_id(pr); revision(head); revision(base)
    require(type(fence) is int and fence>0,"INVALID_FENCE")
    rules=read_ci_policy({issue:required})[issue]
    args=dict(issue=issue,fence=fence,pr=pr,head=head,base=base)
    key=dict(action="operator-reconcile-merge",registrationRequest=registration_request,
             ciRequest=ci_request,required=rules,**args)
    def historical(db):
        old=db.execute("SELECT input,result FROM events WHERE session=? AND request=?",
                       (session,request)).fetchone()
        if old is not None:
            inp=json.loads(old[0])
            require({k:v for k,v in inp.items() if k!="snapshot"}==key,"REQUEST_CONFLICT")
            return dict(json.loads(old[1]),replayed=True)
    with ledger.transaction() as (db,_):
        old=historical(db)
        if old is not None:
            return old
        reg,ci,digest=prior_ci(db,session,ci_request,registration_request,issue,fence,pr,head,base,rules)
    snapshot=observe_merge(api_factory(),reg,ci,issue=issue,pr=pr,head=head,base=base,clock=ledger.clock)
    with ledger.transaction() as (db,now):
        old=historical(db)
        if old is not None:
            return old
        require(prior_ci(db,session,ci_request,registration_request,issue,fence,pr,head,base,rules)
                ==(reg,ci,digest),"CI_RECEIPT_CHANGED")
        require(0<=now-snapshot["observedAt"]<=60,"STALE_MERGE_EVIDENCE")
        payload=canonical(dict(key,snapshot=snapshot))
        require(len(payload)<=500000,"INPUT_LIMIT")
        result=dict(status="merge-observed",**args,merge=snapshot["merge"],main=snapshot["main"],
                    mergeVerified=True,registeredBaseAtMerge=snapshot["registeredBaseAtMerge"],
                    currentPathsMatch=not snapshot["currentPathDrift"],
                    issueClosed=snapshot["issueState"]["state"]=="closed",
                    closureLinkVerified=snapshot["closureLinkVerified"],closureVerified=False,
                    ciEvidenceDigest=digest,evidenceDigest=hashlib.sha256(canonical(snapshot).encode()).hexdigest())
        db.execute("INSERT INTO events(session,request,input,result,at) VALUES(?,?,?,?,?)",
                   (session,request,payload,canonical(result),now))
        return result
