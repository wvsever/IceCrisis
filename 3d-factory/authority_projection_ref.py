#!/usr/bin/env python3
"""Separate trusted operator child: create one immutable candidate ref only.

A lost response, timeout, malformed response or HTTP error is uncertain.
The parent must use the existing durable intent and exact readback protocol.
No update, delete, arbitrary method, URL, ref or inherited credential.
"""
import json
from pathlib import Path
import re
import sys
from urllib.request import Request

# Python -I excludes the script directory; import only our trusted sibling.
sys.path.insert(0,str(Path(__file__).resolve().parent))
from authority_remote import TOKEN,REPOSITORY,SHA,MAX_REPLY,MAX_CONTROL,opener,strict_json

CANDIDATE_REF=re.compile(r"refs/heads/arctic-leap/candidate/[a-z0-9]+(?:-[a-z0-9]+)*/[a-f0-9]{64}")

def create_ref(payload):
    uncertain={"status":"uncertain"}
    try:
        if type(payload) is not dict or set(payload)!={"operation","token","repo","ref","sha"}:
            return uncertain
        token,repo,ref,sha=(payload[k] for k in ("token","repo","ref","sha"))
        if payload["operation"]!="create-ref" or not all(isinstance(v,str) for v in (token,repo,ref,sha)):
            return uncertain
        if (not TOKEN.fullmatch(token) or len(repo)>200 or not REPOSITORY.fullmatch(repo)
                or any(part in (".","..") for part in repo.split("/"))
                or not CANDIDATE_REF.fullmatch(ref) or not SHA.fullmatch(sha)):
            return uncertain
        body=json.dumps({"ref":ref,"sha":sha},separators=(",",":")).encode("ascii")
        request=Request("https://api.github.com/repos/"+repo+"/git/refs",data=body,
            headers={"Authorization":"Bearer "+token,"Accept":"application/vnd.github+json",
                     "X-GitHub-Api-Version":"2022-11-28","Content-Type":"application/json"},
            method="POST")
        with opener().open(request,timeout=20) as response:
            if response.status!=201:
                return uncertain
            raw=response.read(MAX_REPLY+1)
        if len(raw)>MAX_REPLY:
            return uncertain
        value=strict_json(raw)
        obj=value.get("object") if type(value) is dict else None
        if (type(obj) is not dict or value.get("ref")!=ref or obj.get("type")!="commit"
                or obj.get("sha")!=sha):
            return uncertain
        return {"status":"created","ref":ref,"sha":sha}
    except Exception:
        return uncertain

def main():
    try:
        raw=sys.stdin.buffer.read(MAX_CONTROL+1)
        result=create_ref(strict_json(raw)) if len(raw)<=MAX_CONTROL else {"status":"uncertain"}
    except Exception:
        result={"status":"uncertain"}
    sys.stdout.write(json.dumps(result,separators=(",",":")))

if __name__=="__main__":
    main()
