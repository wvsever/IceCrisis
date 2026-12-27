"""Minimal HTTPS engineering client; never follows redirects or retries implicitly."""
import json
from urllib.parse import urlsplit
from urllib.request import Request, build_opener
from discovery import NoRedirect
from ledger import canonical, require
from service import ROUTE, MAX_BODY, TOKEN

def operate(endpoint, secret, request):
    parsed = urlsplit(endpoint)
    require(parsed.scheme == "https" and parsed.hostname and not parsed.username
            and not parsed.password and parsed.path == ROUTE and
            not parsed.query and not parsed.fragment,"INVALID_ENDPOINT")
    require(isinstance(secret,str) and TOKEN.fullmatch(secret),"INVALID_SECRET")
    body = canonical(request).encode("utf-8")
    require(0 < len(body) <= MAX_BODY,"INVALID_BODY")
    message = Request(endpoint,data=body,method="POST",
                      headers={"Authorization":"Bearer "+secret,
                               "Content-Type":"application/json"})
    with build_opener(NoRedirect()).open(message,timeout=65) as response:
        payload = response.read(MAX_BODY+1)
    require(len(payload)<=MAX_BODY,"RESPONSE_LIMIT")
    result = json.loads(payload)
    require(isinstance(result,dict),"INVALID_RESPONSE")
    return result
