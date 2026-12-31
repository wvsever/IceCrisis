"""Shared bounded object adapter for the isolated authority only."""
from authority import need
from authority_object_remote import request_kind,run_object,OBJECT_DEADLINE_SECONDS

def object_call(repo,credential,method,path,body=None,*,allow_write=False):
    need(request_kind(method,path,body) is not None and (method=="GET" or allow_write),
         "INVALID_PROJECTION_TRANSPORT")
    result=run_object({"token":credential,"repo":repo,"method":method,"path":path,"body":body},
                      OBJECT_DEADLINE_SECONDS,allow_write=allow_write)
    if method=="GET" and result=={"status":"not-found"}:
        raise ValueError("GitHub object GET: HTTP 404")
    need(type(result) is dict and set(result)=={"status","value"} and result["status"]=="ok"
         and type(result["value"]) is dict,
         "REMOTE_OBJECT_UNAVAILABLE" if method=="GET" else "REMOTE_OBJECT_CREATE_UNCERTAIN")
    return result["value"]
