"""Authenticated engineering-only WSGI request boundary.

An operator must supply a trusted TLS ingress, bounded WSGI server, session
digests, read-only GitHub credential, policy and the existing engineering DB.
This module does not listen on a socket, provision state or mutate GitHub.
"""
import hashlib
import hmac
import json
import re
from threading import BoundedSemaphore
from ledger import canonical, identity, issue_id, require
from discovery import discover, read_policy, SHA
from registration import observe_registration
from ci_evidence import observe_ci, read_ci_policy
from engineering_acceptance import read_acceptance_refs, verify_dependencies
from metrics import Metrics, MeteredAPI, elapsed_ns
from discovery_flight import DiscoveryFlight
import time

ROUTE = "/v1/engineering/operate"
MAX_BODY = 4096
MAX_SESSIONS = 128
TOKEN = re.compile(r"[a-f0-9]{64}")

def token_digest(secret):
    require(isinstance(secret,str) and TOKEN.fullmatch(secret),"INVALID_SECRET")
    return hashlib.sha256(secret.encode("ascii")).hexdigest()

def unique_object(pairs):
    result = {}
    for key,value in pairs:
        require(key not in result,"DUPLICATE_FIELD")
        result[key] = value
    return result

def parse_request(body):
    require(isinstance(body,bytes) and 0 < len(body) <= MAX_BODY,"INVALID_BODY")
    value = json.loads(body.decode("utf-8"), object_pairs_hook=unique_object)
    require(isinstance(value,dict),"INVALID_REQUEST")
    action = value.get("action")
    require(isinstance(action,str) and action in ("claim","renew","release","register","verify-ci"),"INVALID_ACTION")
    fields = {"request","action"}
    if action in ("claim","renew"):
        fields.add("ttl")
    if action != "claim":
        fields.update(("issue","fence"))
    if action in ("register","verify-ci"):
        fields.update(("pr","head","base"))
    if action=="verify-ci":
        fields.add("registration_request")
    require(set(value) == fields,"INVALID_FIELDS")
    request = identity(value["request"])
    kwargs = {k:v for k,v in value.items() if k not in ("action","request")}
    if "ttl" in kwargs:
        require(type(kwargs["ttl"]) is int and 1 <= kwargs["ttl"] <= 3600,"INVALID_TTL")
    if "issue" in kwargs:
        issue_id(kwargs["issue"])
        require(type(kwargs["fence"]) is int and kwargs["fence"] > 0,"INVALID_FENCE")
    if action in ("register","verify-ci"):
        issue_id(kwargs["pr"])
        require(all(isinstance(kwargs[k],str) and SHA.fullmatch(kwargs[k])
                    for k in ("head","base")),"INVALID_REVISION")
    if action=="verify-ci":
        identity(kwargs["registration_request"])
    return request,action,kwargs

class EngineeringService:
    def __init__(self, ledger, session_digests, policy, api_factory, max_inflight=4, ci_policy=None,
                 acceptance_refs=None):
        require(isinstance(session_digests,dict) and
                0 < len(session_digests) <= MAX_SESSIONS,"INVALID_SESSIONS")
        self.sessions = {}
        for session,digest in session_digests.items():
            identity(session)
            require(isinstance(digest,str) and TOKEN.fullmatch(digest),"INVALID_DIGEST")
            require(digest not in self.sessions.values(),"DUPLICATE_DIGEST")
            self.sessions[session] = digest
        require(type(max_inflight) is int and 1 <= max_inflight <= 16,"INVALID_ADMISSION")
        self.ledger = ledger
        self.policy = read_policy(policy)
        self.ci_policy = read_ci_policy({} if ci_policy is None else ci_policy)
        require(set(self.ci_policy)<=set(self.policy),"INVALID_CI_POLICY")
        self.acceptance_refs=read_acceptance_refs({} if acceptance_refs is None else acceptance_refs)
        require(set(self.acceptance_refs)<=set(self.policy),"INVALID_ACCEPTANCE_REFS")
        self.metrics=Metrics()
        self.api_factory = lambda: MeteredAPI(api_factory(),self.metrics)
        self.slots = BoundedSemaphore(max_inflight)
        self.discovery_flight = DiscoveryFlight(self.metrics, self.ledger.clock)

    def authenticate(self, authorization):
        if not isinstance(authorization,str) or not re.fullmatch(r"Bearer [a-f0-9]{64}",authorization):
            return None
        digest = token_digest(authorization[7:])
        session = None
        for candidate,expected in self.sessions.items():
            if hmac.compare_digest(digest,expected):
                session = candidate
        return session

    def telemetry(self, limit=1000):
        """Trusted operator access only; never exposed as an agent action."""
        return dict(service=self.metrics.report(),ledger=self.ledger.telemetry(limit))

    def execute(self, session, body):
        started=time.perf_counter_ns()
        try:
            result=self._execute(session,body)
            self.metrics.increment("requestCompleted")
            if result.get("replayed") is True:
                self.metrics.increment("requestReplay")
            return result
        except BaseException:
            self.metrics.increment("requestFailed")
            raise
        finally:
            self.metrics.observe("request",elapsed_ns(started))

    def _execute(self, session, body):
        request,action,kwargs = parse_request(body)
        old = self.ledger.replay_service(session,request,action,**kwargs)
        if old is not None:
            return old
        if action == "claim":
            discovery_started=time.perf_counter_ns()
            try:
                def dependencies(api, needed, open_issues):
                    return verify_dependencies(self.ledger,api,self.policy,self.ci_policy,
                                               self.acceptance_refs,needed,open_issues)
                kwargs["snapshot"] = self.discovery_flight.get(
                    lambda: discover(self.api_factory(),self.policy,clock=self.ledger.clock,
                                     dependency_verifier=dependencies)["snapshot"])
            except Exception:
                # A concurrent same-request winner may have committed while
                # discovery was failing; only return an actual stored decision.
                old = self.ledger.replay_service(session,request,action,
                                                  ttl=kwargs["ttl"])
                if old is not None:
                    return old
                self.metrics.increment("discoveryFailed")
                raise RuntimeError("DISCOVERY_UNAVAILABLE") from None
            finally:
                self.metrics.observe("discovery",elapsed_ns(discovery_started))
        elif action == "register":
            require(kwargs["issue"] in self.policy,"ISSUE_NOT_AUTHORIZED")
            kwargs["snapshot"] = observe_registration(self.api_factory(),session,
                                                       clock=self.ledger.clock,**kwargs)
        elif action=="verify-ci":
            required=self.ci_policy.get(kwargs["issue"])
            require(required is not None,"CI_POLICY_REQUIRED")
            original=self.ledger.registration_for_ci(session,**kwargs)
            args={k:v for k,v in kwargs.items() if k!="registration_request"}
            kwargs["snapshot"]=observe_ci(self.api_factory(),session,required,original,
                                          clock=self.ledger.clock,**args)
        return self.ledger.operate(session,request,action,service_request=True,**kwargs)

    def __call__(self, environ, start_response):
        def respond(status, value):
            payload = canonical(value).encode("utf-8")
            start_response(status,[("Content-Type","application/json"),
                                   ("Content-Length",str(len(payload))),
                                   ("Cache-Control","no-store")])
            return [payload]
        # wsgi.url_scheme must be set by trusted deployment infrastructure,
        # never by arbitrary forwarded headers from an agent.
        if environ.get("wsgi.url_scheme") != "https":
            return respond("403 Forbidden",{"error":"TLS_REQUIRED"})
        if environ.get("PATH_INFO") != ROUTE or environ.get("QUERY_STRING",""):
            return respond("404 Not Found",{"error":"NOT_FOUND"})
        if environ.get("REQUEST_METHOD") != "POST":
            return respond("405 Method Not Allowed",{"error":"METHOD"})
        session = self.authenticate(environ.get("HTTP_AUTHORIZATION"))
        if session is None:
            self.metrics.increment("authRejected")
            return respond("401 Unauthorized",{"error":"UNAUTHORIZED"})
        if not self.slots.acquire(blocking=False):
            self.metrics.increment("admissionRejected")
            return respond("503 Service Unavailable",{"error":"BUSY"})
        try:
            length = environ.get("CONTENT_LENGTH","")
            if (not isinstance(length,str) or not re.fullmatch(r"[1-9][0-9]{0,3}",length)
                    or int(length)>MAX_BODY or environ.get("HTTP_TRANSFER_ENCODING")
                    or environ.get("CONTENT_TYPE")!="application/json"):
                return respond("400 Bad Request",{"error":"INVALID_BODY"})
            body = environ["wsgi.input"].read(int(length))
            if len(body)!=int(length):
                return respond("400 Bad Request",{"error":"TRUNCATED_BODY"})
            try:
                return respond("200 OK",self.execute(session,body))
            except (ValueError,TypeError,KeyError,RecursionError) as exc:
                code = str(exc)
                if code in ("STALE_FENCE","REQUEST_CONFLICT","PR_ALREADY_BOUND","PR_BINDING_MISMATCH","PR_SCOPE_VIOLATION","STALE_PR_EVIDENCE","PR_DRIFT","REGISTRATION_REQUIRED","REGISTRATION_DRIFT","CI_INVENTORY_DRIFT","STALE_CI_EVIDENCE"):
                    return respond("409 Conflict",{"error":code})
                return respond("400 Bad Request",{"error":"INVALID_REQUEST"})
            except Exception:
                return respond("503 Service Unavailable",{"error":"SERVICE_UNAVAILABLE"})
        finally:
            self.slots.release()
