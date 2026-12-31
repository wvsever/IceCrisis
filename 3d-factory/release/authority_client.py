#!/usr/bin/env python3
"""Producer client for an operator-supplied isolated HTTPS authority."""
import argparse
import base64
import json
import os
from pathlib import Path
import re
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request

from authority import Refused, need
from authority_service import opener, TOKEN, MAX_RESPONSE, FIELDS
from claims import capability_file
from publish_candidate import load_local
from verify_acceptance import strict_json

def invoke(endpoint, token, operation, body):
    url=urlsplit(endpoint)
    need(url.scheme=="https" and url.hostname and not url.username and not url.password
         and url.path in ("","/") and not url.query and not url.fragment,"INVALID_ENDPOINT")
    need(isinstance(token,str) and TOKEN.fullmatch(token),"UNAUTHORIZED")
    need(operation in FIELDS and set(body)==FIELDS[operation],"INVALID_REQUEST")
    request=Request(endpoint.rstrip("/")+"/v1/"+operation,method="POST",
                    data=json.dumps(body,separators=(",",":"),ensure_ascii=True).encode("ascii"),
                    headers={"Authorization":"Bearer "+token,"Content-Type":"application/json"})
    try:
        try:
            response=opener().open(request,timeout=300)
        except HTTPError as exc:
            response=exc
        with response:
            raw=response.read(MAX_RESPONSE+1)
        need(len(raw)<=MAX_RESPONSE,"OPERATION_FAILED_RECONCILE")
        result=strict_json(raw)
        need(isinstance(result,dict) and type(result.get("ok")) is bool,"OPERATION_FAILED_RECONCILE")
        if not result["ok"]:
            code=result.get("code")
            need(isinstance(code,str) and re.fullmatch(r"[A-Z_]{1,64}",code),"OPERATION_FAILED_RECONCILE")
            raise Refused(code)
        return result["result"]
    except Refused:
        raise
    except Exception:
        raise Refused("OPERATION_FAILED_RECONCILE") from None

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--endpoint",required=True)
    p.add_argument("operation",choices=sorted(FIELDS))
    p.add_argument("--asset")
    p.add_argument("--request-id")
    p.add_argument("--secret-file",type=Path)
    p.add_argument("--fence",type=int)
    p.add_argument("--ttl",type=int,default=3600)
    p.add_argument("--base")
    p.add_argument("--directory",type=Path)
    args=p.parse_args()
    credential=os.environ.get("ARCTIC_LEAP_PRODUCER_TOKEN")
    need(credential and TOKEN.fullmatch(credential),"UNAUTHORIZED")
    fields=FIELDS[args.operation]
    body={}
    values={"asset":args.asset,"requestId":args.request_id,"fence":args.fence,"ttl":args.ttl,"base":args.base}
    for key in fields & values.keys():
        need(values[key] is not None,"INVALID_REQUEST")
        body[key]=values[key]
    if "capability" in fields:
        need(args.secret_file is not None,"INVALID_CAPABILITY")
        body["capability"]=capability_file(args.secret_file,args.operation=="claim").hex()
    if "files" in fields:
        need(args.directory is not None,"INVALID_FILES")
        body["files"]={name:base64.b64encode(data).decode("ascii") for name,data in load_local(args.directory).items()}
    print(json.dumps(invoke(args.endpoint,credential,args.operation,body),indent=2))

if __name__=="__main__":
    try:
        main()
    except Refused as exc:
        raise SystemExit(exc.code+"; reconcile using the same request ID before retrying.") from None
    except Exception:
        raise SystemExit("OPERATION_FAILED_RECONCILE; inspect private inputs and retry with the same request ID.") from None
