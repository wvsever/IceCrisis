"""Explicit operator-only projection transport; never a producer service API.

Exact ref reads and create-only ref writes have bounded child communication.
Immutable object transfers use a separate bounded worker outside authority
writer transactions. No deployment or credentials.
"""
from pathlib import Path
import re

from authority import need
from authority_remote import REF,SHA,run_observation,run_worker
from authority_projection_ref import CANDIDATE_REF
from authority_object_api import object_call
from publish_candidate import API

REF_DEADLINE_SECONDS=5
CREATE_DEADLINE_SECONDS=10
CREATE_WORKER=Path(__file__).resolve().with_name("authority_projection_ref.py")
OBJECT_GET=re.compile(r"git/(?:blobs|trees|commits)/[a-f0-9]{40}")
OBJECT_POST=frozenset(("git/blobs","git/trees","git/commits"))

class ProjectionAPI(API):
    """Trusted caller supplies the repository and separate operator credential."""

    def call(self,method,path,body=None):
        need(isinstance(path,str),"INVALID_PROJECTION_TRANSPORT")
        if method=="GET" and body is None and path.startswith("git/ref/heads/"):
            ref="refs/"+path.removeprefix("git/ref/")
            need(REF.fullmatch(ref),"REMOTE_REF_UNAVAILABLE")
            result=run_observation({"operation":"ref","token":self.credential,
                                    "repo":self.repo,"ref":ref},REF_DEADLINE_SECONDS)
            if result=={"status":"not-found"} and ref!="refs/heads/main":
                raise ValueError("GitHub ref GET: HTTP 404")
            need(type(result) is dict and set(result)=={"status","sha"} and result["status"]=="ok"
                 and isinstance(result["sha"],str) and SHA.fullmatch(result["sha"]),
                 "REMOTE_REF_UNAVAILABLE")
            return {"ref":ref,"object":{"type":"commit","sha":result["sha"]}}
        if method=="POST" and path=="git/refs":
            need(type(body) is dict and set(body)=={"ref","sha"}
                 and isinstance(body["ref"],str) and CANDIDATE_REF.fullmatch(body["ref"])
                 and isinstance(body["sha"],str) and SHA.fullmatch(body["sha"]),
                 "INVALID_PROJECTION_TRANSPORT")
            ref,sha=body["ref"],body["sha"]
            result=run_worker({"operation":"create-ref","token":self.credential,
                               "repo":self.repo,"ref":ref,"sha":sha},
                              CREATE_DEADLINE_SECONDS,CREATE_WORKER)
            # Never claim absence or retry a mutation after an uncertain result.
            # _project_candidate handles ValueError by reading the exact ref
            # and comparing it to the already committed intent.
            if result!={"status":"created","ref":ref,"sha":sha}:
                raise ValueError("PROJECTION_REF_CREATE_UNCERTAIN")
            return {"ref":ref,"object":{"type":"commit","sha":sha}}
        need((method=="GET" and body is None and OBJECT_GET.fullmatch(path))
             or (method=="POST" and path in OBJECT_POST and type(body) is dict),
             "INVALID_PROJECTION_TRANSPORT")
        return object_call(self.repo,self.credential,method,path,body,allow_write=True)
