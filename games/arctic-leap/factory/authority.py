"""Transactional authority core. Service-side only; not a deployed service.

The operator owns the database, clock, authenticated identity adapter and validator.
Never expose this class or database directly to producers. Git is a downstream
projection; a Git ref alone is not a publication receipt.
"""
import hashlib
import json
import re
import secrets
import sqlite3
import time
from contextlib import contextmanager, closing
from pathlib import Path

from publish_candidate import (describe, check_dependencies, lookup, read_remote, MANIFEST, MAX_TOTAL, MAX_FILE,
                               optional_ref, exact_directory, verify_commit, digest, _project_candidate)
from verify_acceptance import canonical, strict_json

SCHEMA = """
CREATE TABLE meta (id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL,
                   inventory TEXT NOT NULL, policy TEXT NOT NULL, last_time INTEGER NOT NULL);
CREATE TABLE leases (asset TEXT PRIMARY KEY, actor INTEGER NOT NULL, fence INTEGER NOT NULL,
                     capability TEXT NOT NULL, expiry INTEGER NOT NULL, released INTEGER NOT NULL);
CREATE TABLE requests (id TEXT PRIMARY KEY, actor INTEGER NOT NULL, fingerprint TEXT NOT NULL,
                       receipt BLOB NOT NULL);
CREATE TABLE publications (asset TEXT NOT NULL, revision TEXT NOT NULL, request TEXT UNIQUE NOT NULL,
                           receipt BLOB NOT NULL, PRIMARY KEY(asset, revision),
                           FOREIGN KEY(request) REFERENCES requests(id));
CREATE TABLE files (request TEXT NOT NULL REFERENCES publications(request), name TEXT NOT NULL,
                    data BLOB NOT NULL, PRIMARY KEY(request,name));
CREATE TABLE projections (request TEXT PRIMARY KEY REFERENCES publications(request),
                          receipt BLOB NOT NULL);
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

def initialize(path, manifest, producers):
    """Explicit offline provisioning. Never implicitly recreate missing state."""
    path = Path(path)
    need(not path.exists(), "STATE_ALREADY_EXISTS")
    import os
    fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    os.close(fd)
    with closing(sqlite3.connect(path)) as db:
        with db:
            db.executescript(SCHEMA)
            db.execute("INSERT INTO meta VALUES (1,1,?,?,0)",
                       (sha(manifest), sha(canonical(sorted(producers)))))

class Authority:
    def __init__(self, path, manifest, producers, read_api, clock=None, validator=None):
        self.path = Path(path).resolve()
        self.manifest = bytes(manifest)
        self.specs = {s["id"]: s for s in strict_json(self.manifest)["assets"]}
        self.producers = frozenset(producers)
        need(self.producers and all(type(p) is int and p > 0 for p in self.producers), "INVALID_POLICY")
        self.api = read_api
        self.clock = clock or (lambda: time.time_ns() // 1_000_000)
        # Dependency injection is for trusted deployment/test code only.
        self.validator = validator

    @contextmanager
    def transaction(self):
        db = None
        try:
            db = sqlite3.connect(self.path.as_uri()+"?mode=rw", uri=True, timeout=15, isolation_level=None)
            db.row_factory = sqlite3.Row
            db.execute("PRAGMA foreign_keys=ON")
            db.execute("PRAGMA synchronous=FULL")
            db.execute("BEGIN IMMEDIATE")
            meta = db.execute("SELECT * FROM meta WHERE id=1").fetchone()
            need(meta is not None and meta["version"] == 1 and meta["inventory"] == sha(self.manifest)
                 and meta["policy"] == sha(canonical(sorted(self.producers))), "STATE_BINDING_MISMATCH")
            db.execute("SAVEPOINT operation")
            try:
                yield db
            except Refused:
                # A rejected operation must not undo the observed clock high-water
                # mark. Roll back domain writes, retain the writer lock and clock.
                observed = db.execute("SELECT last_time FROM meta WHERE id=1").fetchone()[0]
                db.execute("ROLLBACK TO operation")
                db.execute("UPDATE meta SET last_time=max(last_time,?) WHERE id=1", (observed,))
                db.commit()
                raise
            db.commit()
        except sqlite3.Error:
            if db is not None:
                db.rollback()
            raise Refused("STATE_UNAVAILABLE") from None
        except BaseException:
            if db is not None:
                db.rollback()
            raise
        finally:
            if db is not None:
                db.close()

    def now(self, db):
        now = self.clock()
        prior = db.execute("SELECT last_time FROM meta WHERE id=1").fetchone()[0]
        need(type(now) is int and now > 0 and now >= prior, "CLOCK_UNAVAILABLE")
        db.execute("UPDATE meta SET last_time=? WHERE id=1", (now,))
        return now

    def actor(self, actor, asset=None):
        need(type(actor) is int and actor in self.producers, "UNAUTHORIZED")
        need(asset is None or asset in self.specs, "UNKNOWN_ASSET")

    def request(self, actor, asset, request, capability, action, fields):
        self.actor(actor, asset)
        need(isinstance(request, str) and re.fullmatch(r"[a-f0-9]{32}", request), "INVALID_REQUEST")
        need(type(capability) is bytes and len(capability) == 32, "INVALID_CAPABILITY")
        cap = sha(capability)
        return cap, sha(canonical([actor, asset, action, cap, fields]))

    @staticmethod
    def replay(db, request, actor, fingerprint):
        row = db.execute("SELECT * FROM requests WHERE id=?", (request,)).fetchone()
        if row is None:
            return None
        need(row["actor"] == actor and secrets.compare_digest(row["fingerprint"], fingerprint), "REQUEST_CONFLICT")
        return strict_json(row["receipt"])

    @staticmethod
    def record(db, request, actor, fingerprint, receipt):
        db.execute("INSERT INTO requests VALUES (?,?,?,?)", (request, actor, fingerprint, canonical(receipt)))

    @staticmethod
    def lease(db, asset):
        return db.execute("SELECT * FROM leases WHERE asset=?", (asset,)).fetchone()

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
        need(action in ("claim", "renew", "release") and type(ttl) is int and 60 <= ttl <= 86400,
             "INVALID_OPERATION")
        need(generation is None if action == "claim" else type(generation) is int and generation > 0,
             "INVALID_FENCE")
        cap, fingerprint = self.request(actor, asset, request, capability, action, [generation, ttl])
        with self.transaction() as db:
            now = self.now(db)
            old = self.replay(db, request, actor, fingerprint)
            if old is not None:
                return old
            row = self.lease(db, asset)
            if action == "claim":
                need(not self.active(row, now), "CLAIM_CONTENTION")
                need(row is None or row["capability"] != cap, "FRESH_CAPABILITY_REQUIRED")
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
            return receipt

    def submit(self, actor, asset, request, capability, generation, base, files):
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
            return receipt

    def status(self, actor, request):
        self.actor(actor)
        with self.transaction() as db:
            row = db.execute("SELECT actor,receipt FROM requests WHERE id=?",(request,)).fetchone()
            need(row is not None and row["actor"] == actor,"REQUEST_NOT_FOUND")
            return strict_json(row["receipt"])

    def publication_bytes(self, request):
        """Trusted projection worker only, not a producer endpoint."""
        with self.transaction() as db:
            row = db.execute("SELECT p.asset,p.revision,p.receipt,r.receipt AS original FROM publications p "
                             "JOIN requests r ON p.request=r.id WHERE p.request=?",(request,)).fetchone()
            need(row is not None,"REQUEST_NOT_FOUND")
            receipt = strict_json(row["receipt"])
            need(row["receipt"] == row["original"] and receipt["requestId"] == request
                 and receipt["asset"] == row["asset"] and receipt["revision"] == row["revision"]
                 and receipt["status"] == "authority-committed" and receipt["inventorySHA256"] == sha(self.manifest),
                 "STATE_CORRUPT")
            files = {r["name"]:r["data"] for r in db.execute("SELECT name,data FROM files WHERE request=?",(request,))}
            need({k:sha(v) for k,v in files.items()} == receipt["files"],"STATE_CORRUPT")
            return receipt, files

    def projection(self, request):
        with self.transaction() as db:
            row = db.execute("SELECT receipt FROM projections WHERE request=?", (request,)).fetchone()
            return strict_json(row["receipt"]) if row else None

    def publication_status(self, actor, request):
        receipt = self.status(actor, request)
        need(receipt.get("status") == "authority-committed", "NOT_A_PUBLICATION")
        return {"authority":receipt,"gitProjection":self.projection(request)}

    def project(self, request, write_api):
        """Trusted worker only. Not a producer RPC or enabled production CLI.

        Authority decisions survive Git outages; projection of an already accepted
        decision is not a new production operation and never needs a live lease.
        """
        receipt, files = self.publication_bytes(request)
        branch = "arctic-leap/candidate/"+receipt["asset"]+"/"+receipt["revision"]
        previous = self.projection(request)
        if previous is not None:
            need(optional_ref(write_api,branch) == previous["git"]["commit"], "PROJECTION_REF_CHANGED")
        git = _project_candidate(write_api, receipt["base"], files, self.manifest,
                                 require_current=False)
        need(git["status"] == "candidate-bytes-verified" and git["branch"] == branch
             and git["revision"] == receipt["revision"] and git["base"] == receipt["base"],
             "PROJECTION_MISMATCH")
        result = {"version":1,"requestId":request,"authorityReceiptSHA256":sha(canonical(receipt)),"git":git}
        with self.transaction() as db:
            row = db.execute("SELECT receipt FROM projections WHERE request=?",(request,)).fetchone()
            if row:
                need(row["receipt"] == canonical(result), "PROJECTION_CONFLICT")
            else:
                need(optional_ref(write_api,branch) == git["commit"], "PROJECTION_REF_CHANGED")
                db.execute("INSERT INTO projections VALUES (?,?)",(request,canonical(result)))
        return result

    def verify_publication(self, api, asset, revision, base, head, actor):
        """Read exact authoritative bytes and recorded projection; no Git writes."""
        with self.transaction() as db:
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
        branch = "arctic-leap/candidate/"+asset+"/"+revision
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
        return {"authority":receipt,"gitProjection":projected}

    def telemetry(self):
        """Read-only observation of durable successful state; no invented failure counts."""
        try:
            with closing(sqlite3.connect(self.path.as_uri()+"?mode=ro",uri=True,timeout=15)) as db:
                db.row_factory=sqlite3.Row
                db.execute("BEGIN")
                meta=db.execute("SELECT * FROM meta WHERE id=1").fetchone()
                need(meta is not None and meta["version"] == 1 and meta["inventory"] == sha(self.manifest)
                     and meta["policy"] == sha(canonical(sorted(self.producers))), "STATE_BINDING_MISMATCH")
                now=self.clock()
                need(type(now) is int and now > 0 and now >= meta["last_time"], "CLOCK_UNAVAILABLE")
                leases=list(db.execute("SELECT * FROM leases"))
                committed=db.execute("SELECT count(*) FROM publications").fetchone()[0]
                projected=db.execute("SELECT count(*) FROM projections").fetchone()[0]
                need(projected <= committed,"STATE_CORRUPT")
                return {"status":"observed-local-authority","observedAtMs":now,
                        "activeLeases":sum(self.active(row,now) for row in leases),
                        "expiredLeases":sum(not row["released"] and now >= row["expiry"] for row in leases),
                        "successes":committed,"gitProjections":projected,"pendingProjections":committed-projected,
                        "staleRejections":None,"authorizationFailures":None,"duplicateSuppression":None,
                        "claimContention":None,"recoveryOperations":None,"publicationLatency":None,"strandedStates":None}
        except sqlite3.Error:
            raise Refused("STATE_UNAVAILABLE") from None
