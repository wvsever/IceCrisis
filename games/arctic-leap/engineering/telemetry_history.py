"""Operator-sampled durable telemetry. Separate from allocation authority.

No scheduling, network endpoint, or mutation of the engineering ledger.
A checkpoint captures cumulative process metrics and a disjoint ledger page.
"""
import hashlib
import json
import sqlite3
from pathlib import Path
from contextlib import closing, contextmanager
from ledger import canonical, identity, require
from metrics import ledger_report

MAX_EVENTS=1000
MAX_REPORT=100
MAX_RECORD_BYTES=262144

SCHEMA="""
CREATE TABLE source (id INTEGER PRIMARY KEY CHECK(id=1), ledger TEXT NOT NULL);
CREATE TABLE checkpoints (
 seq INTEGER PRIMARY KEY, request TEXT UNIQUE NOT NULL, at INTEGER NOT NULL,
 cursor INTEGER NOT NULL, anchor TEXT, payload TEXT NOT NULL);
"""

def anchor(row):
    return hashlib.sha256(canonical(list(row)).encode()).hexdigest()

def metric_delta(previous,current):
    """Counters and bucket counts only; interval maxima cannot be subtracted."""
    if previous is None or previous.get("epoch")!=current.get("epoch"):
        return None
    if previous["bucketUpperMs"]!=current["bucketUpperMs"]:
        return None
    if (set(previous["counters"])!=set(current["counters"]) or
            set(previous["latencies"])!=set(current["latencies"])):
        return None
    counters={k:v-previous["counters"][k] for k,v in current["counters"].items()}
    buckets={}
    for key,value in current["latencies"].items():
        old=previous["latencies"][key]["buckets"]
        new=value["buckets"]
        if len(old)!=len(new):
            return None
        buckets[key]=[b-a for a,b in zip(old,new)]
    require(all(v>=0 for v in counters.values()) and
            all(n>=0 for row in buckets.values() for n in row),"METRIC_COUNTER_ROLLBACK")
    return dict(counters=counters,bucketUpperMs=current["bucketUpperMs"],latencyBuckets=buckets)

class TelemetryHistory:
    def __init__(self,path,ledger):
        self.path=Path(path).resolve()
        self.ledger=ledger
        require(self.path!=ledger.path and self.path.is_file(),"HISTORY_UNAVAILABLE")
        with closing(sqlite3.connect(self.path.as_uri()+"?mode=ro",uri=True,timeout=5)) as db:
            row=db.execute("SELECT ledger FROM source WHERE id=1").fetchone()
            require(row is not None and row[0]==str(ledger.path),"HISTORY_SOURCE_MISMATCH")

    @staticmethod
    def provision(path,ledger):
        path=Path(path).resolve()
        require(path!=ledger.path,"HISTORY_SOURCE_MISMATCH")
        with path.open("xb"):
            pass
        with closing(sqlite3.connect(path)) as db:
            db.executescript(SCHEMA)
            db.execute("INSERT INTO source VALUES(1,?)",(str(ledger.path),))
            db.commit()

    @contextmanager
    def transaction(self):
        with closing(sqlite3.connect(self.path.as_uri()+"?mode=rw",uri=True,timeout=5,
                                    isolation_level=None)) as db:
            db.row_factory=sqlite3.Row
            db.execute("PRAGMA synchronous=FULL")
            db.execute("BEGIN IMMEDIATE")
            try:
                yield db
                db.commit()
            except BaseException:
                db.rollback()
                raise

    def checkpoint(self,request,service_metrics,limit=MAX_EVENTS):
        """One immutable operator sample. Same request ID returns the same record.

        Caller supplies the service instance's Metrics object, not agent input.
        The ledger is read in a single SQLite snapshot. No ledger locks held
        while waiting for GitHub; no network calls at all.
        """
        identity(request)
        require(type(limit) is int and 1<=limit<=MAX_EVENTS,"INVALID_HISTORY_LIMIT")
        with self.transaction() as db:
            old=db.execute("SELECT payload FROM checkpoints WHERE request=?",(request,)).fetchone()
            if old:
                saved=json.loads(old[0])
                require(saved["eventLimit"]==limit,"REQUEST_CONFLICT")
                return dict(saved,replayed=True)
            previous=db.execute("SELECT * FROM checkpoints ORDER BY seq DESC LIMIT 1").fetchone()
            cursor=previous["cursor"] if previous else 0
            previous_payload=json.loads(previous["payload"]) if previous else None
            previous_anchor=previous["anchor"] if previous else None
            now=int(self.ledger.clock())
            require(previous is None or now>=previous["at"],"HISTORY_CLOCK_ROLLBACK")
            with closing(sqlite3.connect(self.ledger.path.as_uri()+"?mode=ro",uri=True,timeout=5,
                                         isolation_level=None)) as source:
                source.execute("BEGIN")
                # Anchor includes immutable input/result and sequence, not merely max(seq).
                if cursor:
                    row=source.execute("SELECT seq,session,request,input,result,at FROM events WHERE seq=?",
                                       (cursor,)).fetchone()
                    require(row is not None and anchor(row)==previous_anchor,"HISTORY_LEDGER_DIVERGED")
                high=source.execute("SELECT coalesce(max(seq),0) FROM events").fetchone()[0]
                require(high>=cursor,"HISTORY_LEDGER_DIVERGED")
                rows=source.execute("SELECT seq,at,result FROM events WHERE seq>? ORDER BY seq LIMIT ?",
                                    (cursor,limit+1)).fetchall()
                page=rows[:limit]
                end=page[-1][0] if page else cursor
                if page:
                    require(all(row[0]==cursor+i+1 for i,row in enumerate(page)),
                            "HISTORY_LEDGER_GAP")
                    last=source.execute("SELECT seq,session,request,input,result,at FROM events WHERE seq=?",
                                        (end,)).fetchone()
                    last_anchor=anchor(last)
                else:
                    last_anchor=previous_anchor
                # Bounded sample of current assignments, not an unbounded COUNT.
                assignments=source.execute("SELECT active,expiry FROM assignments ORDER BY issue LIMIT 501").fetchall()
                source.commit()
            report=ledger_report(list(reversed(page)),limit)
            report["hasOlderEvents"]=False  # disjoint page, not recent-tail query
            report["scope"]="disjoint-engineering-ledger-event-page"
            observed=assignments[:500]
            states=dict(active=sum(a==1 and e>now for a,e in observed),
                        expiredUnreleased=sum(a==1 and e<=now for a,e in observed),
                        inactive=sum(a==0 for a,e in observed),
                        sampled=len(observed),complete=len(assignments)<=500)
            service=service_metrics.report()
            ledger=self.ledger.metrics.report()
            delta_service=metric_delta(previous_payload["service"] if previous else None,service)
            delta_ledger=metric_delta(previous_payload["ledgerProcess"] if previous else None,ledger)
            result=dict(kind="engineering-telemetry-checkpoint-v1",observedAt=now,
                        previousAt=previous["at"] if previous else None,eventLimit=limit,
                        cursorBefore=cursor,cursorAfter=end,ledgerHighWatermark=high,
                        hasMoreEvents=end<high,events=report,assignments=states,
                        service=service,ledgerProcess=ledger,
                        serviceDelta=delta_service,ledgerProcessDelta=delta_ledger)
            payload=canonical(result)
            require(len(payload.encode())<=MAX_RECORD_BYTES,"HISTORY_RECORD_LIMIT")
            db.execute("INSERT INTO checkpoints(request,at,cursor,anchor,payload) VALUES(?,?,?,?,?)",
                       (request,now,end,last_anchor,payload))
            return result

    def report(self,after=0,limit=MAX_REPORT):
        """Ascending keyset pagination. No whole-history scan or rate inference."""
        require(type(after) is int and after>=0 and type(limit) is int and
                1<=limit<=MAX_REPORT,"INVALID_HISTORY_LIMIT")
        with closing(sqlite3.connect(self.path.as_uri()+"?mode=ro",uri=True,timeout=5)) as db:
            rows=db.execute("SELECT seq,payload FROM checkpoints WHERE seq>? ORDER BY seq LIMIT ?",
                            (after,limit+1)).fetchall()
        page=rows[:limit]
        return dict(checkpoints=[dict(sequence=seq,**json.loads(payload)) for seq,payload in page],
                    nextAfter=page[-1][0] if len(rows)>limit else None)
