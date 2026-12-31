#!/usr/bin/env python3
"""Isolated TLS producer transport for the Arctic Leap authority.

Operator controlled; no production deployment or Git write credential here.
Only exact operation schemas are accepted. Identity comes from GitHub /user.
"""
import argparse
import base64
import binascii
import http.server
import json
import os
from pathlib import Path
import re
import socket
import ssl
import stat
import subprocess
import sys
import threading
import time
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # the factory itself
from authority_remote import run_observation, REF, SHA, opener
from authority_object_api import object_call

from authority import Authority, Refused, need
from factory_paths import FACTORY_PATH
from publish_candidate import API, HERE, ROOT, MAX_FILE, MAX_TOTAL
from verify_acceptance import REPO, load_policy, numeric_id, strict_json

MAX_BODY = ((MAX_TOTAL+2)//3)*4 + 65536
MAX_RESPONSE = 1024*1024
IDENTITY_DEADLINE_SECONDS = 20
REF_DEADLINE_SECONDS = 5
TOKEN = re.compile(r"[A-Za-z0-9_]{20,512}")
ID = re.compile(r"[a-f0-9]{32}")
CAP = re.compile(r"[a-f0-9]{64}")
FIELDS = {
    "discover":set(),
    "claim":{"asset","requestId","capability","ttl"},
    "renew":{"asset","requestId","capability","ttl","fence"},
    "release":{"asset","requestId","capability","ttl","fence"},
    "check":{"asset","capability","fence"},
    "submit":{"asset","requestId","capability","fence","base","files"},
    "status":{"requestId"},
    "publication-status":{"requestId"},
}

def authenticate(authorization):
    if not isinstance(authorization,str) or not authorization.startswith("Bearer "):
        raise Refused("UNAUTHORIZED")
    token=authorization[7:]
    need(TOKEN.fullmatch(token),"UNAUTHORIZED")
    result=run_observation({"operation":"identity","token":token},IDENTITY_DEADLINE_SECONDS)
    if result=={"status":"unauthorized"}:
        raise Refused("UNAUTHORIZED")
    need(set(result)=={"status","actorId"} and result["status"]=="ok"
         and numeric_id(result["actorId"]),"AUTHENTICATION_UNAVAILABLE")
    return result["actorId"]

class ReadOnlyAPI(API):
    def call(self, method, path, body=None):
        need(method=="GET" and body is None,"UNAUTHORIZED")
        if path.startswith("git/ref/heads/"):
            ref="refs/"+path.removeprefix("git/ref/")
            need(REF.fullmatch(ref),"REMOTE_REF_UNAVAILABLE")
            result=run_observation({"operation":"ref","token":self.credential,
                                    "repo":self.repo,"ref":ref},REF_DEADLINE_SECONDS)
            if result=={"status":"not-found"} and ref!="refs/heads/main":
                # Preserve the shared optional_ref's exact missing-ref contract.
                raise ValueError("GitHub ref GET: HTTP 404")
            need(set(result)=={"status","sha"} and result["status"]=="ok"
                 and isinstance(result["sha"],str) and SHA.fullmatch(result["sha"]),
                 "REMOTE_REF_UNAVAILABLE")
            return {"ref":ref,"object":{"type":"commit","sha":result["sha"]}}
        return object_call(self.repo,self.credential,method,path,body)

def capability(body):
    value=body.get("capability")
    need(isinstance(value,str) and CAP.fullmatch(value),"INVALID_CAPABILITY")
    return bytes.fromhex(value)

def files_from_wire(value):
    need(type(value) is dict and 0<len(value)<=11,"INVALID_FILES")
    out={}
    total=0
    for name,encoded in value.items():
        need(isinstance(name,str) and re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]*",name)
             and len(name)<=255 and isinstance(encoded,str)
             and 0<len(encoded)<=((MAX_FILE+2)//3)*4,"INVALID_FILES")
        try:
            data=base64.b64decode(encoded,validate=True)
        except (ValueError,binascii.Error):
            raise Refused("INVALID_FILES") from None
        total+=len(data)
        need(0<len(data)<=MAX_FILE and total<=MAX_TOTAL,"INVALID_FILES")
        out[name]=data
    return out

class ProducerInterface:
    def __init__(self, authority, identity=authenticate):
        self.authority=authority
        self.identity=identity

    def actor(self, authorization):
        try:
            actor=self.identity(authorization)
        except Refused as exc:
            self.authority.observe_rejection(exc.code)
            raise
        self.authority.actor(actor)
        return actor

    def dispatch(self, actor, operation, body):
        self.authority.actor(actor)
        need(operation in FIELDS,"UNKNOWN_OPERATION")
        need(type(body) is dict and set(body)==FIELDS[operation],"INVALID_REQUEST")
        if "requestId" in body:
            need(isinstance(body["requestId"],str) and ID.fullmatch(body["requestId"]),"INVALID_REQUEST")
        if "asset" in body:
            need(isinstance(body["asset"],str),"UNKNOWN_ASSET")
        if operation=="discover":
            return {"assets":self.authority.discover(actor),"eligibility":"lease-observation-only"}
        if operation=="status":
            return self.authority.status(actor,body["requestId"])
        if operation=="publication-status":
            return self.authority.publication_status(actor,body["requestId"])
        secret=capability(body)
        if operation in ("claim","renew","release"):
            return self.authority.change(actor,body["asset"],body["requestId"],secret,
                                         operation,body.get("fence"),body["ttl"])
        if operation=="check":
            return self.authority.check(actor,body["asset"],body["fence"],secret)
        if operation=="submit":
            return self.authority.submit(actor,body["asset"],body["requestId"],secret,
                                         body["fence"],body["base"],files_from_wire(body["files"]))
        raise Refused("UNKNOWN_OPERATION")

def http_status(code):
    if code=="INGRESS_DEADLINE_EXCEEDED":
        return 408
    if code=="UNAUTHORIZED":
        return 401
    if code=="REQUEST_NOT_FOUND":
        return 404
    if code in {"AUTHENTICATION_UNAVAILABLE","REMOTE_REF_UNAVAILABLE","REMOTE_OBJECT_UNAVAILABLE","WRITER_BUSY","STATE_UNAVAILABLE","STATE_BINDING_MISMATCH","STATE_CORRUPT","CLOCK_UNAVAILABLE","OPERATION_FAILED_RECONCILE"}:
        return 503
    if code in {"CLAIM_CONTENTION","STALE_FENCE","LEASE_INACTIVE","REQUEST_CONFLICT","REVISION_ALREADY_PUBLISHED","STALE_BASE","STALE_INVENTORY"}:
        return 409
    return 400

class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version="HTTP/1.0"
    server_version="ArcticLeapAuthority"
    sys_version=""
    def setup(self):
        self.request.settimeout(30)
        super().setup()
        # Inactivity timeouts do not bound slow header/body trickles.
        # The watchdog is stopped and joined before mutation dispatch.
        self.ingress_deadline=time.monotonic()+self.server.ingress_timeout
        self.ingress_timer=threading.Timer(self.server.ingress_timeout,
                                           self.expire_ingress)
        self.ingress_timer.daemon=True
        self.ingress_timer.start()
    def expire_ingress(self):
        try:
            self.request.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass
    def stop_ingress_timer(self):
        self.ingress_timer.cancel()
        self.ingress_timer.join()
    def finish(self):
        try:
            self.stop_ingress_timer()
        finally:
            super().finish()
    def log_message(self,*args):
        # Paths, headers, body, exception messages and credentials never logged.
        pass
    def reply(self,status,body):
        self.close_connection=True
        raw=json.dumps(body,separators=(",",":"),ensure_ascii=True).encode("ascii")
        if len(raw)>MAX_RESPONSE:
            status=503
            raw=b'{"ok":false,"code":"OPERATION_FAILED_RECONCILE"}'
        try:
            self.send_response(status)
            self.send_header("Content-Type","application/json")
            self.send_header("Cache-Control","no-store")
            self.send_header("Connection","close")
            self.send_header("Content-Length",str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)
        except OSError:
            pass # A lost response must be recovered with the same request ID.
    def do_POST(self):
        try:
            operation=self.path.removeprefix("/v1/")
            need(self.path=="/v1/"+operation and operation in FIELDS,"UNKNOWN_OPERATION")
            need(not self.headers.get_all("Transfer-Encoding"),"INVALID_REQUEST")
            length=self.headers.get_all("Content-Length") or []
            need(len(length)==1 and re.fullmatch(r"[0-9]{1,10}",length[0]),"INVALID_REQUEST")
            size=int(length[0])
            limit=MAX_BODY if operation=="submit" else 65536
            need(0<size<=limit,"INVALID_REQUEST")
            need(self.headers.get_all("Content-Type")==["application/json"],"INVALID_REQUEST")
            authorization=self.headers.get_all("Authorization") or []
            need(len(authorization)==1,"UNAUTHORIZED")
            actor=self.server.interface.actor(authorization[0])
            raw=self.rfile.read(size)
            need(len(raw)==size,"INVALID_REQUEST")
            self.stop_ingress_timer()
            need(time.monotonic()<self.ingress_deadline,"INGRESS_DEADLINE_EXCEEDED")
            try:
                body=strict_json(raw)
            except (ValueError,TypeError,RecursionError):
                raise Refused("INVALID_REQUEST") from None
            result=self.server.interface.dispatch(actor,operation,body)
            self.reply(200,{"ok":True,"result":result})
        except Refused as exc:
            self.reply(http_status(exc.code),{"ok":False,"code":exc.code})
        except Exception:
            # Never echo arbitrary GitHub/validation/database exceptions.
            self.reply(503,{"ok":False,"code":"OPERATION_FAILED_RECONCILE"})
    def do_GET(self):
        self.reply(405,{"ok":False,"code":"UNKNOWN_OPERATION"})

class Server(http.server.ThreadingHTTPServer):
    daemon_threads=True
    request_queue_size=8
    allow_reuse_address=False
    def __init__(self,address,interface,*,tls_context=None,handshake_timeout=10,ingress_timeout=120):
        self.interface=interface
        self.tls_context=tls_context
        self.handshake_timeout=handshake_timeout
        need(type(ingress_timeout) in (int,float) and 0<ingress_timeout<=120,
             "INVALID_INGRESS_TIMEOUT")
        self.ingress_timeout=ingress_timeout
        self.slots=threading.BoundedSemaphore(2)
        super().__init__(address,Handler)
    def process_request(self,request,address):
        if not self.slots.acquire(blocking=False):
            self.shutdown_request(request)
            return
        try:
            super().process_request(request,address)
        except BaseException:
            self.slots.release()
            raise
    def process_request_thread(self,request,address):
        try:
            # The listening socket must remain plain: SSLSocket.accept() would
            # otherwise handshake on the single accept loop before admission.
            if self.tls_context is not None:
                try:
                    request.settimeout(self.handshake_timeout)
                    request=self.tls_context.wrap_socket(request,server_side=True,
                                                         do_handshake_on_connect=False)
                    request.do_handshake()
                except OSError:
                    self.shutdown_request(request)
                    return
                except BaseException:
                    self.shutdown_request(request)
                    raise
            super().process_request_thread(request,address)
        finally:
            self.slots.release()
    def handle_error(self,request,address):
        pass # No untrusted exception details in logs.

def private_external(path, *, secret=False):
    path=Path(path)
    need(path.is_absolute() and not path.is_symlink(),"INVALID_OPERATOR_PATH")
    resolved=path.resolve(strict=True)
    need(not resolved.is_relative_to(ROOT.resolve()),"INVALID_OPERATOR_PATH")
    mode=resolved.stat().st_mode
    need(stat.S_ISREG(mode) and (not secret or mode & 0o077==0),"INVALID_OPERATOR_PATH")
    return resolved

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db",type=Path,required=True)
    parser.add_argument("--policy",type=Path,required=True)
    parser.add_argument("--cert",type=Path,required=True)
    parser.add_argument("--key",type=Path,required=True)
    parser.add_argument("--expected-head",required=True)
    parser.add_argument("--port",type=int,default=9443)
    parser.add_argument("--writer-wait-ms",type=int,default=2000,
                        help="SQLite writer admission wait (1..15000 ms; commit budget unchanged)")
    parser.add_argument("--isolated-test-service",action="store_true",required=True)
    args=parser.parse_args()
    need(re.fullmatch(r"[a-f0-9]{40}",args.expected_head) and
         subprocess.check_output(["git","rev-parse","HEAD"],cwd=ROOT,text=True).strip()==args.expected_head,
         "UNTRUSTED_CHECKOUT")
    need(not subprocess.check_output(["git","status","--porcelain","--untracked-files=all","--",
         FACTORY_PATH,"tools"],cwd=ROOT,text=True).strip(),"UNTRUSTED_CHECKOUT")
    db=private_external(args.db,secret=True)
    policy_path=private_external(args.policy,secret=True)
    need(0<policy_path.stat().st_size<=65536,"INVALID_POLICY")
    policy=load_policy(policy_path.read_bytes())
    cert=private_external(args.cert)
    key=private_external(args.key,secret=True)
    credential=os.environ.get("ARCTIC_LEAP_READ_TOKEN")
    need(credential and TOKEN.fullmatch(credential),"READ_CREDENTIAL_UNAVAILABLE")
    authority=Authority(db,(HERE/"manifest.json").read_bytes(),policy["producerIds"],ReadOnlyAPI(REPO,credential),
                        writer_wait_ms=args.writer_wait_ms)
    authority.audit_state() # Fail startup on inconsistent history or receipts.
    authority.telemetry() # Fail startup if authoritative storage or clock is unavailable.
    context=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.minimum_version=ssl.TLSVersion.TLSv1_2
    context.load_cert_chain(cert,key)
    with Server(("127.0.0.1",args.port),ProducerInterface(authority),tls_context=context) as server:
        server.serve_forever()

if __name__=="__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
    except Exception:
        raise SystemExit("Service refused; inspect trusted configuration without exposing credentials.") from None
