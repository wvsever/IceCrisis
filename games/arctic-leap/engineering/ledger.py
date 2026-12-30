"""Isolated engineering allocation core. No production or GitHub mutation.
Only a trusted adapter may supply identities, eligibility snapshots and clock.
The database must be explicitly provisioned by an operator on a local disk.
"""
import json
import hashlib
import re
import sqlite3
import time
from pathlib import Path
from contextlib import contextmanager, closing
from bisect import bisect_left
from metrics import Metrics, elapsed_ns, ledger_report

SCHEMA = """
CREATE TABLE clock (id INTEGER PRIMARY KEY CHECK(id=1), now INTEGER NOT NULL);
INSERT INTO clock VALUES(1,0);
CREATE TABLE assignments (
 issue INTEGER PRIMARY KEY, fence INTEGER NOT NULL, session TEXT NOT NULL,
 expiry INTEGER NOT NULL, scope TEXT NOT NULL, active INTEGER NOT NULL);
CREATE TABLE events (
 seq INTEGER PRIMARY KEY, session TEXT NOT NULL, request TEXT NOT NULL,
 input TEXT NOT NULL, result TEXT NOT NULL, at INTEGER NOT NULL,
 UNIQUE(session,request));
CREATE TABLE registrations (
 issue INTEGER NOT NULL, fence INTEGER NOT NULL, pr INTEGER NOT NULL,
 head TEXT NOT NULL, base TEXT NOT NULL, PRIMARY KEY(issue,fence,pr,head));
"""
def require(ok, message):
    if not ok:
        raise ValueError(message)

def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False)

def identity(value):
    require(isinstance(value,str) and re.fullmatch(r"[a-zA-Z0-9._:-]{1,128}",value),
            "INVALID_IDENTITY")
    return value

def issue_id(value):
    require(type(value) is int and 0 < value <= 2147483647,"INVALID_ISSUE")
    return value

# Production bytes: never an engineering scope, nor a changed path of one.
# The shipped models need the owner's approval for each replacement.
PRODUCTION_ROOTS=("games/arctic-leap/assets","games/arctic-leap/candidates",
                  "games/arctic-leap/game/public/models")

def paths(values):
    require(isinstance(values,list) and 0 < len(values) <= 64,"INVALID_SCOPE")
    for value in values:
        require(isinstance(value,str) and len(value)<=256 and
                re.fullmatch(r"[A-Za-z0-9._/-]+",value) and
                all(x not in ("",".","..") for x in value.split("/")) and
                (value.startswith("games/arctic-leap/") or
                 value.startswith(".github/workflows/arctic-leap-")),
                "INVALID_SCOPE")
        require(not any(value == root or value.startswith(root + "/")
                        for root in PRODUCTION_ROOTS),
                "PRODUCTION_SCOPE")
    return sorted(set(values))

def overlaps(left,right):
    return any(a==b or a.startswith(b+"/") or b.startswith(a+"/")
               for a in left for b in right)

class ScopeIndex:
    """Exact ancestor/descendant conflict index, including non-ASCII PR paths."""
    def __init__(self, values):
        self.members=set(values)
        self.ordered=sorted(self.members)

    def conflicts(self, scope):
        for path in scope:
            parts=path.split("/")
            if any("/".join(parts[:i]) in self.members for i in range(1,len(parts)+1)):
                return True
            prefix=path+"/"
            i=bisect_left(self.ordered,prefix)
            if i<len(self.ordered) and self.ordered[i].startswith(prefix):
                return True
        return False

# Priority is bounded to 0..100. Each prior committed claim costs one
# quarter of that range, so repeatedly allocated work cannot monopolize a
# finite, continuously eligible cohort. The fence is never reset.
CLAIM_PRIORITY_COST=25

def allocation_rank(priority, issue, previous):
    generation=0 if previous is None else previous["fence"]
    require(type(generation) is int and generation>=0,"INVALID_ASSIGNMENT_GENERATION")
    return (generation*CLAIM_PRIORITY_COST-priority,generation,issue)

def open_pr_paths(snapshot):
    """Trusted adapter must enumerate every open PR and both sides of renames.
    Completeness is asserted by the adapter, never inferred from an empty list.
    GitHub filenames need not conform to the narrower engineering scope syntax.
    """
    require(snapshot.get("openPRPathsComplete") is True,
            "INCOMPLETE_OPEN_PR_PATHS")
    values = snapshot.get("openPRPaths")
    require(isinstance(values, list) and len(values) <= 5000,
            "INVALID_OPEN_PR_PATHS")
    for value in values:
        require(isinstance(value, str) and 0 < len(value) <= 4096
                and all(part not in ("", ".", "..") for part in value.split("/"))
                and "\x00" not in value, "INVALID_OPEN_PR_PATHS")
    return sorted(set(values))

def engineering_branch(session, issue, fence):
    # A namespace binding, not proof of GitHub authorship.
    owner = hashlib.sha256(identity(session).encode("ascii")).hexdigest()
    return f"arctic-leap/engineering/{issue_id(issue)}/{fence}/{owner}"

def service_input(action, issue=None, fence=None, ttl=None, pr=None, head=None, base=None,
                  registration_request=None):
    value = dict(action=action, issue=issue, fence=fence, ttl=ttl,
                 snapshot=None, pr=pr, head=head, base=base, serviceRequest=True)
    if action=="verify-ci":
        value["registrationRequest"]=identity(registration_request)
    return value

def registered_event(db, session, registration_request, issue, fence, pr, head, base):
    event=db.execute("SELECT input,result FROM events WHERE session=? AND request=?",
                     (session,identity(registration_request))).fetchone()
    require(event is not None,"REGISTRATION_REQUIRED")
    original,result=json.loads(event[0]),json.loads(event[1])
    require(original.get("serviceRequest") is True and original.get("action")=="register"
            and result.get("status")=="registration-observed"
            and result.get("scopeVerified") is True
            and all(result.get(k)==v for k,v in
                    dict(issue=issue,fence=fence,pr=pr,head=head,base=base).items()),
            "REGISTRATION_REQUIRED")
    return original["snapshot"]

def validate_ci(snapshot, now, registration, session, issue, fence, pr, head, base, scope):
    require(isinstance(snapshot,dict) and snapshot.get("kind")=="engineering-ci-observation-v1",
            "INVALID_CI_EVIDENCE")
    current=snapshot.get("registration")
    changed=validate_registration(current,now,session,issue,fence,pr,head,base,scope)
    require(changed==open_pr_paths(registration),"REGISTRATION_DRIFT")
    require(type(snapshot.get("observedAt")) is int and
            0<=now-snapshot["observedAt"]<=60,"STALE_CI_EVIDENCE")
    required=snapshot.get("required")
    runs=snapshot.get("runs")
    require(isinstance(required,list) and 0<len(required)<=32 and
            isinstance(runs,list) and len(runs)==len(required),"INVALID_CI_EVIDENCE")
    for rule,run in zip(required,runs):
        require(isinstance(rule,dict) and isinstance(run,dict) and
                run.get("workflowId")==rule.get("workflowId") and
                run.get("path")==rule.get("path"),"INVALID_CI_EVIDENCE")
    passed=all(run.get("status")=="completed" and run.get("conclusion")=="success"
               and run.get("binding") in ("explicit-pr-base","head-branch-only")
               for run in runs)
    return passed

def validate_registration(snapshot, now, session, issue, fence, pr, head, base, scope):
    require(isinstance(snapshot,dict) and snapshot.get("kind")=="engineering-pr-observation-v1"
            and type(snapshot.get("observedAt")) is int
            and 0<=now-snapshot["observedAt"]<=60,"STALE_PR_EVIDENCE")
    expected = dict(issue=issue,fence=fence,pr=pr,head=head,base=base,
                    branch=engineering_branch(session,issue,fence))
    require(all(snapshot.get(k)==v for k,v in expected.items()),"PR_BINDING_MISMATCH")
    changed = open_pr_paths(snapshot)
    require(bool(changed),"EMPTY_PR_SCOPE")
    # Direction matters: a changed ancestor must not authorize its descendants.
    require(all(any(p==s or p.startswith(s+"/") for s in scope)
                for p in changed),"PR_SCOPE_VIOLATION")
    for p in changed:
        paths([p])  # independently refuse candidate/final asset and external paths
    return changed

def same_request(stored, incoming):
    old, new = json.loads(stored), json.loads(incoming)
    if old.get("serviceRequest") is True and new.get("serviceRequest") is True:
        # Discovery is server-generated evidence, not client request identity.
        old["snapshot"] = new["snapshot"] = None
    return old == new

class Ledger:
    def __init__(self, path, clock=time.time):
        self.path=Path(path).resolve()
        require(self.path.is_file(),"STATE_UNAVAILABLE")
        self.clock=clock
        self.metrics=Metrics()

    @staticmethod
    def provision(path):
        # Never silently open or replace an existing database.
        path=Path(path).resolve()
        with path.open("xb"):
            pass
        with closing(sqlite3.connect(path)) as db:
            db.executescript(SCHEMA)
            db.commit()

    @contextmanager
    def transaction(self):
        started=time.perf_counter_ns()
        db=sqlite3.connect(self.path.as_uri()+"?mode=rw",uri=True,timeout=5,
                           isolation_level=None)
        db.row_factory=sqlite3.Row
        try:
            db.execute("PRAGMA synchronous=FULL")
            begin=time.perf_counter_ns()
            try:
                db.execute("BEGIN IMMEDIATE")
            finally:
                self.metrics.observe("dbBegin",elapsed_ns(begin))
            now=int(self.clock())
            prior=db.execute("SELECT now FROM clock WHERE id=1").fetchone()[0]
            require(now>=prior,"CLOCK_ROLLBACK")
            db.execute("UPDATE clock SET now=? WHERE id=1",(now,))
            yield db,now
            db.commit()
            self.metrics.increment("dbCommitted")
        except BaseException as exc:
            db.rollback()
            self.metrics.increment("dbRolledBack")
            if isinstance(exc,sqlite3.Error) and (getattr(exc,"sqlite_errorcode",0)&255) in (
                    sqlite3.SQLITE_BUSY,sqlite3.SQLITE_LOCKED):
                self.metrics.increment("dbContention")
            raise
        finally:
            db.close()
            self.metrics.observe("dbTransaction",elapsed_ns(started))

    def replay_service(self, session, request, action, *, issue=None, fence=None, ttl=None, pr=None, head=None, base=None, registration_request=None):
        """Read historical service decision without remote discovery or lease mutation."""
        identity(session); identity(request)
        payload = canonical(service_input(action, issue, fence, ttl, pr, head, base, registration_request))
        with closing(sqlite3.connect(self.path.as_uri()+"?mode=ro",uri=True,timeout=5)) as db:
            old = db.execute("SELECT input,result FROM events WHERE session=? AND request=?",
                             (session,request)).fetchone()
        if old is None:
            return None
        require(same_request(old[0],payload),"REQUEST_CONFLICT")
        return dict(json.loads(old[1]),replayed=True)

    def registration_for_ci(self, session, registration_request, *, issue, fence, pr, head, base):
        # Read preflight only. The transaction repeats this check before writing.
        with closing(sqlite3.connect(self.path.as_uri()+"?mode=ro",uri=True,timeout=5)) as db:
            return registered_event(db,session,registration_request,issue,fence,pr,head,base)

    def operate(self, session, request, action, *, issue=None, fence=None,
                ttl=None, snapshot=None, pr=None, head=None, base=None,
                service_request=False, registration_request=None):
        """Trusted service-only entry point; snapshot MUST be verified server-side.
        Retries recover historical decisions, not current authority.
        """
        identity(session); identity(request)
        require(action in ("claim","renew","release","register","verify-ci"),"INVALID_ACTION")
        require(action!="verify-ci" or service_request,"INVALID_SERVICE_ACTION")
        if action in ("claim","renew"):
            require(type(ttl) is int and 1<=ttl<=3600,"INVALID_TTL")
        value=dict(action=action,issue=issue,fence=fence,ttl=ttl,
                   snapshot=snapshot,pr=pr,head=head,base=base)
        if service_request:
            require(action in ("claim","renew","release","register","verify-ci"),"INVALID_SERVICE_ACTION")
            require(action in ("register","verify-ci") or (pr is None and head is None and base is None),
                    "INVALID_SERVICE_ACTION")
            value["serviceRequest"]=True
        if action=="verify-ci":
            value["registrationRequest"]=identity(registration_request)
        payload=canonical(value)
        require(len(payload)<=500000,"INPUT_LIMIT")
        with self.transaction() as (db,now):
            old=db.execute("SELECT input,result FROM events WHERE session=? AND request=?",
                           (session,request)).fetchone()
            if old:
                require(same_request(old["input"],payload),"REQUEST_CONFLICT")
                return dict(json.loads(old["result"]),replayed=True)
            result={"status":"ineligible"}
            if action=="claim":
                require(isinstance(snapshot,dict) and snapshot.get("complete") is True
                        and type(snapshot.get("observedAt")) is int
                        and 0<=now-snapshot["observedAt"]<=60,"STALE_OR_INCOMPLETE_SNAPSHOT")
                changed_paths = open_pr_paths(snapshot)
                rows=snapshot.get("issues")
                require(isinstance(rows,list) and len(rows)<=500,"INVALID_SNAPSHOT")
                active=db.execute("SELECT * FROM assignments WHERE active=1 AND expiry>?",
                                  (now,)).fetchall()
                # A historically registered open PR blocks its issue regardless of
                # current title, branch naming or changed-path scope. Real discovery
                # supplies a complete inventory; old trusted fixtures may omit it.
                pr_numbers=snapshot.get("openPRNumbers",[])
                require(isinstance(pr_numbers,list) and len(pr_numbers)<=100,
                        "INVALID_OPEN_PR_NUMBERS")
                for pr_number in pr_numbers:
                    issue_id(pr_number)
                require(len(set(pr_numbers))==len(pr_numbers),"INVALID_OPEN_PR_NUMBERS")
                registered_issues=set()
                if pr_numbers:
                    placeholders=",".join("?" for _ in pr_numbers)
                    registered_issues={r[0] for r in db.execute(
                        "SELECT DISTINCT issue FROM registrations WHERE pr IN ("+
                        placeholders+")",pr_numbers)}
                pr_index=ScopeIndex(changed_paths)
                active_issues={a["issue"] for a in active}
                active_index=ScopeIndex(p for a in active for p in json.loads(a["scope"]))
                candidates=[]; seen=set()
                blocked={"ineligible":0,"openPR":0,"dependencies":0,"prScope":0,"activeScope":0}
                for row in rows:
                    n=issue_id(row["issue"])
                    require(n not in seen,"DUPLICATE_ISSUE"); seen.add(n)
                    if n==70 or row.get("eligible") is not True:
                        blocked["ineligible"]+=1
                        continue
                    if row.get("openPR") is not False or n in registered_issues:
                        blocked["openPR"]+=1
                        continue
                    if row.get("dependenciesSatisfied") is not True:
                        blocked["dependencies"]+=1
                        continue
                    scope=paths(row["scope"])
                    priority=row.get("priority",0)
                    require(type(priority) is int and 0<=priority<=100,"INVALID_PRIORITY")
                    if pr_index.conflicts(scope):
                        blocked["prScope"]+=1
                        continue
                    if n in active_issues or active_index.conflicts(scope):
                        blocked["activeScope"]+=1
                        continue
                    candidates.append((priority,n,scope))
                ranked=[]
                previous_by_issue={}
                if candidates and not any(a["session"]==session for a in active):
                    # Only inspect history for the <=500 currently eligible candidates.
                    ids=[n for _,n,_ in candidates]
                    placeholders=",".join("?" for _ in ids)
                    previous_by_issue={a["issue"]:a for a in db.execute(
                        "SELECT issue,fence,expiry,active FROM assignments WHERE issue IN ("+
                        placeholders+")",ids)}
                    ranked=[(allocation_rank(priority,n,previous_by_issue.get(n)),priority,n,scope)
                            for priority,n,scope in candidates]
                if any(a["session"]==session for a in active):
                    result={"status":"session-busy"}
                elif ranked:
                    rank,priority,n,scope=min(ranked)
                    previous=previous_by_issue.get(n)
                    generation=1 if previous is None else previous["fence"]+1
                    recovered=bool(previous and previous["active"] and previous["expiry"]<=now)
                    db.execute("INSERT OR REPLACE INTO assignments VALUES(?,?,?,?,?,1)",
                               (n,generation,session,now+ttl,canonical(scope)))
                    result={"status":"claimed","issue":n,"fence":generation,
                            "expiresAt":now+ttl,"recoveredExpired":recovered}
                    if service_request:
                        static_winner=min(candidates,key=lambda x:(-x[0],x[1]))[1]
                        result.update(branch=engineering_branch(session,n,generation),scope=scope,
                                      scheduling=dict(policy="claim-generation-weighted-v1",
                                          basePriority=priority,priorClaims=generation-1,
                                          effectivePriority=-rank[0],
                                          differedFromStaticPriority=n!=static_winner))
                else:
                    result={"status":"no-eligible-work"}
                if service_request:
                    result["allocationDiagnostics"]=dict(examined=len(rows),eligible=len(candidates),
                                                         blocked=blocked)
            else:
                issue_id(issue)
                require(type(fence) is int and fence>0,"INVALID_FENCE")
                row=db.execute("SELECT * FROM assignments WHERE issue=?",(issue,)).fetchone()
                require(row is not None and row["active"] and row["expiry"]>now
                        and row["session"]==session and row["fence"]==fence,"STALE_FENCE")
                if action=="renew":
                    expiry=max(row["expiry"],now+ttl)
                    db.execute("UPDATE assignments SET expiry=? WHERE issue=?",(expiry,issue))
                    result={"status":"renewed","issue":issue,"fence":fence,"expiresAt":expiry}
                elif action=="release":
                    db.execute("UPDATE assignments SET active=0 WHERE issue=?",(issue,))
                    result={"status":"released","issue":issue,"fence":fence}
                elif action=="verify-ci":
                    issue_id(pr)
                    registration=registered_event(db,session,registration_request,issue,fence,pr,head,base)
                    passed=validate_ci(snapshot,now,registration,session,issue,fence,pr,head,base,
                                       json.loads(row["scope"]))
                    result=dict(status="ci-observed",issue=issue,fence=fence,pr=pr,head=head,base=base,
                                ciVerified=passed,closureVerified=False,
                                requiredCount=len(snapshot["required"]),
                                successfulCount=sum(run.get("status")=="completed" and
                                    run.get("conclusion")=="success" and
                                    run.get("binding") in ("explicit-pr-base","head-branch-only")
                                    for run in snapshot["runs"]),
                                allExplicitPRBase=all(run.get("binding")=="explicit-pr-base"
                                                      for run in snapshot["runs"]),
                                evidenceDigest=hashlib.sha256(canonical(snapshot).encode()).hexdigest())
                else:
                    issue_id(pr)
                    require(all(isinstance(x,str) and re.fullmatch(r"[a-f0-9]{40}",x)
                                for x in (head,base)),"INVALID_REVISION")
                    if service_request:
                        changed = validate_registration(snapshot,now,session,issue,fence,pr,head,base,
                                                        json.loads(row["scope"]))
                        # A PR cannot be silently rebound to another issue or lease generation.
                        bound = db.execute("SELECT 1 FROM registrations WHERE pr=? AND "
                                           "(issue<>? OR fence<>?) LIMIT 1",(pr,issue,fence)).fetchone()
                        require(bound is None,"PR_ALREADY_BOUND")
                    # Legacy callers retain intents, never verified service evidence.
                    db.execute("INSERT OR IGNORE INTO registrations VALUES(?,?,?,?,?)",
                               (issue,fence,pr,head,base))
                    stored=db.execute("SELECT base FROM registrations WHERE issue=? AND fence=? AND pr=? AND head=?",
                                      (issue,fence,pr,head)).fetchone()
                    require(stored["base"]==base,"REGISTRATION_CONFLICT")
                    result={"status":"registration-intent","issue":issue,"fence":fence,
                            "pr":pr,"head":head,"base":base,"verified":False}
                    if service_request:
                        result.update(status="registration-observed",scopeVerified=True,
                                      branch=snapshot["branch"],changedPathCount=len(changed),
                                      ciVerified=False,closureVerified=False)
            db.execute("INSERT INTO events(session,request,input,result,at) VALUES(?,?,?,?,?)",
                       (session,request,payload,canonical(result),now))
            return result

    def telemetry(self, limit=1000):
        """Operator-only bounded recent-event report and process-local metrics."""
        require(type(limit) is int and 1<=limit<=1000,"INVALID_TELEMETRY_LIMIT")
        with closing(sqlite3.connect(self.path.as_uri()+"?mode=ro",uri=True,timeout=5)) as db:
            rows=db.execute("SELECT seq,at,result FROM events ORDER BY seq DESC LIMIT ?",
                            (limit+1,)).fetchall()
        return dict(ledger_report(rows,limit),process=self.metrics.report())
