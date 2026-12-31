"""Operator-owned durable recovery observations; never publication authority.

Separate from the authority database and witness. Explicit provisioning only.
A trusted operator must retain this journal and quiesce workers before
reconciling an interrupted attempt. Not rollback-resistant or a scheduler.
"""
from contextlib import contextmanager, closing
import math
import os
from pathlib import Path
import re
import sqlite3
import stat
import time

try:
    import fcntl
except ImportError:
    fcntl=None

from authority import Refused,need,sha
from verify_acceptance import canonical

SCHEMA="""
CREATE TABLE binding (id INTEGER PRIMARY KEY CHECK(id=1), digest TEXT NOT NULL);
CREATE TABLE attempts (id INTEGER PRIMARY KEY, request TEXT NOT NULL,
    receipt_digest TEXT NOT NULL, started_ms INTEGER NOT NULL);
CREATE TABLE outcomes (attempt INTEGER PRIMARY KEY REFERENCES attempts(id),
    status TEXT NOT NULL, code TEXT, head TEXT, elapsed_ms REAL NOT NULL,
    observed_ms INTEGER NOT NULL, requires_reconciliation INTEGER NOT NULL
    CHECK(requires_reconciliation IN (0,1)));
CREATE TABLE reconciliations (attempt INTEGER PRIMARY KEY REFERENCES attempts(id),
    status TEXT NOT NULL, head TEXT, observed_ms INTEGER NOT NULL);
"""
STATUS=frozenset(("verified-projected","deferred-conflict","deferred-unavailable",
    "stopped-recorded-projection-unverified","stopped-authority-or-verification",
    "stopped-unclassified","not-dispatched-deadline"))
SHA=re.compile(r"[a-f0-9]{40}")
REQUEST=re.compile(r"[a-f0-9]{32}")
CODE=re.compile(r"[A-Z0-9_]{1,80}")
SELECT="""SELECT a.id,a.request,a.receipt_digest,a.started_ms,
    o.status,o.code,o.head,o.elapsed_ms,o.observed_ms,o.requires_reconciliation,
    r.status AS reconciliation_status,r.head AS reconciliation_head,
    r.observed_ms AS reconciled_ms FROM attempts a
    LEFT JOIN outcomes o ON o.attempt=a.id
    LEFT JOIN reconciliations r ON r.attempt=a.id"""

def binding(store):
    return sha(canonical({"version":1,"path":str(store.path),
        "inventory":sha(store.manifest),"policy":sha(canonical(sorted(store.producers))),
        "epoch":store.witness.epoch if store.witness else None}))

def receipt_digest(store,request):
    need(isinstance(request,str) and REQUEST.fullmatch(request),"INVALID_REQUEST")
    with store.read_transaction() as db:
        row=db.execute("SELECT * FROM requests WHERE id=?",(request,)).fetchone()
        need(row is not None,"REQUEST_NOT_FOUND")
        receipt=store.checked_request(db,row)
        need(receipt.get("status")=="authority-committed","NOT_A_PUBLICATION")
        return sha(canonical(receipt))

def now():
    return time.time_ns()//1_000_000

def unresolved(row):
    return row is not None and row["reconciliation_status"] is None and (
        row["status"] is None or bool(row["requires_reconciliation"]))

def initialize_journal(path,store):
    """Explicit offline provisioning; never recreate a missing journal."""
    path=Path(path)
    need(path.is_absolute() and not path.is_symlink() and path!=store.path,
         "INVALID_RECOVERY_JOURNAL")
    need(not path.exists(),"RECOVERY_JOURNAL_ALREADY_EXISTS")
    # Verify the configured authority binding before provisioning observations.
    with store.read_transaction():
        pass
    try:
        fd=os.open(path,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
        os.close(fd)
        with closing(sqlite3.connect(path)) as db:
            db.execute("PRAGMA synchronous=FULL")
            db.executescript(SCHEMA)
            with db:
                db.execute("INSERT INTO binding VALUES (1,?)",(binding(store),))
    except (OSError,sqlite3.Error):
        raise Refused("RECOVERY_JOURNAL_UNAVAILABLE") from None

def validate_observation(row):
    """Validate the local observational record, not its remote authority."""
    def integer(value):
        return type(value) is int and value>=0
    def matches(pattern,value):
        return isinstance(value,str) and pattern.fullmatch(value) is not None
    status=row["status"]
    reconciliation=row["reconciliation_status"]
    code=row["code"]
    head=row["head"]
    elapsed=row["elapsed_ms"]
    need(integer(row["id"]) and row["id"]>0 and matches(REQUEST,row["request"])
         and matches(re.compile(r"[a-f0-9]{64}"),row["receipt_digest"])
         and integer(row["started_ms"]),"RECOVERY_JOURNAL_STATE_CORRUPT")
    if status is None:
        need(all(row[k] is None for k in ("code","head","elapsed_ms","observed_ms",
                                        "requires_reconciliation")),
             "RECOVERY_JOURNAL_STATE_CORRUPT")
    else:
        need(status in STATUS and integer(row["observed_ms"])
             and type(elapsed) in (float,int) and math.isfinite(elapsed) and elapsed>=0
             and row["requires_reconciliation"]==int(status.startswith("stopped-")
                                                       or status=="deferred-unavailable"),
             "RECOVERY_JOURNAL_STATE_CORRUPT")
        if status=="verified-projected":
            need(matches(SHA,head) and code is None,"RECOVERY_JOURNAL_STATE_CORRUPT")
        elif status=="not-dispatched-deadline":
            need(head is None and code is None,"RECOVERY_JOURNAL_STATE_CORRUPT")
        elif status=="stopped-recorded-projection-unverified":
            need(matches(SHA,head) and matches(CODE,code),"RECOVERY_JOURNAL_STATE_CORRUPT")
        else:
            need(head is None and matches(CODE,code),"RECOVERY_JOURNAL_STATE_CORRUPT")
        if status=="deferred-conflict":
            from projection_recovery import CONFLICTS
            need(code in CONFLICTS,"RECOVERY_JOURNAL_STATE_CORRUPT")
    if reconciliation is None:
        need(row["reconciliation_head"] is None and row["reconciled_ms"] is None,
             "RECOVERY_JOURNAL_STATE_CORRUPT")
    else:
        need((status is None or row["requires_reconciliation"]==1)
             and integer(row["reconciled_ms"]),"RECOVERY_JOURNAL_STATE_CORRUPT")
        if reconciliation=="verified-recorded-projection":
            need(matches(SHA,row["reconciliation_head"])
                 and (head is None or head==row["reconciliation_head"]),
                 "RECOVERY_JOURNAL_STATE_CORRUPT")
        else:
            need(reconciliation=="observed-pending-projection" and head is None
                 and row["reconciliation_head"] is None,
                 "RECOVERY_JOURNAL_STATE_CORRUPT")

def elapsed_summary(values):
    """Exact nearest-rank percentiles of only the supplied bounded samples."""
    values=sorted(values)
    n=len(values)
    def percentile(p):
        return values[(p*n+99)//100-1] if n else None
    # Mean avoids overflow from summing several large finite values.
    mean=sum(v/n for v in values) if n else None
    need(mean is None or math.isfinite(mean),"RECOVERY_JOURNAL_STATE_CORRUPT")
    return {"samples":n,"minMs":values[0] if n else None,
            "maxMs":values[-1] if n else None,"meanMs":mean,
            "p50Ms":percentile(50),"p95Ms":percentile(95),"p99Ms":percentile(99)}

class RecoveryJournal:
    def __init__(self,path):
        self.path=Path(path)
        need(self.path.is_absolute(),"INVALID_RECOVERY_JOURNAL")

    @contextmanager
    def exclusive_worker(self,store):
        """Nonblocking local exclusion across complete cooperating operations.

        flock is independent of SQLite's POSIX record locks on Linux. Lock
        the existing journal inode, never a replaceable sidecar lock path.
        A private unchanged local filesystem is an operator prerequisite.
        """
        need(fcntl is not None and hasattr(os,"O_NOFOLLOW"),"RECOVERY_LOCK_UNSUPPORTED")
        fd=None
        try:
            fd=os.open(self.path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
            info=os.fstat(fd)
            need(stat.S_ISREG(info.st_mode) and not info.st_mode&0o077
                 and not self.path.samefile(store.path),"INVALID_RECOVERY_JOURNAL")
            try:
                fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
            except BlockingIOError:
                raise Refused("RECOVERY_WORKER_BUSY") from None
            except OSError:
                raise Refused("RECOVERY_LOCK_UNAVAILABLE") from None
            current=self.path.stat(follow_symlinks=False)
            need((current.st_dev,current.st_ino)==(info.st_dev,info.st_ino),
                 "RECOVERY_JOURNAL_CHANGED")
        except OSError:
            if fd is not None:
                os.close(fd)
            raise Refused("RECOVERY_JOURNAL_UNAVAILABLE") from None
        except BaseException:
            if fd is not None:
                os.close(fd)
            raise
        try:
            yield
        finally:
            # Closing the independent open file description releases flock;
            # never unlink the journal or clear a durable unresolved attempt.
            os.close(fd)

    @contextmanager
    def transaction(self,store,*,write=False):
        try:
            info=self.path.stat(follow_symlinks=False)
            need(stat.S_ISREG(info.st_mode) and not info.st_mode&0o077
                 and not self.path.samefile(store.path),"INVALID_RECOVERY_JOURNAL")
            mode="rw" if write else "ro"
            with closing(sqlite3.connect(self.path.as_uri()+"?mode="+mode,uri=True,
                                         timeout=2,isolation_level=None)) as db:
                db.row_factory=sqlite3.Row
                db.execute("PRAGMA foreign_keys=ON")
                if write:
                    db.execute("PRAGMA synchronous=FULL")
                else:
                    db.execute("PRAGMA query_only=ON")
                db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
                row=db.execute("SELECT digest FROM binding WHERE id=1").fetchone()
                need(row is not None and row["digest"]==binding(store),
                     "RECOVERY_JOURNAL_BINDING_MISMATCH")
                yield db
                db.commit()
        except (OSError,sqlite3.Error):
            raise Refused("RECOVERY_JOURNAL_UNAVAILABLE") from None

    @staticmethod
    def tail(db):
        row=db.execute(SELECT+" ORDER BY a.id DESC LIMIT 1").fetchone()
        return dict(row) if row else None

    def latest(self,store):
        with self.transaction(store) as db:
            return self.tail(db)

    def check_ready(self,store):
        need(not unresolved(self.latest(store)),"RECOVERY_JOURNAL_RECONCILIATION_REQUIRED")

    def resume_position(self,store):
        """Derive a bounded traversal position under the exclusive worker lock."""
        row=self.latest(store)
        need(not unresolved(row),"RECOVERY_JOURNAL_RECONCILIATION_REQUIRED")
        if row is None:
            return None,False
        request=row["request"]
        need(receipt_digest(store,request)==row["receipt_digest"],
             "RECOVERY_JOURNAL_RECEIPT_MISMATCH")
        status=row["status"]
        reconciled=row["reconciliation_status"]
        if reconciled=="verified-recorded-projection" or status=="verified-projected" and reconciled is None:
            head=row["reconciliation_head"] if reconciled else row["head"]
            projection=store.projection(request)
            need(isinstance(head,str) and SHA.fullmatch(head)
                 and isinstance(projection,dict) and projection.get("requestId")==request
                 and projection.get("authorityReceiptSHA256")==row["receipt_digest"]
                 and isinstance(projection.get("git"),dict)
                 and projection["git"].get("commit")==head,
                 "RECOVERY_JOURNAL_PROJECTION_MISMATCH")
            return request,False
        if reconciled=="observed-pending-projection":
            need(row["head"] is None and row["reconciliation_head"] is None,
                 "RECOVERY_JOURNAL_PROJECTION_MISMATCH")
            return request,True
        need(reconciled is None and status in ("deferred-conflict","not-dispatched-deadline")
             and row["requires_reconciliation"]==0 and row["head"] is None,
             "RECOVERY_JOURNAL_STATE_CORRUPT")
        if status=="deferred-conflict":
            from projection_recovery import CONFLICTS
            need(row["code"] in CONFLICTS,"RECOVERY_JOURNAL_STATE_CORRUPT")
        else:
            need(row["code"] is None,"RECOVERY_JOURNAL_STATE_CORRUPT")
        return request,status=="not-dispatched-deadline"

    def begin(self,store,request):
        digest=receipt_digest(store,request)
        with self.transaction(store,write=True) as db:
            need(not unresolved(self.tail(db)),"RECOVERY_JOURNAL_RECONCILIATION_REQUIRED")
            return db.execute("INSERT INTO attempts(request,receipt_digest,started_ms) VALUES (?,?,?)",
                              (request,digest,now())).lastrowid

    def finish(self,store,attempt,result):
        status=result.get("status")
        code=result.get("code")
        head=result.get("head",result.get("recordedHead"))
        elapsed=result.get("elapsedMs")
        need(status in STATUS and (code is None or isinstance(code,str) and CODE.fullmatch(code))
             and (head is None or isinstance(head,str) and SHA.fullmatch(head))
             and (status!="verified-projected" or head is not None)
             and type(elapsed) in (int,float) and math.isfinite(elapsed) and elapsed>=0,
             "INVALID_RECOVERY_OUTCOME")
        requires=int(status.startswith("stopped-") or status=="deferred-unavailable")
        with self.transaction(store,write=True) as db:
            row=self.tail(db)
            need(row is not None and row["id"]==attempt and row["request"]==result["requestId"]
                 and row["status"] is None and row["reconciliation_status"] is None,
                 "RECOVERY_JOURNAL_ATTEMPT_MISMATCH")
            db.execute("INSERT INTO outcomes VALUES (?,?,?,?,?,?,?)",
                       (attempt,status,code,head,elapsed,now(),requires))
        return bool(requires)

    def reconcile(self,store,read_api,*,operator_quiesced=False):
        """Read-only authority/ref observation; only after workers are stopped."""
        need(operator_quiesced is True,"RECOVERY_OPERATOR_QUIESCENCE_REQUIRED")
        with self.exclusive_worker(store):
            return self._reconcile_locked(store,read_api)

    def _reconcile_locked(self,store,read_api):
        row=self.latest(store)
        need(unresolved(row),"RECOVERY_JOURNAL_NO_UNRESOLVED_ATTEMPT")
        request=row["request"]
        need(receipt_digest(store,request)==row["receipt_digest"],
             "RECOVERY_JOURNAL_RECEIPT_MISMATCH")
        from projection_recovery import verify_recorded_projection
        projection=store.projection(request)
        if projection is not None:
            verified=verify_recorded_projection(store,read_api,request)
            need(sha(canonical(verified["authority"]))==row["receipt_digest"],
                 "RECOVERY_JOURNAL_RECEIPT_MISMATCH")
            head=verified["gitProjection"]["git"]["commit"]
            need(row["head"] is None or row["head"]==head,
                 "RECOVERY_JOURNAL_PROJECTION_MISMATCH")
            status="verified-recorded-projection"
        else:
            # A previously recorded-head observation must not silently be
            # reconciled as pending after rollback or state loss.
            need(row["head"] is None and row["status"]!="stopped-recorded-projection-unverified",
                 "RECOVERY_JOURNAL_PROJECTION_MISMATCH")
            # Pending is not proof that no remote ref/intent exists. Resume
            # only via the authority's original exact-request recovery flow.
            head=None
            status="observed-pending-projection"
        need(receipt_digest(store,request)==row["receipt_digest"],
             "RECOVERY_JOURNAL_RECEIPT_MISMATCH")
        need(store.projection(request)==projection,"RECOVERY_JOURNAL_PROJECTION_MISMATCH")
        with self.transaction(store,write=True) as db:
            need(self.tail(db)==row,"RECOVERY_JOURNAL_ATTEMPT_MISMATCH")
            db.execute("INSERT INTO reconciliations VALUES (?,?,?,?)",
                       (row["id"],status,head,now()))
        return {"attemptId":row["id"],"requestId":request,"status":status,
                "head":head,"repairAuthorized":False,"productionReady":False}

    def history(self,store,*,after=0,limit=50):
        need(type(after) is int and after>=0 and type(limit) is int and 1<=limit<=100,
             "INVALID_RECOVERY_JOURNAL_PAGE")
        with self.transaction(store) as db:
            rows=[dict(row) for row in db.execute(SELECT+" WHERE a.id>? ORDER BY a.id LIMIT ?",
                                                  (after,limit+1))]
        return {"scope":"local-operator-observations","crossPageAtomic":False,
                "nextCursor":rows[limit-1]["id"] if len(rows)>limit else None,
                "attempts":rows[:limit],"productionReady":False}

    def diagnostics(self,store,*,after=0,limit=50):
        """Bounded read-only page statistics; no full-history scan or remote I/O."""
        page=self.history(store,after=after,limit=limit)
        rows=page["attempts"]
        outcomes={status:0 for status in sorted(STATUS)}
        reconciliations={"verified-recorded-projection":0,"observed-pending-projection":0}
        elapsed=[]
        verified_elapsed=[]
        requests=set()
        verified_requests=set()
        missing=0
        unresolved_count=0
        for row in rows:
            validate_observation(row)
            request=row["request"]
            requests.add(request)
            status=row["status"]
            reconciliation=row["reconciliation_status"]
            if status is None:
                missing+=1
            else:
                outcomes[status]+=1
                if status!="not-dispatched-deadline":
                    elapsed.append(row["elapsed_ms"])
                if status=="verified-projected":
                    verified_elapsed.append(row["elapsed_ms"])
                    verified_requests.add(request)
            if reconciliation is not None:
                reconciliations[reconciliation]+=1
                if reconciliation=="verified-recorded-projection":
                    verified_requests.add(request)
            unresolved_count+=int(unresolved(row))
        return {"scope":"local-operator-observation-page","crossPageAtomic":False,
                "afterAttempt":after,"nextCursor":page["nextCursor"],
                "pageRecords":len(rows),"distinctRequestsInPage":len(requests),
                "repeatedRequestRecordsInPage":len(rows)-len(requests),
                "outcomes":outcomes,"reconciliations":reconciliations,
                "withoutOutcome":missing,"unresolvedInPage":unresolved_count,
                "knownDispatched":len(elapsed),
                "dispatchUnknown":missing,
                "notDispatched":outcomes["not-dispatched-deadline"],
                "distinctVerifiedRequestsInPage":len(verified_requests),
                "elapsedScope":"completed-dispatched-observations-only",
                "completedElapsed":elapsed_summary(elapsed),
                "verifiedElapsed":elapsed_summary(verified_elapsed),
                "wallClockThroughput":None,"productionReady":False}
