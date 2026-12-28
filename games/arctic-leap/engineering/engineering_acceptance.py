"""Operator acceptance and conservative dependency admission.

No agent endpoint, automatic semantic approval, GitHub writes or production
authority. The operator is responsible for authenticating independent reviewers
and selecting immutable acceptance-criteria and review evidence digests.
"""
import hashlib
import json
import re
import sqlite3
from contextlib import closing
from ledger import canonical, identity, issue_id, require
from discovery import read_policy
from ci_evidence import read_ci_policy
from merge_reconciliation import prior_ci, observe_merge

MAX_DEPENDENCIES=8
DIGEST=re.compile(r"[a-f0-9]{64}")

def digest(value):
    return hashlib.sha256(canonical(value).encode()).hexdigest()

def validate_digest(value):
    require(isinstance(value,str) and DIGEST.fullmatch(value),"INVALID_ACCEPTANCE_DIGEST")
    return value

def read_acceptance_refs(refs):
    require(isinstance(refs,dict) and len(refs)<=500,"INVALID_ACCEPTANCE_REFS")
    out={}
    for issue,ref in refs.items():
        issue_id(issue)
        require(issue!=70 and isinstance(ref,dict) and
                set(ref)=={"reviewer","request","criteriaDigest"},"INVALID_ACCEPTANCE_REFS")
        out[issue]=dict(reviewer=identity(ref["reviewer"]),request=identity(ref["request"]),
                        criteriaDigest=validate_digest(ref["criteriaDigest"]))
    return out

def event(db,session,request):
    row=db.execute("SELECT input,result FROM events WHERE session=? AND request=?",
                   (identity(session),identity(request))).fetchone()
    require(row is not None,"ACCEPTANCE_EVIDENCE_MISSING")
    return json.loads(row[0]),json.loads(row[1])

def merge_receipt(db,producer,request,issue,rules):
    inp,res=event(db,producer,request)
    require(inp.get("action")=="operator-reconcile-merge" and inp.get("issue")==issue
            and res.get("status")=="merge-observed" and res.get("mergeVerified") is True
            and res.get("currentPathsMatch") is True and res.get("closureLinkVerified") is True
            and inp.get("required")==rules,"MERGE_RECEIPT_REQUIRED")
    snapshot=inp["snapshot"]
    require(digest(snapshot)==res.get("evidenceDigest"),"MERGE_RECEIPT_DIGEST")
    args={k:inp[k] for k in ("issue","fence","pr","head","base")}
    reg,ci,ci_digest=prior_ci(db,producer,inp["ciRequest"],inp["registrationRequest"],
                             required=rules,**args)
    require(ci_digest==res.get("ciEvidenceDigest"),"CI_RECEIPT_CHANGED")
    return args,reg,ci,snapshot

def fresh_merge(api,original,reg,ci,args,clock):
    obs=observe_merge(api,reg,ci,clock=clock,
                      **{k:args[k] for k in ("issue","pr","head","base")})
    require(obs["closureLinkVerified"] and not obs["currentPathDrift"],
            "ACCEPTANCE_NOT_CURRENT")
    # Unrelated main advances are allowed. A new closure episode or changed
    # issue metadata, merge, or run attempt requires independent review again.
    for field in ("merge","mergeParents","actualChangedPaths","issueState","issueEvents","ciRuns"):
        require(obs[field]==original[field],"ACCEPTANCE_EVIDENCE_DRIFT")
    return obs

def accept(ledger,api_factory,reviewer,request,*,producer,merge_request,issue,
           rule,required,criteria_digest,review_digest,authorized_reviewers):
    """Trusted operator entry point; no inference of review from CI or prose."""
    identity(reviewer); identity(request); identity(producer); identity(merge_request)
    issue_id(issue)
    require(reviewer!=producer and reviewer in authorized_reviewers,"REVIEWER_NOT_AUTHORIZED")
    validate_digest(criteria_digest); validate_digest(review_digest)
    rule=read_policy({issue:rule})[issue]
    rules=read_ci_policy({issue:required})[issue]
    key=dict(action="operator-accept-engineering",issue=issue,producer=producer,
             mergeRequest=merge_request,rule=rule,required=rules,
             criteriaDigest=criteria_digest,reviewDigest=review_digest)
    def replay(db):
        old=db.execute("SELECT input,result FROM events WHERE session=? AND request=?",
                       (reviewer,request)).fetchone()
        if old is not None:
            inp=json.loads(old[0])
            require({k:v for k,v in inp.items() if k!="snapshot"}==key,"REQUEST_CONFLICT")
            return dict(json.loads(old[1]),replayed=True)
    with ledger.transaction() as (db,_):
        old=replay(db)
        if old is not None:
            return old
        original=merge_receipt(db,producer,merge_request,issue,rules)
    args,reg,ci,merged=original
    obs=fresh_merge(api_factory(),merged,reg,ci,args,ledger.clock)
    with ledger.transaction() as (db,now):
        old=replay(db)
        if old is not None:
            return old
        require(merge_receipt(db,producer,merge_request,issue,rules)==original,
                "MERGE_RECEIPT_CHANGED")
        require(0<=now-obs["observedAt"]<=60,"STALE_ACCEPTANCE_EVIDENCE")
        result=dict(status="engineering-accepted",issue=issue,reviewer=reviewer,
                    producer=producer,merge=obs["merge"],criteriaDigest=criteria_digest,
                    closureVerified=True,evidenceDigest=digest(obs))
        payload=canonical(dict(key,snapshot=obs))
        require(len(payload)<=500000,"INPUT_LIMIT")
        db.execute("INSERT INTO events(session,request,input,result,at) VALUES(?,?,?,?,?)",
                   (reviewer,request,payload,canonical(result),now))
        return result

def verify_one(ledger,api,issue,rule,required,ref):
    reviewer=ref["reviewer"]
    with closing(sqlite3.connect(ledger.path.as_uri()+"?mode=ro",uri=True,timeout=5)) as db:
        inp,res=event(db,reviewer,ref["request"])
        require(inp.get("action")=="operator-accept-engineering" and inp.get("issue")==issue
                and inp.get("producer")!=reviewer and inp.get("rule")==rule
                and inp.get("required")==required and inp.get("criteriaDigest")==ref["criteriaDigest"]
                and res.get("status")=="engineering-accepted" and res.get("closureVerified") is True
                and res.get("reviewer")==reviewer and res.get("issue")==issue
                and res.get("criteriaDigest")==ref["criteriaDigest"],
                "ACCEPTANCE_POLICY_MISMATCH")
        accepted=inp["snapshot"]
        require(digest(accepted)==res.get("evidenceDigest"),"ACCEPTANCE_RECEIPT_DIGEST")
        args,reg,ci,original=merge_receipt(db,inp["producer"],inp["mergeRequest"],issue,required)
    obs=fresh_merge(api,original,reg,ci,args,ledger.clock)
    require(all(obs[k]==accepted[k] for k in
                ("merge","mergeParents","actualChangedPaths","issueState","issueEvents","ciRuns")),
            "ACCEPTANCE_EVIDENCE_DRIFT")
    return dict(reviewer=reviewer,request=ref["request"],criteriaDigest=ref["criteriaDigest"],
                receiptDigest=res["evidenceDigest"],observationDigest=digest(obs),
                observedAt=obs["observedAt"],main=obs["main"],
                producer=inp["producer"],fence=args["fence"],merge=obs["merge"])

def verify_dependencies(ledger,api,policy,ci_policy,refs,needed,open_issues):
    """Revalidate selected receipts, including transitive dependencies.

    A bounded attempt budget limits remote work. Unknown, reopened, revoked
    (removed configuration), cyclic or stale dependencies remain blocked.
    Remote failures never become approvals. Results are per-discovery only.
    """
    proved={}
    visited=set()
    visiting=set()
    def visit(issue):
        if issue in proved:
            return True
        if issue in visiting or issue in visited or len(visited)>=MAX_DEPENDENCIES:
            return False
        visited.add(issue)
        if issue in open_issues or issue not in refs or issue not in policy or issue not in ci_policy:
            return False
        visiting.add(issue)
        try:
            if not all(visit(dep) for dep in policy[issue]["dependencies"]):
                return False
            try:
                proved[issue]=verify_one(ledger,api,issue,policy[issue],ci_policy[issue],refs[issue])
            except (ValueError,KeyError,TypeError,RuntimeError,OSError,sqlite3.Error):
                return False
            return True
        finally:
            visiting.remove(issue)
    return {issue:proved[issue] for issue in needed if visit(issue)}
