#!/usr/bin/env python3
"""Fixed-route immutable Git object transport, never a ref or PR operation.

Only trusted checked-out code executes. This worker bounds serialized request
and response bytes; the disposable child deadline is enforced by the parent.
No automatic retry. A failed POST may have created an unreachable object.
"""
import base64
import hashlib
import json
from pathlib import Path
import re
import sys
from urllib.error import HTTPError
from urllib.request import Request

sys.path.insert(0,str(Path(__file__).resolve().parent))
from authority_remote import TOKEN,REPOSITORY,SHA,opener,strict_json,run_worker

MAX_BLOB=50*1024*1024
MAX_B64=((MAX_BLOB+2)//3)*4
# GitHub base64 line wrapping and JSON escaping need additional wire space.
MAX_BLOB_WIRE=80*1024*1024
MAX_METADATA=4*1024*1024
MAX_INPUT=MAX_BLOB_WIRE+4096
MAX_OUTPUT=MAX_BLOB_WIRE+4096
OBJECT_DEADLINE_SECONDS=60
WORKER=Path(__file__).resolve()
OBJECT_GET=re.compile(r"git/(blobs|trees|commits)/([a-f0-9]{40})")
OBJECT_POST=frozenset(("git/blobs","git/trees","git/commits"))
CANDIDATE_FILE=re.compile(r"games/arctic-leap/candidates/(?:characters|wildlife|environment|textures|effects|audio|ui)/[a-z0-9]+(?:-[a-z0-9]+)*/[a-f0-9]{64}/[A-Za-z0-9][A-Za-z0-9_.-]{0,254}")
COMMIT_MESSAGE=re.compile(r"Submit Arctic Leap candidate [a-z0-9]+(?:-[a-z0-9]+)* [a-f0-9]{64}")

def oid(value):
    return isinstance(value,str) and SHA.fullmatch(value) is not None

def request_kind(method,path,body):
    """Validate fixed route and bounded request shape before serialization."""
    if not isinstance(path,str):
        return None
    match=OBJECT_GET.fullmatch(path)
    if method=="GET" and body is None and match:
        return match.group(1)
    if method!="POST" or path not in OBJECT_POST or type(body) is not dict:
        return None
    kind=path.split("/")[-1]
    if kind=="blobs":
        if (set(body)!={"content","encoding"} or body["encoding"]!="base64"
                or not isinstance(body["content"],str)
                or not 0<len(body["content"])<=MAX_B64 or not body["content"].isascii()):
            return None
        # Reject malformed and oversized decoded bytes in the child before I/O.
    elif kind=="trees":
        if set(body)!={"base_tree","tree"} or not oid(body["base_tree"]) or type(body["tree"]) is not list or not 1<=len(body["tree"])<=11:
            return None
        paths=set()
        prefixes=set()
        for entry in body["tree"]:
            if (type(entry) is not dict or set(entry)!={"path","mode","type","sha"}
                    or not isinstance(entry["path"],str) or not CANDIDATE_FILE.fullmatch(entry["path"])
                    or entry["mode"]!="100644" or entry["type"]!="blob" or not oid(entry["sha"])
                    or entry["path"] in paths):
                return None
            paths.add(entry["path"])
            prefixes.add(entry["path"].rsplit("/",1)[0])
        if len(prefixes)!=1:
            return None
    else:
        if (set(body)!={"message","tree","parents"} or not oid(body["tree"])
                or not isinstance(body["message"],str) or len(body["message"])>256
                or not COMMIT_MESSAGE.fullmatch(body["message"])
                or type(body["parents"]) is not list or len(body["parents"])!=1
                or not oid(body["parents"][0])):
            return None
    return kind

def response_value(kind,method,path,value):
    if type(value) is not dict or not oid(value.get("sha")):
        return None
    sha=value["sha"]
    if method=="POST":
        return {"sha":sha}
    if sha!=path.rsplit("/",1)[-1]:
        return None
    if kind=="blobs":
        size=value.get("size")
        content=value.get("content")
        if (type(size) is not int or not 0<size<=MAX_BLOB or value.get("encoding")!="base64"
                or not isinstance(content,str) or len(content)>MAX_BLOB_WIRE or not content.isascii()):
            return None
        # The authority also verifies exact bytes. Do not return an invalid
        # blob even if the remote supplied the expected SHA in its envelope.
        data=base64.b64decode("".join(content.split()),validate=True)
        if len(data)!=size or hashlib.sha1(f"blob {size}\0".encode("ascii")+data).hexdigest()!=sha:
            return None
        return {"sha":sha,"size":size,"encoding":"base64","content":content}
    if kind=="trees":
        entries=value.get("tree")
        if value.get("truncated") is not False or type(entries) is not list:
            return None
        result=[]
        names=set()
        for entry in entries:
            if type(entry) is not dict:
                return None
            name,mode,typ=entry.get("path"),entry.get("mode"),entry.get("type")
            if (not isinstance(name,str) or not name or "/" in name or "\0" in name or name in names
                    or not isinstance(mode,str) or not re.fullmatch(r"[0-7]{6}",mode)
                    or typ not in ("blob","tree","commit") or not oid(entry.get("sha"))):
                return None
            names.add(name)
            item={"path":name,"mode":mode,"type":typ,"sha":entry["sha"]}
            if typ=="blob":
                if type(entry.get("size")) is not int or entry["size"]<0:
                    return None
                item["size"]=entry["size"]
            result.append(item)
        return {"sha":sha,"tree":result,"truncated":False}
    tree=value.get("tree")
    parents=value.get("parents")
    if (type(tree) is not dict or not oid(tree.get("sha")) or type(parents) is not list
            or any(type(x) is not dict or not oid(x.get("sha")) for x in parents)):
        return None
    return {"sha":sha,"tree":{"sha":tree["sha"]},"parents":[{"sha":x["sha"]} for x in parents]}

def exchange(payload,*,allow_write=False):
    unavailable={"status":"unavailable"}
    try:
        if type(payload) is not dict or set(payload)!={"token","repo","method","path","body"}:
            return unavailable
        token,repo,method,path,body=(payload[k] for k in ("token","repo","method","path","body"))
        if (not isinstance(token,str) or not TOKEN.fullmatch(token)
                or not isinstance(repo,str) or len(repo)>200 or not REPOSITORY.fullmatch(repo)
                or any(part in (".","..") for part in repo.split("/"))
                or (method!="GET" and not allow_write)):
            return unavailable
        kind=request_kind(method,path,body)
        if kind is None:
            return unavailable
        if method=="POST" and kind=="blobs":
            decoded=base64.b64decode(body["content"],validate=True)
            if not 0<len(decoded)<=MAX_BLOB:
                return unavailable
            del decoded
        raw_body=json.dumps(body,separators=(",",":")).encode("ascii") if body is not None else None
        request_cap=MAX_BLOB_WIRE if kind=="blobs" else MAX_METADATA
        if raw_body is not None and len(raw_body)>request_cap:
            return unavailable
        request=Request("https://api.github.com/repos/"+repo+"/"+path,data=raw_body,
            headers={"Authorization":"Bearer "+token,"Accept":"application/vnd.github+json",
                     "X-GitHub-Api-Version":"2022-11-28","Content-Type":"application/json",
                     "Cache-Control":"no-cache"},method=method)
        cap=MAX_BLOB_WIRE if method=="GET" and kind=="blobs" else MAX_METADATA
        try:
            with opener().open(request,timeout=20) as response:
                if response.status!=(200 if method=="GET" else 201):
                    return unavailable
                raw=response.read(cap+1)
        except HTTPError as exc:
            if method=="GET" and exc.code==404:
                return {"status":"not-found"}
            return unavailable
        if len(raw)>cap:
            return unavailable
        value=response_value(kind,method,path,strict_json(raw))
        return {"status":"ok","value":value} if value is not None else unavailable
    except Exception:
        return unavailable

def run_object(payload,timeout=OBJECT_DEADLINE_SECONDS,*,allow_write=False):
    """Read-only and write-capable worker entry points remain distinct."""
    kind=request_kind(payload.get("method"),payload.get("path"),payload.get("body"))
    if kind is None or (payload.get("method")!="GET" and not allow_write):
        return {"status":"unavailable"}
    # A separate fixed executable enables object creation. The read-only
    # executable never honors an allow_write field from stdin.
    executable=WORKER.with_name("authority_object_write.py") if allow_write else WORKER
    input_cap=MAX_INPUT if payload.get("method")=="POST" and kind=="blobs" else MAX_METADATA
    output_cap=MAX_OUTPUT if payload.get("method")=="GET" and kind=="blobs" else MAX_METADATA+4096
    return run_worker(payload,timeout,executable,max_input=input_cap,max_output=output_cap,max_timeout=60)

def main(*,allow_write=False):
    try:
        raw=sys.stdin.buffer.read((MAX_INPUT if allow_write else MAX_METADATA)+1)
        result=exchange(strict_json(raw),allow_write=allow_write) if len(raw)<=(MAX_INPUT if allow_write else MAX_METADATA) else {"status":"unavailable"}
        encoded=json.dumps(result,separators=(",",":")).encode("ascii")
        if len(encoded)>MAX_OUTPUT:
            encoded=b'{"status":"unavailable"}'
    except Exception:
        encoded=b'{"status":"unavailable"}'
    sys.stdout.buffer.write(encoded)

if __name__=="__main__":
    main()
