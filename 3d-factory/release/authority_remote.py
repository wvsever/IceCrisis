#!/usr/bin/env python3
"""Bounded read-only GitHub observations for the isolated authority.

Run only trusted checked-out code. The child has no mutation operation;
credentials enter on stdin and are never returned or written to argv.
"""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from urllib.error import HTTPError
from urllib.request import Request, build_opener, HTTPRedirectHandler, ProxyHandler

TOKEN = re.compile(r"[A-Za-z0-9_]{20,512}")
REPOSITORY = re.compile(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+")
REF = re.compile(r"refs/heads/(?:main|arctic-leap/candidate/[a-z0-9]+(?:-[a-z0-9]+)*/[a-f0-9]{64})")
SHA = re.compile(r"[a-f0-9]{40}")
MAX_REPLY = 65536
MAX_CONTROL = 2048
WORKER = Path(__file__).resolve()

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def opener():
    return build_opener(ProxyHandler({}), NoRedirect())

def strict_json(data):
    def pairs(items):
        result = {}
        for key, value in items:
            if key in result:
                raise ValueError("Duplicate JSON key")
            result[key] = value
        return result
    def invalid_constant(value):
        raise ValueError("Non-finite JSON")
    return json.loads(data, object_pairs_hook=pairs, parse_constant=invalid_constant)

def observe(payload):
    """Single fixed HTTPS GET. No arbitrary host, path, method or redirect."""
    unavailable = {"status":"unavailable"}
    try:
        if type(payload) is not dict:
            return unavailable
        operation = payload.get("operation")
        token = payload.get("token")
        if not isinstance(token,str) or not TOKEN.fullmatch(token):
            return unavailable
        if operation=="identity" and set(payload)=={"operation","token"}:
            url="https://api.github.com/user"
        elif operation=="ref" and set(payload)=={"operation","token","repo","ref"}:
            repo,ref=payload["repo"],payload["ref"]
            if (not isinstance(repo,str) or len(repo)>200 or not REPOSITORY.fullmatch(repo)
                    or any(part in (".","..") for part in repo.split("/"))):
                return unavailable
            if not isinstance(ref,str) or not REF.fullmatch(ref):
                return unavailable
            url="https://api.github.com/repos/"+repo+"/git/ref/"+ref.removeprefix("refs/")
        else:
            return unavailable
        request=Request(url,headers={"Authorization":"Bearer "+token,
            "Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28",
            "Cache-Control":"no-cache"},method="GET")
        try:
            with opener().open(request,timeout=20) as response:
                raw=response.read(MAX_REPLY+1)
        except HTTPError as exc:
            if operation=="identity" and exc.code==401:
                return {"status":"unauthorized"}
            if operation=="ref" and exc.code==404:
                return {"status":"not-found"}
            return unavailable
        if len(raw)>MAX_REPLY:
            return unavailable
        value=strict_json(raw)
        if not isinstance(value,dict):
            return unavailable
        if operation=="identity":
            actor=value.get("id")
            if value.get("type")!="User" or type(actor) is not int or actor<=0:
                return {"status":"unauthorized"}
            return {"status":"ok","actorId":actor}
        obj=value.get("object")
        if (value.get("ref")!=ref or not isinstance(obj,dict)
                or obj.get("type")!="commit" or not isinstance(obj.get("sha"),str)
                or not SHA.fullmatch(obj["sha"])):
            return unavailable
        return {"status":"ok","sha":obj["sha"]}
    except Exception:
        return unavailable

def run_observation(payload, timeout):
    """Read-only identity/ref worker; never accepts a mutation operation."""
    return run_worker(payload,timeout,WORKER)

def run_worker(payload,timeout,worker,*,max_input=MAX_CONTROL,max_output=MAX_CONTROL,max_timeout=20):
    """Bound communication with a trusted disposable child, kill/reap on timeout.

    The subprocess deadline covers DNS, connection, TLS and response reading
    after spawn; process creation and OS scheduling are not hard real-time.
    """
    unavailable={"status":"unavailable"}
    try:
        raw=json.dumps(payload,separators=(",",":")).encode("ascii")
        if len(raw)>max_input or not 0<timeout<=max_timeout:
            return unavailable
        # Do not inherit credentials, proxy variables, Python injection or
        # TLS environment overrides. Default OS/Python trust stays mandatory.
        env={k:os.environ[k] for k in ("PATH","SYSTEMROOT","LANG","LC_ALL") if k in os.environ}
        completed=subprocess.run([sys.executable,"-I",str(worker)],input=raw,
            stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=timeout,env=env)
        if completed.returncode or len(completed.stdout)>max_output:
            return unavailable
        value=strict_json(completed.stdout)
        return value if type(value) is dict else unavailable
    except Exception:
        return unavailable

def main():
    try:
        raw=sys.stdin.buffer.read(MAX_CONTROL+1)
        result=observe(strict_json(raw)) if len(raw)<=MAX_CONTROL else {"status":"unavailable"}
    except Exception:
        result={"status":"unavailable"}
    sys.stdout.write(json.dumps(result,separators=(",",":")))

if __name__=="__main__":
    main()
