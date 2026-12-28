"""Trusted operator recovery of accepted engineering assignments.

No agent endpoint, GitHub mutation, automatic PR adoption or production lease.
"""
import json
import hashlib
from ledger import canonical, identity, issue_id, require
from discovery import read_policy
from ci_evidence import read_ci_policy
from engineering_acceptance import read_acceptance_refs, verify_dependencies

MAX_RECOVERY_BATCH=8

def recover_completed(ledger,api_factory,operator,request,*,issue,policy,ci_policy,refs):
    """Release only the exact accepted generation after fresh verification.

    No closure inferred from issue state. A newer claim is never released by
    older acceptance. An old replay is historical, not current authority.
    """
    identity(operator); identity(request); issue_id(issue)
    policy=read_policy(policy); ci_policy=read_ci_policy(ci_policy); refs=read_acceptance_refs(refs)
    require(issue in policy and issue in ci_policy and issue in refs,"ACCEPTANCE_REQUIRED")
    key=dict(action="operator-recover-completed",issue=issue,policy=policy[issue],
             required=ci_policy[issue],acceptanceRef=refs[issue])
    def replay(db):
        old=db.execute("SELECT input,result FROM events WHERE session=? AND request=?",
                       (operator,request)).fetchone()
        if old is not None:
            inp=json.loads(old[0])
            require({k:v for k,v in inp.items() if k!="snapshot"}==key,"REQUEST_CONFLICT")
            return dict(json.loads(old[1]),replayed=True)
    with ledger.transaction() as (db,_):
        old=replay(db)
        if old is not None:
            return old
        # Avoid remote requests when there is no active assignment to release.
        row=db.execute("SELECT fence,session,active FROM assignments WHERE issue=?",(issue,)).fetchone()
        if row is None or not row["active"]:
            return dict(status="no-active-assignment",issue=issue)
    started=int(ledger.clock())
    proof=verify_dependencies(ledger,api_factory(),policy,ci_policy,refs,[issue],set()).get(issue)
    require(proof is not None,"ACCEPTANCE_NOT_CURRENT")
    with ledger.transaction() as (db,now):
        old=replay(db)
        if old is not None:
            return old
        require(0<=now-started<=60 and 0<=now-proof["observedAt"]<=60,"STALE_ACCEPTANCE_EVIDENCE")
        row=db.execute("SELECT fence,session,active FROM assignments WHERE issue=?",(issue,)).fetchone()
        if row is None or not row["active"]:
            return dict(status="no-active-assignment",issue=issue)
        if row["fence"]!=proof["fence"] or row["session"]!=proof["producer"]:
            return dict(status="successor-preserved",issue=issue,fence=row["fence"])
        changed=db.execute("UPDATE assignments SET active=0 WHERE issue=? AND fence=? AND session=? AND active=1",
                           (issue,proof["fence"],proof["producer"])).rowcount
        require(changed==1,"ASSIGNMENT_DRIFT")
        result=dict(status="accepted-lease-released",issue=issue,fence=proof["fence"],
                    merge=proof["merge"],acceptanceDigest=proof["receiptDigest"],
                    observationDigest=proof["observationDigest"])
        payload=canonical(dict(key,snapshot=proof))
        db.execute("INSERT INTO events(session,request,input,result,at) VALUES(?,?,?,?,?)",
                   (operator,request,payload,canonical(result),now))
        return result

def recover_batch(ledger,api_factory,operator,request,*,policy,ci_policy,refs,after=0,limit=8):
    """Bounded operator-invoked sweep; retry same run ID to replay releases.

    Ordered pagination covers configured acceptance references, not all history.
    Errors are classified without exposing remote exception text. A failure on
    one issue does not prevent disjoint recovery.
    """
    identity(operator); identity(request)
    require(type(after) is int and after>=0 and type(limit) is int and
            1<=limit<=MAX_RECOVERY_BATCH,"INVALID_RECOVERY_LIMIT")
    policy=read_policy(policy); ci_policy=read_ci_policy(ci_policy); refs=read_acceptance_refs(refs)
    ids=sorted(n for n in refs if n>after)
    selected=ids[:limit]
    results=[]
    for issue in selected:
        child="recovery:"+hashlib.sha256(canonical([request,issue]).encode()).hexdigest()
        try:
            result=recover_completed(ledger,api_factory,operator,child,issue=issue,
                                     policy=policy,ci_policy=ci_policy,refs=refs)
        except (ValueError,TypeError,KeyError,RuntimeError,OSError) as exc:
            result=dict(status="recovery-blocked",issue=issue)
        results.append(result)
    return dict(results=results,nextAfter=selected[-1] if len(ids)>limit else None)
