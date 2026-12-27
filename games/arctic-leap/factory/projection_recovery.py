"""Bounded operator-only projection recovery; no producer RPC or deployment."""
import re
import subprocess
import time

from authority import Refused,need

MAX_PAGE=50
# Only explicit projection ref conflicts are safe to defer and move past.
# Unknown integrity, witness, or programming errors must stop the batch.
CONFLICTS={"UNRECORDED_PROJECTION_REF","PROJECTION_REF_CHANGED"}

def pending_page(store,limit=10,after=None):
    need(type(limit) is int and 1<=limit<=MAX_PAGE,"INVALID_LIMIT")
    need(after is None or isinstance(after,str) and re.fullmatch(r"[a-f0-9]{32}",after),
         "INVALID_CURSOR")
    with store.read_transaction() as db:
        if after is not None:
            need(db.execute("SELECT 1 FROM publications WHERE request=?",(after,)).fetchone()
                 is not None,"INVALID_CURSOR")
        rows=db.execute("SELECT p.request FROM publications p "
                        "LEFT JOIN projections g ON p.request=g.request "
                        "WHERE g.request IS NULL AND p.request>? "
                        "ORDER BY p.request LIMIT ?",(after or "",limit+1)).fetchall()
        selected=[]
        for row in rows[:limit]:
            request=row["request"]
            receipt=store.checked_request(db,db.execute("SELECT * FROM requests WHERE id=?",
                                                         (request,)).fetchone())
            need(receipt.get("status")=="authority-committed","STATE_CORRUPT")
            selected.append({"requestId":request,"asset":receipt["asset"],
                             "revision":receipt["revision"],"base":receipt["base"],
                             "actorId":receipt["actorId"]})
        return selected,len(rows)>limit

def verify_recorded_projection(store,read_api,request):
    """Operator-only exact-request readback; never call project or write a ref."""
    need(isinstance(request,str) and re.fullmatch(r"[a-f0-9]{32}",request),
         "INVALID_REQUEST")
    receipt,_=store.publication_bytes(request)
    projection=store.projection(request)
    need(projection is not None,"PROJECTION_PENDING")
    verified=store.verify_publication(read_api,receipt["asset"],receipt["revision"],
                                      receipt["base"],projection["git"]["commit"],receipt["actorId"])
    need(verified["authority"]==receipt and verified["gitProjection"]==projection,
         "PROJECTION_BINDING_MISMATCH")
    return verified

def recover_pending(store,write_api,limit=10,after=None,admission_seconds=120,*,journal=None):
    """One bounded page, sequential attempts, no hidden retries or ref repairs.

    Admission deadline is checked before every request, including the first
    after inventory. It does not interrupt an in-flight authoritative decision. A fresh sweep must eventually start at
    the beginning again, because pending records may be inserted before a cursor.
    """
    need(type(admission_seconds) is int and 1<=admission_seconds<=900,"INVALID_DEADLINE")
    started=time.monotonic()
    if journal is not None:
        with journal.exclusive_worker(store):
            return _recover_page(store,write_api,limit,after,admission_seconds,started,journal)
    return _recover_page(store,write_api,limit,after,admission_seconds,started,None)

def _recover_page(store,write_api,limit,after,admission_seconds,started,journal):
    if journal is not None:
        journal.check_ready(store)
    selected,more=pending_page(store,limit,after)
    outcomes=[]
    stopped=None
    deadline_reached=False
    for row in selected:
        # Inventory/witness reads consume the same admission budget. Do not
        # start even the first projection after that budget has expired.
        if time.monotonic()-started>=admission_seconds:
            deadline_reached=True
            break
        request=row["requestId"]
        attempt=time.monotonic()
        result={"requestId":request,"asset":row["asset"]}
        journal_attempt=None
        if journal is not None:
            # Commit the attempt before any projection side effects. If the
            # worker dies or outcome persistence fails, the tail stays unresolved.
            journal_attempt=journal.begin(store,request)
            result["journalAttemptId"]=journal_attempt
            if time.monotonic()-started>=admission_seconds:
                journal.finish(store,journal_attempt,dict(result,status="not-dispatched-deadline",
                    elapsedMs=round((time.monotonic()-attempt)*1000,3)))
                deadline_reached=True
                break
        recorded=False
        try:
            projection=store.project(request,write_api)
            recorded=True
            # The immutable projection is already committed. A failed
            # independent readback is not a pending projection deferral.
            result["recordedHead"]=projection["git"]["commit"]
            verified=verify_recorded_projection(store,write_api,request)
            need(verified["gitProjection"]==projection,"PROJECTION_BINDING_MISMATCH")
            result.update(status="verified-projected",head=projection["git"]["commit"])
        except Refused as exc:
            if recorded:
                result.update(status="stopped-recorded-projection-unverified",code=exc.code)
                stopped=exc.code
            elif exc.code in CONFLICTS:
                result.update(status="deferred-conflict",code=exc.code)
            else:
                result.update(status="stopped-authority-or-verification",code=exc.code)
                stopped=exc.code
        except (OSError,subprocess.SubprocessError):
            if recorded:
                stopped="REMOTE_OR_VALIDATOR_UNAVAILABLE"
                result.update(status="stopped-recorded-projection-unverified",code=stopped)
            else:
                result.update(status="deferred-unavailable",code="REMOTE_OR_VALIDATOR_UNAVAILABLE")
        except (ValueError,KeyError,TypeError):
            # Never echo details or pretend the outcome was verified.
            stopped="RECOVERY_RECONCILIATION_REQUIRED"
            result.update(status=("stopped-recorded-projection-unverified" if recorded
                                  else "stopped-unclassified"),code=stopped)
        if recorded and stopped:
            result["reconciliationRequired"]=True
        result["elapsedMs"]=round((time.monotonic()-attempt)*1000,3)
        if journal is not None and journal.finish(store,journal_attempt,result):
            # Persisted ambiguous observations require explicit quiesced
            # reconciliation before any later journalled projection.
            result["reconciliationRequired"]=True
            stopped=stopped or "RECOVERY_JOURNAL_RECONCILIATION_REQUIRED"
        outcomes.append(result)
        if stopped:
            break
    attempted=len(outcomes)
    remaining=more or attempted<len(selected)
    next_cursor=(outcomes[-1]["requestId"] if outcomes else after) if remaining and not stopped else None
    return {"status":"stopped" if stopped else "bounded-recovery-observation",
            "afterRequest":after,"nextCursor":next_cursor,
            "restartRequired":bool(stopped),"crossPageAtomic":False,
            "admissionDeadlineReached":deadline_reached,
            "continuationRequired":remaining and not stopped,
            "pageExhausted":not remaining and not stopped,
            "attempted":attempted,
            "verified":sum(x["status"]=="verified-projected" for x in outcomes),
            "deferred":sum(x["status"].startswith("deferred-") for x in outcomes),
            "elapsedMs":round((time.monotonic()-started)*1000,3),
            "outcomes":outcomes,
            "journalScope":"local-operator-observations" if journal is not None else "invocation-only",
            "productionReady":False}
