"""Transactional authority core. Service-side only; not a deployed service.

The operator owns the database, clock, authenticated identity adapter and validator.
Never expose this class or database directly to producers. Git is a downstream
projection; a Git ref alone is not a publication receipt.
"""
import hashlib
import math
import json
import re
import secrets
import sqlite3
import threading
import time
from contextlib import contextmanager, closing
from pathlib import Path

from publish_candidate import (describe, check_dependencies, lookup, read_remote, MANIFEST, MAX_TOTAL, MAX_FILE,
                               optional_ref, exact_directory, verify_commit, digest, _project_candidate)
from verify_acceptance import canonical, strict_json
from authority_witness import WitnessGuard, WitnessError

# Only bounded, fixed-cardinality counters; never store user text, credentials,
# capabilities, request identifiers or candidate contents in telemetry.
REJECTION_COUNTERS = {
    "LEASE_INACTIVE":"staleRejections", "STALE_FENCE":"staleRejections",
    "UNAUTHORIZED":"authorizationFailures", "INVALID_CAPABILITY":"authorizationFailures",
    "CLAIM_CONTENTION":"claimContention", "REQUEST_CONFLICT":"requestConflicts",
    "REVISION_ALREADY_PUBLISHED":"revisionConflicts", "PROJECTION_REF_CHANGED":"projectionConflicts",
    "UNRECORDED_PROJECTION_REF":"projectionConflicts", "CLOCK_UNAVAILABLE":"clockFailures",
}

# Fixed cardinality, no asset/actor/request labels. Bucket upper bounds in ms.
LATENCY_KINDS = ("claim","renew","release","publication","projection")
LATENCY_BOUNDS = (0,1,2,5,10,20,50,100,200,500,1000,2000,5000,10000,
                  30000,60000,120000,300000)
LATENCY_LABELS = tuple(str(v) for v in LATENCY_BOUNDS)+("overflow",)

class WriterMetrics:
    """Fixed-cardinality instance-local diagnostics; not durable authority state."""
    KINDS=("writerWait","writerHold","mainRefCheckUnderWriter",
           "projectionRefCheckUnderWriter","witnessReadUnderWriter",
           "witnessCommitUnderWriter")

    def __init__(self):
        self.lock=threading.Lock()
        self.rows={kind:[0,0,0,0,[0]*len(LATENCY_LABELS)] for kind in self.KINDS}

    def record(self,kind,started,finished,failed=False):
        ms=math.ceil(max(0,finished-started)*1000)
        index=next((i for i,bound in enumerate(LATENCY_BOUNDS) if ms<=bound),len(LATENCY_BOUNDS))
        with self.lock:
            row=self.rows[kind]
            row[0]+=1
            row[1]+=ms
            row[2]=max(row[2],ms)
            row[3]+=int(failed)
            row[4][index]+=1

    @contextmanager
    def measure(self,kind):
        started=time.monotonic()
        failed=True
        try:
            yield
            failed=False
        finally:
            self.record(kind,started,time.monotonic(),failed)

    def snapshot(self):
        with self.lock:
            result={}
            for kind,(count,total,maximum,failed,buckets) in self.rows.items():
                def upper(percent):
                    if not count:
                        return None
                    rank=(count*percent+99)//100
                    cumulative=0
                    for samples,bound in zip(buckets,(*LATENCY_BOUNDS,maximum)):
                        cumulative+=samples
                        if cumulative>=rank:
                            return min(bound,maximum)
                result[kind]={"count":count,"failed":failed,
                              "meanMs":round(total/count,3) if count else None,
                              "maxMs":maximum if count else None,
                              "p50UpperBoundMs":upper(50),"p95UpperBoundMs":upper(95),
                              "p99UpperBoundMs":upper(99)}
            return {"scope":"this Authority instance; non-durable; all observed attempts",
                    "rounding":"ceil milliseconds; nearest-rank bucket upper bound",
                    "metrics":result}

SCHEMA = """
CREATE TABLE meta (id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL,
                   inventory TEXT NOT NULL, policy TEXT NOT NULL, last_time INTEGER NOT NULL);
CREATE TABLE leases (asset TEXT PRIMARY KEY, actor INTEGER NOT NULL, fence INTEGER NOT NULL,
                     capability TEXT NOT NULL, expiry INTEGER NOT NULL, released INTEGER NOT NULL);
CREATE TABLE requests (id TEXT PRIMARY KEY, actor INTEGER NOT NULL, fingerprint TEXT NOT NULL,
                       receipt BLOB NOT NULL);
CREATE TABLE lease_events (asset TEXT NOT NULL, fence INTEGER NOT NULL CHECK(fence>0),
                           request TEXT UNIQUE NOT NULL REFERENCES requests(id),
                           event BLOB NOT NULL, event_hash TEXT NOT NULL,
                           PRIMARY KEY(asset,fence));
CREATE TABLE used_capabilities (asset TEXT NOT NULL, capability TEXT NOT NULL,
                                PRIMARY KEY(asset,capability));
CREATE TABLE publications (asset TEXT NOT NULL, revision TEXT NOT NULL, request TEXT UNIQUE NOT NULL,
                           receipt BLOB NOT NULL, PRIMARY KEY(asset, revision),
                           FOREIGN KEY(request) REFERENCES requests(id));
CREATE TABLE files (request TEXT NOT NULL REFERENCES publications(request), name TEXT NOT NULL,
                    data BLOB NOT NULL, PRIMARY KEY(request,name));
CREATE TABLE projections (request TEXT PRIMARY KEY REFERENCES publications(request),
                          receipt BLOB NOT NULL);
CREATE TABLE projection_intents (request TEXT PRIMARY KEY REFERENCES publications(request),
                                 intent BLOB NOT NULL);
CREATE TABLE successor_attestations (digest TEXT PRIMARY KEY,
    request TEXT NOT NULL REFERENCES publications(request), receipt BLOB NOT NULL);
CREATE INDEX successor_attestations_request ON successor_attestations(request);
CREATE TABLE counters (name TEXT PRIMARY KEY, count INTEGER NOT NULL CHECK(count>=0));
CREATE TABLE durations (kind TEXT PRIMARY KEY, count INTEGER NOT NULL, total INTEGER NOT NULL, maximum INTEGER NOT NULL);
"""
class Refused(ValueError):
    def __init__(self, code):
        self.code = code
        super().__init__(code)

def need(ok, code):
    if not ok:
        raise Refused(code)

def sha(data):
    return hashlib.sha256(data).hexdigest()

def initialize(path, manifest, producers, *, witness=None, witness_epoch=None):
    """Explicit offline provisioning. Never implicitly recreate missing state."""
    path = Path(path)
    need((witness is None)==(witness_epoch is None),"WITNESS_CONFIGURATION_MISMATCH")
    guard=WitnessGuard(witness,witness_epoch) if witness is not None else None
    genesis=guard.genesis() if guard else None
    need(not path.exists(), "STATE_ALREADY_EXISTS")
    import os
    fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    os.close(fd)
    with closing(sqlite3.connect(path)) as db:
        with db:
            db.executescript(SCHEMA)
            db.execute("INSERT INTO meta VALUES (1,?,?,?,0)",
                       (5 if guard else 4,sha(manifest),sha(canonical(sorted(producers)))))
            if guard:
                db.execute("CREATE TABLE witness_checkpoint (epoch TEXT PRIMARY KEY, "
                           "sequence INTEGER NOT NULL CHECK(sequence>=0), token TEXT NOT NULL)")
                db.execute("INSERT INTO witness_checkpoint VALUES (?,?,?)",(witness_epoch,*genesis))

class Authority:
    def __init__(self, path, manifest, producers, read_api, clock=None, validator=None, *,
                 witness=None, witness_epoch=None, writer_wait_ms=2000):
        need(type(writer_wait_ms) is int and 1<=writer_wait_ms<=15000,"INVALID_WRITER_WAIT")
        self.writer_wait_ms=writer_wait_ms
        self.path = Path(path).resolve()
        self.manifest = bytes(manifest)
        self.specs = {s["id"]: s for s in strict_json(self.manifest)["assets"]}
        self.producers = frozenset(producers)
        need(self.producers and all(type(p) is int and p > 0 for p in self.producers), "INVALID_POLICY")
        self.api = read_api
        self.clock = clock or (lambda: time.time_ns() // 1_000_000)
        # Dependency injection is for trusted deployment/test code only.
        self.validator = validator
        self.writer_metrics=WriterMetrics()
        need((witness is None)==(witness_epoch is None),"WITNESS_CONFIGURATION_MISMATCH")
        self.witness=WitnessGuard(witness,witness_epoch) if witness is not None else None

    def check_binding(self, db, meta):
        need(meta is not None and meta["inventory"] == sha(self.manifest)
             and meta["policy"] == sha(canonical(sorted(self.producers))),"STATE_BINDING_MISMATCH")
        need(meta["version"] in (2,3,4,5),"STATE_BINDING_MISMATCH")
        need((meta["version"] in (3,5))==(self.witness is not None),"WITNESS_CONFIGURATION_MISMATCH")
        if meta["version"] in (4,5):
            need(db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='successor_attestations'").fetchone()
                 is not None,"STATE_CORRUPT")
        return self.witness.check(db) if self.witness else None

    def commit_checked(self,db,previous,changes):
        if self.witness:
            with self.writer_metrics.measure("witnessCommitUnderWriter"):
                if db.total_changes!=changes:
                    self.witness.before_commit(db,previous)
                else:
                    need(self.witness.check(db)==previous,"WITNESS_STATE_DIVERGED")
        db.commit()

    @contextmanager
    def transaction(self):
        db = None
        wait_started=acquired=wait_finished=None
        completed=False
        try:
            db = sqlite3.connect(self.path.as_uri()+"?mode=rw", uri=True, timeout=15, isolation_level=None)
            db.row_factory = sqlite3.Row
            db.execute("PRAGMA foreign_keys=ON")
            db.execute("PRAGMA synchronous=FULL")
            # Limit only admission. Keep the existing longer busy timeout for
            # an admitted transaction's commit (especially after witness CAS).
            db.execute("PRAGMA busy_timeout="+str(self.writer_wait_ms))
            wait_started=time.monotonic()
            try:
                db.execute("BEGIN IMMEDIATE")
                acquired=time.monotonic()
            except sqlite3.Error as exc:
                if getattr(exc,"sqlite_errorcode",0)&255==sqlite3.SQLITE_BUSY:
                    raise Refused("WRITER_BUSY") from None
                raise
            finally:
                wait_finished=time.monotonic()
            db.execute("PRAGMA busy_timeout=15000")
            meta = db.execute("SELECT * FROM meta WHERE id=1").fetchone()
            if self.witness:
                with self.writer_metrics.measure("witnessReadUnderWriter"):
                    previous=self.check_binding(db,meta)
            else:
                previous=self.check_binding(db,meta)
            changes=db.total_changes
            db.execute("SAVEPOINT operation")
            try:
                yield db
            except Refused as exc:
                # A rejected operation must not undo the observed clock high-water
                # mark. Roll back domain writes, retain the writer lock and clock.
                observed = db.execute("SELECT last_time FROM meta WHERE id=1").fetchone()[0]
                db.execute("ROLLBACK TO operation")
                # SQLite total_changes includes rolled-back writes. Compare
                # only mutations that will survive the savepoint rollback.
                changes=db.total_changes
                db.execute("UPDATE meta SET last_time=? WHERE id=1 AND last_time<?",
                           (observed,observed))
                if exc.code in REJECTION_COUNTERS:
                    self.count(db, REJECTION_COUNTERS[exc.code])
                self.commit_checked(db,previous,changes)
                raise
            self.commit_checked(db,previous,changes)
            completed=True
        except WitnessError as exc:
            if db is not None:
                db.rollback()
            raise Refused(str(exc)) from None
        except sqlite3.Error:
            if db is not None:
                db.rollback()
            raise Refused("STATE_UNAVAILABLE") from None
        except BaseException:
            if db is not None:
                db.rollback()
            raise
        finally:
            try:
                if db is not None:
                    db.close()
            finally:
                finished=time.monotonic()
                # No additional SQL or witness updates for lock telemetry.
                if wait_started is not None and wait_finished is not None:
                    self.writer_metrics.record("writerWait",wait_started,wait_finished,acquired is None)
                if acquired is not None:
                    self.writer_metrics.record("writerHold",acquired,finished,not completed)

    @contextmanager
    def read_transaction(self):
        """Read committed snapshot without reserving SQLite's sole writer slot."""
        try:
            with closing(sqlite3.connect(self.path.as_uri()+"?mode=ro",uri=True,
                                         timeout=15,isolation_level=None)) as db:
                db.row_factory=sqlite3.Row
                db.execute("PRAGMA query_only=ON")
                db.execute("BEGIN")
                meta=db.execute("SELECT * FROM meta WHERE id=1").fetchone()
                previous=self.check_binding(db,meta)
                yield db
                # A witnessed snapshot must still match the external checkpoint
                # at the end of observation. No witness advance for pure reads.
                if self.witness:
                    need(self.witness.check(db)==previous,"WITNESS_STATE_DIVERGED")
                db.rollback()
        except WitnessError as exc:
            raise Refused(str(exc)) from None
        except sqlite3.Error:
            raise Refused("STATE_UNAVAILABLE") from None

    def now(self, db):
        now = self.clock()
        prior = db.execute("SELECT last_time FROM meta WHERE id=1").fetchone()[0]
        need(type(now) is int and now > 0 and now >= prior, "CLOCK_UNAVAILABLE")
        if now>prior:
            db.execute("UPDATE meta SET last_time=? WHERE id=1", (now,))
        return now

    @staticmethod
    def count(db, name):
        db.execute("INSERT INTO counters VALUES (?,1) ON CONFLICT(name) DO UPDATE SET count=count+1", (name,))

    @staticmethod
    def duration(db, kind, started):
        need(kind in LATENCY_KINDS,"INVALID_METRIC_KIND")
        elapsed = max(0, (time.monotonic_ns()-started)//1_000_000)
        db.execute("INSERT INTO durations VALUES (?,1,?,?) ON CONFLICT(kind) DO UPDATE SET "
                   "count=count+1,total=total+excluded.total,maximum=max(maximum,excluded.maximum)",
                   (kind,elapsed,elapsed))
        bucket=next((str(bound) for bound in LATENCY_BOUNDS if elapsed<=bound),"overflow")
        Authority.count(db,"latency:"+kind+":"+bucket)

    @staticmethod
    def latency_summary(row, counters):
        kind=row["kind"]
        count,total,maximum=row["count"],row["total"],row["maximum"]
        need(kind in LATENCY_KINDS and type(count) is int and count>0
             and type(total) is int and type(maximum) is int
             and count*maximum>=total>=maximum>=0,"STATE_CORRUPT")
        samples=[counters.get("latency:"+kind+":"+label,0) for label in LATENCY_LABELS]
        need(all(type(v) is int and v>=0 for v in samples) and sum(samples)<=count,
             "STATE_CORRUPT")
        covered=sum(samples)
        # Integer millisecond buckets have inclusive upper bounds and lower
        # bounds one greater than the previous upper bound. Even incomplete
        # historical coverage must be compatible with the aggregate sum/max.
        # Unknown legacy samples may occupy any duration in [0,maximum].
        missing=count-covered
        bounds=(*LATENCY_BOUNDS,maximum)
        lower_total=0
        upper_total=missing*maximum
        maximum_cost=maximum if missing else None
        lower=0
        for n,bound in zip(samples,bounds):
            upper=min(bound,maximum)
            if n:
                need(lower<=upper,"STATE_CORRUPT")
                lower_total+=n*lower
                upper_total+=n*upper
                if lower<=maximum<=bound:
                    # At least one sample must actually reach the recorded max.
                    cost=maximum-lower
                    maximum_cost=cost if maximum_cost is None else min(maximum_cost,cost)
            lower=bound+1
        need(maximum_cost is not None and lower_total+maximum_cost<=total<=upper_total,
             "STATE_CORRUPT")
        # Existing schema-v2 aggregates may predate buckets. Never estimate
        # quantiles from an incomplete sample or silently discard old totals.
        def upper(percent):
            if covered!=count:
                return None
            rank=(count*percent+99)//100
            cumulative=0
            for n,bound in zip(samples,bounds):
                cumulative+=n
                if cumulative>=rank:
                    return min(bound,maximum)
            raise Refused("STATE_CORRUPT")
        return {"count":count,"meanMs":round(total/count,3),"maxMs":maximum,
                "histogramSamples":covered,"histogramComplete":covered==count,
                "percentileMethod":"nearest-rank bucket upper bound; not exact quantile",
                "p50UpperBoundMs":upper(50),"p95UpperBoundMs":upper(95),
                "p99UpperBoundMs":upper(99)}

    def observe_rejection(self, code):
        # A caller authentication failure can happen before a normal transaction.
        # If telemetry itself is unavailable the request still fails closed.
        if code in REJECTION_COUNTERS:
            with self.transaction() as db:
                self.count(db, REJECTION_COUNTERS[code])

    def actor(self, actor, asset=None):
        if type(actor) is not int or actor not in self.producers:
            self.observe_rejection("UNAUTHORIZED")
            raise Refused("UNAUTHORIZED")
        need(asset is None or isinstance(asset,str) and asset in self.specs, "UNKNOWN_ASSET")

    def request(self, actor, asset, request, capability, action, fields):
        self.actor(actor, asset)
        need(isinstance(request, str) and re.fullmatch(r"[a-f0-9]{32}", request), "INVALID_REQUEST")
        need(type(capability) is bytes and len(capability) == 32, "INVALID_CAPABILITY")
        cap = sha(capability)
        return cap, sha(canonical([actor, asset, action, cap, fields]))

    def checked_request(self, db, row):
        """Refuse inconsistent historical receipts before returning them to callers."""
        try:
            receipt=strict_json(row["receipt"])
            need(isinstance(receipt,dict) and canonical(receipt)==row["receipt"]
                 and receipt["requestId"]==row["id"] and receipt["actorId"]==row["actor"],
                 "STATE_CORRUPT")
            if receipt.get("status")=="authority-committed":
                publication=db.execute("SELECT asset,revision,receipt FROM publications WHERE request=?",(row["id"],)).fetchone()
                need(publication is not None and publication["receipt"]==row["receipt"]
                     and publication["asset"]==receipt["asset"] and publication["revision"]==receipt["revision"]
                     and receipt["inventorySHA256"]==sha(self.manifest),"STATE_CORRUPT")
                event_row=db.execute("SELECT * FROM lease_events WHERE asset=? AND fence=?",
                                     (receipt["asset"],receipt["fence"])).fetchone()
                need(event_row is not None,"STATE_CORRUPT")
                event=self.decode_event(event_row)
                need(event["actorId"]==receipt["actorId"] and event["action"]!="release"
                     and event["decidedAtMs"]<=receipt["decidedAtMs"]<event["expiresAtMs"],"STATE_CORRUPT")
                later=db.execute("SELECT * FROM lease_events WHERE asset=? AND fence=?",
                                 (receipt["asset"],receipt["fence"]+1)).fetchone()
                if later:
                    need(receipt["decidedAtMs"]<=self.decode_event(later)["decidedAtMs"],"STATE_CORRUPT")
                fp=sha(canonical([receipt["actorId"],receipt["asset"],"publish",event["capabilitySHA256"],
                                  [receipt["fence"],receipt["base"],receipt["files"]]]))
                need(row["fingerprint"]==fp,"STATE_CORRUPT")
            else:
                event_row=db.execute("SELECT * FROM lease_events WHERE request=?",(row["id"],)).fetchone()
                need(event_row is not None,"STATE_CORRUPT")
                event=self.decode_event(event_row)
                generation=None if event["action"]=="claim" else event["fence"]-1
                fp=sha(canonical([event["actorId"],event["asset"],event["action"],event["capabilitySHA256"],
                                  [generation,event["ttl"]]]))
                need(receipt==self.event_receipt(event) and row["fingerprint"]==fp,"STATE_CORRUPT")
            return receipt
        except (ValueError,TypeError,KeyError,RecursionError) as exc:
            if isinstance(exc,Refused):
                raise
            raise Refused("STATE_CORRUPT") from None

    def replay(self, db, request, actor, fingerprint):
        row = db.execute("SELECT * FROM requests WHERE id=?", (request,)).fetchone()
        if row is None:
            return None
        need(row["actor"] == actor and secrets.compare_digest(row["fingerprint"], fingerprint), "REQUEST_CONFLICT")
        receipt=self.checked_request(db,row)
        self.count(db, "duplicateSuppression")
        return receipt

    @staticmethod
    def record(db, request, actor, fingerprint, receipt):
        db.execute("INSERT INTO requests VALUES (?,?,?,?)", (request, actor, fingerprint, canonical(receipt)))

    @staticmethod
    def decode_event(row):
        try:
            event=strict_json(row["event"])
            need(isinstance(event,dict) and set(event)=={
                "version","asset","fence","requestId","actorId","action",
                "capabilitySHA256","expiresAtMs","decidedAtMs","previousSHA256","ttl"},"STATE_CORRUPT")
            need(canonical(event)==row["event"] and sha(row["event"])==row["event_hash"]
                 and event["version"]==1 and event["asset"]==row["asset"]
                 and event["fence"]==row["fence"] and event["requestId"]==row["request"],
                 "STATE_CORRUPT")
            need(type(event["fence"]) is int and event["fence"]>0
                 and type(event["actorId"]) is int and event["actorId"]>0
                 and isinstance(event["capabilitySHA256"],str)
                 and re.fullmatch(r"[a-f0-9]{64}",event["capabilitySHA256"])
                 and isinstance(event["requestId"],str) and re.fullmatch(r"[a-f0-9]{32}",event["requestId"])
                 and event["action"] in ("claim","renew","release")
                 and type(event["ttl"]) is int and 60<=event["ttl"]<=86400
                 and type(event["decidedAtMs"]) is int and event["decidedAtMs"]>0
                 and type(event["expiresAtMs"]) is int
                 and (event["previousSHA256"] is None or
                      isinstance(event["previousSHA256"],str) and re.fullmatch(r"[a-f0-9]{64}",event["previousSHA256"])),
                 "STATE_CORRUPT")
            return event
        except (ValueError,TypeError,KeyError,RecursionError) as exc:
            if isinstance(exc,Refused):
                raise
            raise Refused("STATE_CORRUPT") from None

    @staticmethod
    def event_receipt(event):
        return {key:event[key] for key in ("version","action","asset","actorId","requestId",
                                           "fence","expiresAtMs","decidedAtMs")}

    @classmethod
    def lease(cls, db, asset):
        """Check the mutable cache against its append-only event head and request."""
        row=db.execute("SELECT * FROM leases WHERE asset=?",(asset,)).fetchone()
        last=db.execute("SELECT * FROM lease_events WHERE asset=? ORDER BY fence DESC LIMIT 1",(asset,)).fetchone()
        need((row is None)==(last is None),"STATE_CORRUPT")
        if row is None:
            need(db.execute("SELECT 1 FROM used_capabilities WHERE asset=?",(asset,)).fetchone() is None,
                 "STATE_CORRUPT")
            return None
        event=cls.decode_event(last)
        request=db.execute("SELECT actor,receipt,fingerprint FROM requests WHERE id=?",(last["request"],)).fetchone()
        generation=None if event["action"]=="claim" else event["fence"]-1
        fingerprint=sha(canonical([event["actorId"],asset,event["action"],event["capabilitySHA256"],[generation,event["ttl"]]]))
        need(request is not None and request["actor"]==event["actorId"]
             and request["receipt"]==canonical(cls.event_receipt(event)) and request["fingerprint"]==fingerprint
             and row["fence"]==event["fence"] and row["actor"]==event["actorId"]
             and row["capability"]==event["capabilitySHA256"] and row["expiry"]==event["expiresAtMs"]
             and row["released"]==int(event["action"]=="release")
             and db.execute("SELECT 1 FROM used_capabilities WHERE asset=? AND capability=?",
                            (asset,row["capability"])).fetchone() is not None,
             "STATE_CORRUPT")
        if event["fence"]==1:
            need(event["action"]=="claim" and event["previousSHA256"] is None,"STATE_CORRUPT")
        else:
            previous=db.execute("SELECT event_hash FROM lease_events WHERE asset=? AND fence=?",
                                (asset,event["fence"]-1)).fetchone()
            need(previous is not None and event["previousSHA256"]==previous["event_hash"],"STATE_CORRUPT")
        return row

    def audit_lease_history(self, db, asset):
        """Replay the entire history; not a substitute for an external backup witness."""
        current=self.lease(db,asset)
        previous=None
        previous_hash=None
        seen_caps=set()
        count=0
        for row in db.execute("SELECT * FROM lease_events WHERE asset=? ORDER BY fence",(asset,)):
            event=self.decode_event(row)
            count+=1
            need(event["fence"]==count and event["previousSHA256"]==previous_hash
                 and event["actorId"] in self.producers,"STATE_CORRUPT")
            now=event["decidedAtMs"]
            cap=event["capabilitySHA256"]
            action=event["action"]
            if previous:
                need(now>=previous["decidedAtMs"],"STATE_CORRUPT")
            active=previous is not None and previous["action"]!="release" and now<previous["expiresAtMs"]
            if action=="claim":
                need(not active and cap not in seen_caps and event["expiresAtMs"]==now+event["ttl"]*1000,
                     "STATE_CORRUPT")
                seen_caps.add(cap)
            else:
                need(active and event["actorId"]==previous["actorId"] and cap==previous["capabilitySHA256"],
                     "STATE_CORRUPT")
                expiry=now if action=="release" else max(now+event["ttl"]*1000,previous["expiresAtMs"])
                need(event["expiresAtMs"]==expiry,"STATE_CORRUPT")
            request=db.execute("SELECT actor,receipt,fingerprint FROM requests WHERE id=?",(event["requestId"],)).fetchone()
            generation=None if action=="claim" else event["fence"]-1
            fp=sha(canonical([event["actorId"],asset,action,cap,[generation,event["ttl"]]]))
            need(request is not None and request["actor"]==event["actorId"]
                 and request["receipt"]==canonical(self.event_receipt(event)) and request["fingerprint"]==fp,
                 "STATE_CORRUPT")
            previous,previous_hash=event,row["event_hash"]
        recorded_caps={r["capability"] for r in db.execute("SELECT capability FROM used_capabilities WHERE asset=?",(asset,))}
        need(recorded_caps==seen_caps and (current is None if count==0 else current["fence"]==count),
             "STATE_CORRUPT")
        return count

    @staticmethod
    def active(row, now):
        return row is not None and not row["released"] and now < row["expiry"]

    def fence(self, db, asset, actor, generation, cap, now):
        row = self.lease(db, asset)
        need(self.active(row, now), "LEASE_INACTIVE")
        need(type(generation) is int and row["fence"] == generation, "STALE_FENCE")
        need(row["actor"] == actor and secrets.compare_digest(row["capability"], cap), "INVALID_CAPABILITY")
        return row

    def discover(self, actor):
        self.actor(actor)
        with self.transaction() as db:
            now = self.now(db)
            result = []
            for asset in sorted(self.specs):
                row = self.lease(db, asset)
                result.append({"asset": asset, "status": "active" if self.active(row, now) else
                               "available" if row is None else "released" if row["released"] else "expired",
                               "fence": row["fence"] if row else None})
            return result

    def check(self, actor, asset, generation, capability):
        self.actor(actor, asset)
        need(type(capability) is bytes and len(capability) == 32, "INVALID_CAPABILITY")
        with self.transaction() as db:
            now = self.now(db)
            row = self.fence(db, asset, actor, generation, sha(capability), now)
            return {"asset": asset, "fence": row["fence"], "expiresAtMs": row["expiry"], "observedAtMs": now}

    def change(self, actor, asset, request, capability, action, generation=None, ttl=3600):
        started=time.monotonic_ns()
        need(action in ("claim", "renew", "release") and type(ttl) is int and 60 <= ttl <= 86400,
             "INVALID_OPERATION")
        need(generation is None if action == "claim" else type(generation) is int and generation > 0,
             "INVALID_FENCE")
        cap, fingerprint = self.request(actor, asset, request, capability, action, [generation, ttl])
        with self.transaction() as db:
            now = self.now(db)
            row = self.lease(db, asset)
            old = self.replay(db, request, actor, fingerprint)
            if old is not None:
                return old
            if action == "claim":
                need(not self.active(row, now), "CLAIM_CONTENTION")
                need(db.execute("SELECT 1 FROM used_capabilities WHERE asset=? AND capability=?",
                                (asset,cap)).fetchone() is None,"FRESH_CAPABILITY_REQUIRED")
            else:
                row = self.fence(db, asset, actor, generation, cap, now)
            fence = row["fence"] + 1 if row else 1
            expiry = now if action == "release" else now + ttl * 1000
            if action == "renew":
                expiry = max(expiry, row["expiry"])
            db.execute("INSERT OR REPLACE INTO leases VALUES (?,?,?,?,?,?)",
                       (asset, actor, fence, cap, expiry, int(action == "release")))
            receipt = {"version":1,"action":action,"asset":asset,"actorId":actor,"requestId":request,
                       "fence":fence,"expiresAtMs":expiry,"decidedAtMs":now}
            self.record(db, request, actor, fingerprint, receipt)
            prior=db.execute("SELECT event_hash FROM lease_events WHERE asset=? AND fence=?",(asset,fence-1)).fetchone()
            event=dict(receipt,capabilitySHA256=cap,ttl=ttl,previousSHA256=prior["event_hash"] if prior else None)
            raw=canonical(event)
            db.execute("INSERT INTO lease_events VALUES (?,?,?,?,?)",(asset,fence,request,raw,sha(raw)))
            if action=="claim":
                db.execute("INSERT INTO used_capabilities VALUES (?,?)",(asset,cap))
            self.duration(db,action,started)
            return receipt

    def submit(self, actor, asset, request, capability, generation, base, files):
        started = time.monotonic_ns()
        self.actor(actor, asset)
        need(type(generation) is int and generation > 0, "INVALID_FENCE")
        need(isinstance(base,str) and re.fullmatch(r"[a-f0-9]{40}",base), "INVALID_BASE")
        need(type(files) is dict and 0 < len(files) <= 11 and all(
            isinstance(k,str) and type(v) is bytes and 0 < len(v) <= MAX_FILE for k,v in files.items())
            and sum(map(len,files.values())) <= MAX_TOTAL, "INVALID_FILES")
        files = dict(files)
        descriptor, _, candidate_path = describe(files, self.specs)
        need(descriptor["id"] == asset, "WRONG_ASSET")
        revision = descriptor["revision"]
        hashes = {k:sha(v) for k,v in files.items()}
        cap, fingerprint = self.request(actor, asset, request, capability, "publish", [generation,base,hashes])
        # Fast retry uses the durable original receipt, not the current lease.
        with self.transaction() as db:
            now = self.now(db)
            old = self.replay(db, request, actor, fingerprint)
            if old is not None:
                return old
            self.fence(db, asset, actor, generation, cap, now)
        # Validate outside the writer transaction. Only trusted code runs here.
        need(self.api.get("git/ref/heads/main")["object"]["sha"] == base, "STALE_BASE")
        tree = self.api.get("git/commits/"+base)["tree"]["sha"]
        need(read_remote(self.api,lookup(self.api,tree,MANIFEST)) == self.manifest, "STALE_INVENTORY")
        need(lookup(self.api,tree,candidate_path) is None, "REVISION_ALREADY_ON_BASE")
        check_dependencies(self.api,tree,files,self.specs,**({"validate":self.validator} if self.validator else {}))
        # Single serialized decision: lease mutation, receipt and durable exact bytes
        # are in the same database. No Git reference is mutated in this operation.
        with self.transaction() as db:
            old = self.replay(db, request, actor, fingerprint)
            if old is not None:
                return old
            with self.writer_metrics.measure("mainRefCheckUnderWriter"):
                need(self.api.get("git/ref/heads/main")["object"]["sha"] == base, "STALE_BASE")
            need(db.execute("SELECT 1 FROM publications WHERE asset=? AND revision=?",(asset,revision)).fetchone() is None,
                 "REVISION_ALREADY_PUBLISHED")
            now = self.now(db)
            self.fence(db, asset, actor, generation, cap, now)
            receipt = {"version":1,"status":"authority-committed","asset":asset,"revision":revision,
                       "requestId":request,"actorId":actor,"fence":generation,"base":base,
                       "inventorySHA256":sha(self.manifest),"files":hashes,"decidedAtMs":now,
                       "projection":"not-performed"}
            self.record(db, request, actor, fingerprint, receipt)
            db.execute("INSERT INTO publications VALUES (?,?,?,?)",(asset,revision,request,canonical(receipt)))
            db.executemany("INSERT INTO files VALUES (?,?,?)",((request,k,v) for k,v in files.items()))
            self.duration(db, "publication", started)
            return receipt

    def status(self, actor, request):
        self.actor(actor)
        with self.read_transaction() as db:
            row = db.execute("SELECT * FROM requests WHERE id=?",(request,)).fetchone()
            need(row is not None and row["actor"] == actor,"REQUEST_NOT_FOUND")
            return self.checked_request(db,row)

    def publication_bytes(self, request):
        """Trusted projection worker only, not a producer endpoint."""
        with self.read_transaction() as db:
            row=db.execute("SELECT * FROM requests WHERE id=?",(request,)).fetchone()
            need(row is not None,"REQUEST_NOT_FOUND")
            receipt=self.checked_request(db,row)
            need(receipt.get("status")=="authority-committed","NOT_A_PUBLICATION")
            files = {r["name"]:r["data"] for r in db.execute("SELECT name,data FROM files WHERE request=?",(request,))}
            need({k:sha(v) for k,v in files.items()} == receipt["files"],"STATE_CORRUPT")
            return receipt, files

    def projection(self, request):
        with self.read_transaction() as db:
            row = db.execute("SELECT receipt FROM projections WHERE request=?", (request,)).fetchone()
            return strict_json(row["receipt"]) if row else None

    def publication_status(self, actor, request):
        receipt = self.status(actor, request)
        need(receipt.get("status") == "authority-committed", "NOT_A_PUBLICATION")
        return {"authority":receipt,"gitProjection":self.projection(request)}

    def projection_intent(self, request):
        with self.read_transaction() as db:
            row = db.execute("SELECT intent FROM projection_intents WHERE request=?", (request,)).fetchone()
            return strict_json(row["intent"]) if row else None

    def select_projection_commit(self, request, receipt, branch, tree, base, existing, create):
        expected = {"version":1,"requestId":request,"authorityReceiptSHA256":sha(canonical(receipt)),
                    "branch":branch,"tree":tree,"base":base}

        def verify(intent):
            need(isinstance(intent,dict) and set(intent)==set(expected)|{"commit"}
                 and all(intent[k]==v for k,v in expected.items())
                 and isinstance(intent["commit"],str) and re.fullmatch(r"[a-f0-9]{40}",intent["commit"]),
                 "PROJECTION_INTENT_MISMATCH")
            need(existing is None or existing==intent["commit"],"PROJECTION_REF_CHANGED")
            return intent["commit"]

        def read(db):
            row=db.execute("SELECT intent FROM projection_intents WHERE request=?",(request,)).fetchone()
            return strict_json(row["intent"]) if row else None

        with self.transaction() as db:
            intent=read(db)
            if db.execute("SELECT 1 FROM projections WHERE request=?",(request,)).fetchone():
                need(intent is not None and existing is not None,"PROJECTION_REF_CHANGED")
            if intent is not None:
                self.count(db,"recoveryOperations")
                return verify(intent)
            need(existing is None,"UNRECORDED_PROJECTION_REF")
        # Git objects are unreachable until a ref is created. Two workers may
        # prepare different objects, but only one durable intent can win.
        proposed=create()
        need(isinstance(proposed,str) and re.fullmatch(r"[a-f0-9]{40}",proposed),"INVALID_PROJECTION_COMMIT")
        with self.transaction() as db:
            intent=read(db)
            if intent is not None:
                self.count(db,"recoveryOperations")
                return verify(intent)
            intent=dict(expected,commit=proposed)
            db.execute("INSERT INTO projection_intents VALUES (?,?)",(request,canonical(intent)))
            return proposed

    def pending_projections(self, limit=100):
        """Operator-only bounded deterministic recovery inventory."""
        need(type(limit) is int and 1 <= limit <= 1000,"INVALID_LIMIT")
        with self.read_transaction() as db:
            return [r["request"] for r in db.execute(
                "SELECT p.request FROM publications p LEFT JOIN projections g ON p.request=g.request "
                "WHERE g.request IS NULL ORDER BY p.rowid LIMIT ?",(limit,))]

    def project(self, request, write_api):
        """Trusted worker only. Not a producer RPC or enabled production CLI.

        Authority decisions survive Git outages; projection of an already accepted
        decision is not a new production operation and never needs a live lease.
        """
        started=time.monotonic_ns()
        receipt, files = self.publication_bytes(request)
        branch = "arctic-leap/candidate/"+receipt["asset"]+"/"+receipt["revision"]
        previous = self.projection(request)
        if previous is not None and optional_ref(write_api,branch) != previous["git"]["commit"]:
            self.observe_rejection("PROJECTION_REF_CHANGED")
            raise Refused("PROJECTION_REF_CHANGED")
        git = _project_candidate(write_api, receipt["base"], files, self.manifest,
                                 require_current=False,select_commit=lambda *args:
                                 self.select_projection_commit(request,receipt,*args))
        need(git["status"] == "candidate-bytes-verified" and git["branch"] == branch
             and git["revision"] == receipt["revision"] and git["base"] == receipt["base"],
             "PROJECTION_MISMATCH")
        result = {"version":1,"requestId":request,"authorityReceiptSHA256":sha(canonical(receipt)),"git":git}
        with self.transaction() as db:
            row = db.execute("SELECT receipt FROM projections WHERE request=?",(request,)).fetchone()
            intent_row=db.execute("SELECT intent FROM projection_intents WHERE request=?",(request,)).fetchone()
            need(intent_row is not None,"PROJECTION_INTENT_MISSING")
            intent=strict_json(intent_row["intent"])
            need(intent["commit"]==git["commit"] and intent["tree"]==git["tree"]
                 and intent["authorityReceiptSHA256"]==result["authorityReceiptSHA256"],"PROJECTION_INTENT_MISMATCH")
            if row:
                need(row["receipt"] == canonical(result), "PROJECTION_CONFLICT")
            else:
                with self.writer_metrics.measure("projectionRefCheckUnderWriter"):
                    need(optional_ref(write_api,branch) == git["commit"], "PROJECTION_REF_CHANGED")
                db.execute("INSERT INTO projections VALUES (?,?)",(request,canonical(result)))
                self.duration(db,"projection",started)
        return result

    def verify_publication(self, api, asset, revision, base, head, actor):
        """Read exact authoritative bytes and recorded projection; no Git writes."""
        with self.read_transaction() as db:
            row = db.execute("SELECT request FROM publications WHERE asset=? AND revision=?",(asset,revision)).fetchone()
            need(row is not None,"PUBLICATION_RECEIPT_MISSING")
            request = row["request"]
        receipt, files = self.publication_bytes(request)
        projected = self.projection(request)
        need(projected is not None,"PROJECTION_PENDING")
        need(receipt["base"] == base and receipt["actorId"] == actor
             and receipt["asset"] == asset and receipt["revision"] == revision
             and projected["requestId"] == request and projected["authorityReceiptSHA256"] == sha(canonical(receipt)),
             "PUBLICATION_BINDING_MISMATCH")
        git = projected["git"]
        intent=self.projection_intent(request)
        branch = "arctic-leap/candidate/"+asset+"/"+revision
        need(intent == {"version":1,"requestId":request,"authorityReceiptSHA256":sha(canonical(receipt)),
                        "branch":branch,"tree":git["tree"],"base":base,"commit":head},
             "PROJECTION_INTENT_MISMATCH")
        need(git["branch"] == branch and git["commit"] == head and git["base"] == base
             and git["revision"] == revision and optional_ref(api,branch) == head, "PROJECTION_REF_CHANGED")
        commit = api.get("git/commits/"+head)
        need(commit["sha"] == head and commit["tree"]["sha"] == git["tree"]
             and [p["sha"] for p in commit["parents"]] == [base], "PROJECTION_BINDING_MISMATCH")
        _, _, path = describe(files,self.specs)
        scoped = exact_directory(api,git["tree"],path,files)
        records = {p:digest(data) for p,data in scoped.items()}
        need(records == git["verified"], "PROJECTION_BINDING_MISMATCH")
        verify_commit(api,head,git["tree"],records,scoped)
        need(optional_ref(api,branch) == head,"PROJECTION_REF_CHANGED")
        # Check current local/witness binding after remote readback; compare
        # exact immutable records, not an earlier cached observation.
        with self.read_transaction() as db:
            row=db.execute("SELECT receipt FROM publications WHERE request=?",(request,)).fetchone()
            projection=db.execute("SELECT receipt FROM projections WHERE request=?",(request,)).fetchone()
            recorded=db.execute("SELECT intent FROM projection_intents WHERE request=?",(request,)).fetchone()
            need(row is not None and row["receipt"]==canonical(receipt)
                 and projection is not None and projection["receipt"]==canonical(projected)
                 and recorded is not None and recorded["intent"]==canonical(intent),
                 "PUBLICATION_BINDING_MISMATCH")
        return {"authority":receipt,"gitProjection":projected}

    def reconciliation_snapshot(self, limit, after=None, *, include_totals=True):
        """Return validated page and optional counts; count-free mode uses one lookahead."""
        need(type(include_totals) is bool,"INVALID_AUDIT_SCOPE")
        need(type(limit) is int and 1<=limit<=1000,"INVALID_LIMIT")
        need(after is None or (isinstance(after,str) and re.fullmatch(r"[a-f0-9]{32}",after)),
             "INVALID_CURSOR")
        with self.read_transaction() as db:
            if after is not None:
                need(db.execute("SELECT 1 FROM publications WHERE request=?",(after,)).fetchone()
                     is not None,"INVALID_CURSOR")
            total=db.execute("SELECT count(*) FROM publications").fetchone()[0] if include_totals else None
            remaining=db.execute("SELECT count(*) FROM publications WHERE request>?",(after or "",)).fetchone()[0] if include_totals else None
            rows=[]
            lookahead=None
            for row in db.execute("SELECT p.request,p.asset,p.revision,p.receipt,i.intent,g.receipt AS projection "
                                  "FROM publications p LEFT JOIN projection_intents i ON p.request=i.request "
                                  "LEFT JOIN projections g ON p.request=g.request "
                                  "WHERE p.request>? ORDER BY p.request LIMIT ?",(after or "",limit if include_totals else limit+1)):
                if len(rows)==limit:
                    # Only the key is needed to detect a next page and recheck
                    # the observed boundary. Do not validate another receipt.
                    lookahead=row["request"]
                    break
                receipt=self.checked_request(db,db.execute("SELECT * FROM requests WHERE id=?",(row["request"],)).fetchone())
                need(receipt.get("status")=="authority-committed","STATE_CORRUPT")
                receipt_digest=sha(canonical(receipt))
                intent=strict_json(row["intent"]) if row["intent"] is not None else None
                projection=strict_json(row["projection"]) if row["projection"] is not None else None
                if row["intent"] is not None:
                    expected={"version":1,"requestId":row["request"],"authorityReceiptSHA256":receipt_digest,
                              "branch":"arctic-leap/candidate/"+row["asset"]+"/"+row["revision"],
                              "base":receipt["base"]}
                    need(isinstance(intent,dict) and set(intent)==set(expected)|{"commit","tree"}
                         and all(intent[k]==v for k,v in expected.items())
                         and all(isinstance(intent[k],str) and re.fullmatch(r"[a-f0-9]{40}",intent[k])
                                 for k in ("commit","tree")),"STATE_CORRUPT")
                if row["projection"] is not None:
                    need(intent is not None and isinstance(projection,dict)
                         and projection.get("requestId")==row["request"]
                         and projection.get("authorityReceiptSHA256")==receipt_digest
                         and isinstance(projection.get("git"),dict),"STATE_CORRUPT")
                    git=projection["git"]
                    need(all(git.get(k)==intent[k] for k in ("commit","tree","base","branch"))
                         and git.get("revision")==row["revision"]
                         and git.get("status")=="candidate-bytes-verified","STATE_CORRUPT")
                rows.append({"requestId":row["request"],"asset":row["asset"],"revision":row["revision"],
                             "base":receipt["base"],"actorId":receipt["actorId"],
                             "receiptSHA256":receipt_digest,"intent":intent,"projection":projection})
            return total,remaining,rows,lookahead

    def reconcile_projections(self, api, limit=100, after=None, *, include_totals=True):
        """Bounded keyset page; not an atomic audit across multiple pages."""
        total,remaining,rows,lookahead=self.reconciliation_snapshot(limit,after,include_totals=include_totals)
        main=api.get("git/ref/heads/main")["object"]["sha"]
        need(isinstance(main,str) and re.fullmatch(r"[a-f0-9]{40}",main),"REMOTE_STATE_UNAVAILABLE")
        findings=[]
        observed_refs={}
        for row in rows:
            branch="arctic-leap/candidate/"+row["asset"]+"/"+row["revision"]
            result={"requestId":row["requestId"],"asset":row["asset"],"revision":row["revision"],
                    "branch":branch,"base":row["base"],"baseCurrent":row["base"]==main}
            try:
                ref=optional_ref(api,branch)
                observed_refs[branch]=ref
                intent=row["intent"]
                projection=row["projection"]
                if projection is not None:
                    if ref is None:
                        status="completed-ref-missing"
                    elif intent is None or ref!=intent["commit"]:
                        status="completed-ref-conflict"
                    else:
                        self.verify_publication(api,row["asset"],row["revision"],row["base"],ref,row["actorId"])
                        status="completed-exact-verified"
                elif intent is None:
                    status="unprepared-no-ref" if ref is None else "unrecorded-ref-conflict"
                elif ref is None:
                    status="prepared-no-ref"
                elif ref!=intent["commit"]:
                    status="prepared-ref-conflict"
                else:
                    receipt,files=self.publication_bytes(row["requestId"])
                    commit=api.get("git/commits/"+ref)
                    need(commit["sha"]==ref and commit["tree"]["sha"]==intent["tree"]
                         and [p["sha"] for p in commit["parents"]]==[row["base"]],"PROJECTION_BINDING_MISMATCH")
                    _,_,path=describe(files,self.specs)
                    scoped=exact_directory(api,intent["tree"],path,files)
                    verify_commit(api,ref,intent["tree"],{p:digest(data) for p,data in scoped.items()},scoped)
                    need(optional_ref(api,branch)==ref,"PROJECTION_REF_CHANGED")
                    status="prepared-ref-exact-verified"
            except (ValueError,KeyError,TypeError,OSError) as exc:
                status="remote-verification-refused"
                # Never relay arbitrary transport exceptions into public evidence.
                result["errorCode"]=exc.code if isinstance(exc,Refused) else "REMOTE_VERIFICATION_UNAVAILABLE"
            result["status"]=status
            result["observedRef"]=ref if "ref" in locals() else None
            findings.append(result)
            if "ref" in locals():
                del ref
        # Re-read earlier refs after the last row, including observed absence.
        # This catches persistent drift during a page, not ABA or a global snapshot.
        for branch,observed in observed_refs.items():
            need(optional_ref(api,branch)==observed,"RECONCILIATION_CHANGED")
        need(self.reconciliation_snapshot(limit,after,include_totals=include_totals)==(total,remaining,rows,lookahead)
             and api.get("git/ref/heads/main")["object"]["sha"]==main,"RECONCILIATION_CHANGED")
        more=remaining>len(rows) if include_totals else lookahead is not None
        return {"status":"observed-bounded-reconciliation","main":main,"totalPublications":total,
                "populationCounts":"exact-at-observation" if include_totals else "not-computed",
                "observedPublications":len(rows),"complete":after is None and not more,
                "afterRequest":after,"nextCursor":rows[-1]["requestId"] if more else None,
                "remainingAfterPage":remaining-len(rows) if include_totals else None,
                "crossPageAtomic":False,"findings":findings,
                "orphanRefInventory":"not-enumerated","authorizationEnforced":False,
                "externalBackupFreshness":"not-verified","repairAuthorized":False}

    def audit_state(self):
        """Operator-only consistent local audit; no Git writes or remote claims."""
        with self.read_transaction() as db:
            need([r[0] for r in db.execute("PRAGMA quick_check")]==["ok"]
                 and not db.execute("PRAGMA foreign_key_check").fetchall(),"STATE_CORRUPT")
            for table in ("leases","lease_events","used_capabilities","publications"):
                need(all(r["asset"] in self.specs for r in db.execute("SELECT DISTINCT asset FROM "+table)),
                     "STATE_CORRUPT")
            events=sum(self.audit_lease_history(db,asset) for asset in sorted(self.specs))
            published=0
            projected=0
            pending=0
            for row in db.execute("SELECT p.asset,p.revision,p.request,p.receipt,r.receipt AS original,r.actor "
                                  "FROM publications p JOIN requests r ON p.request=r.id"):
                receipt=self.checked_request(db,db.execute("SELECT * FROM requests WHERE id=?",(row["request"],)).fetchone())
                need(row["receipt"]==row["original"] and receipt["requestId"]==row["request"]
                     and receipt["actorId"]==row["actor"] and receipt["asset"]==row["asset"]
                     and receipt["revision"]==row["revision"] and receipt["inventorySHA256"]==sha(self.manifest)
                     and receipt["status"]=="authority-committed","STATE_CORRUPT")
                files={f["name"]:sha(f["data"]) for f in db.execute("SELECT name,data FROM files WHERE request=?",(row["request"],))}
                need(files==receipt["files"],"STATE_CORRUPT")
                event_row=db.execute("SELECT * FROM lease_events WHERE asset=? AND fence=?",
                                     (row["asset"],receipt["fence"])).fetchone()
                need(event_row is not None,"STATE_CORRUPT")
                event=self.decode_event(event_row)
                need(event["actorId"]==receipt["actorId"] and event["action"]!="release"
                     and event["decidedAtMs"]<=receipt["decidedAtMs"]<event["expiresAtMs"],"STATE_CORRUPT")
                later=db.execute("SELECT * FROM lease_events WHERE asset=? AND fence=?",
                                 (row["asset"],receipt["fence"]+1)).fetchone()
                if later:
                    need(receipt["decidedAtMs"]<=self.decode_event(later)["decidedAtMs"],"STATE_CORRUPT")
                intent_row=db.execute("SELECT intent FROM projection_intents WHERE request=?",(row["request"],)).fetchone()
                projection_row=db.execute("SELECT receipt FROM projections WHERE request=?",(row["request"],)).fetchone()
                if intent_row:
                    intent=strict_json(intent_row["intent"])
                    expected={"version":1,"requestId":row["request"],"authorityReceiptSHA256":sha(row["receipt"]),
                              "branch":"arctic-leap/candidate/"+row["asset"]+"/"+row["revision"],"base":receipt["base"]}
                    need(set(intent)==set(expected)|{"commit","tree"} and all(intent[k]==v for k,v in expected.items())
                         and all(isinstance(intent[k],str) and re.fullmatch(r"[a-f0-9]{40}",intent[k]) for k in ("commit","tree")),
                         "STATE_CORRUPT")
                if projection_row:
                    need(intent_row is not None,"STATE_CORRUPT")
                    projection=strict_json(projection_row["receipt"])
                    git=projection["git"]
                    need(projection["requestId"]==row["request"] and projection["authorityReceiptSHA256"]==sha(row["receipt"])
                         and all(git[k]==intent[k] for k in ("commit","tree","base","branch"))
                         and git["revision"]==row["revision"] and git["status"]=="candidate-bytes-verified",
                         "STATE_CORRUPT")
                    projected+=1
                else:
                    pending+=1
                published+=1
            need(db.execute("SELECT count(*) FROM requests").fetchone()[0]==events+published,"STATE_CORRUPT")
            from successor_revalidation import audit_attestations
            successor_count=audit_attestations(self,db)
            return {"status":"local-state-verified","leaseEvents":events,"publications":published,
                    "successorAttestations":successor_count,
                    "projections":projected,"pendingProjections":pending,"remoteRefIntegrity":"not-verified",
                    "externalBackupFreshness":"not-verified",
                    "witnessCheckpoint":"matched-at-observation" if self.witness else "not-configured"}

    def telemetry(self):
        """Read-only observation of durable successful state; no invented failure counts."""
        try:
            with closing(sqlite3.connect(self.path.as_uri()+"?mode=ro",uri=True,timeout=15)) as db:
                db.row_factory=sqlite3.Row
                db.execute("BEGIN")
                meta=db.execute("SELECT * FROM meta WHERE id=1").fetchone()
                previous=self.check_binding(db,meta)
                now=self.clock()
                need(type(now) is int and now > 0 and now >= meta["last_time"], "CLOCK_UNAVAILABLE")
                leases=[row for asset in sorted(self.specs) if (row:=self.lease(db,asset)) is not None]
                need(len(leases)==db.execute("SELECT count(*) FROM leases").fetchone()[0],"STATE_CORRUPT")
                committed=db.execute("SELECT count(*) FROM publications").fetchone()[0]
                projected=db.execute("SELECT count(*) FROM projections").fetchone()[0]
                intents=db.execute("SELECT count(*) FROM projection_intents").fetchone()[0]
                need(projected <= intents <= committed,"STATE_CORRUPT")
                counters={r["name"]:r["count"] for r in db.execute("SELECT * FROM counters")}
                durations={r["kind"]:self.latency_summary(r,counters)
                           for r in db.execute("SELECT * FROM durations")}
                expected_latency_keys={"latency:"+kind+":"+label
                                       for kind in durations for label in LATENCY_LABELS}
                need(all(not name.startswith("latency:") or name in expected_latency_keys
                         for name in counters),"STATE_CORRUPT")
                if self.witness:
                    need(self.witness.check(db)==previous,"WITNESS_STATE_DIVERGED")
                return {"status":"observed-local-authority","observedAtMs":now,
                        "witnessCheckpoint": "matched-at-observation" if self.witness else "not-configured",
                        "counterScope":"committed local authority observations; failed storage and unobserved external requests excluded",
                        "activeLeases":sum(self.active(row,now) for row in leases),
                        "expiredLeases":sum(not row["released"] and now >= row["expiry"] for row in leases),
                        "successes":committed,"gitProjections":projected,"pendingProjections":committed-projected,
                        "preparedProjections":intents-projected,"unpreparedProjections":committed-intents,
                        **{k:counters.get(k,0) for k in ("staleRejections","authorizationFailures","duplicateSuppression",
                           "claimContention","recoveryOperations","requestConflicts","revisionConflicts","projectionConflicts","clockFailures")},
                        "publicationLatency":durations.get("publication"),
                        "projectionLatency":durations.get("projection"),
                        "claimLatency":durations.get("claim"),"renewLatency":durations.get("renew"),
                        "releaseLatency":durations.get("release"),"strandedStates":None,"writerDiagnostics":self.writer_metrics.snapshot()}
        except WitnessError as exc:
            raise Refused(str(exc)) from None
        except sqlite3.Error:
            raise Refused("STATE_UNAVAILABLE") from None
