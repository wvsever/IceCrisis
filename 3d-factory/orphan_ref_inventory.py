"""Read-only bounded candidate ref inventory, independent of local publication enumeration."""
import re
from authority import need,sha
from verify_acceptance import canonical,strict_json

PREFIX="arctic-leap/candidate/"
BLOCKING_ANCESTORS=frozenset(("arctic-leap","arctic-leap/candidate"))
NAME=re.compile(r"arctic-leap/candidate/([a-z0-9]+(?:-[a-z0-9]+)*)/([a-f0-9]{64})")
SHA=re.compile(r"[a-f0-9]{40}")
MAX_PAGE=10000

def remote_page(api,page,size):
    raw=api.get("branches?per_page="+str(size)+"&page="+str(page))
    need(type(raw) is list and len(raw)<=size,"REMOTE_INVENTORY_UNAVAILABLE")
    rows=[]
    for item in raw:
        name=item.get("name")
        head=(item.get("commit") or {}).get("sha")
        need(isinstance(name,str) and isinstance(head,str) and SHA.fullmatch(head),
             "REMOTE_INVENTORY_UNAVAILABLE")
        rows.append((name,head))
    need(len({name for name,_ in rows})==len(rows),"REMOTE_INVENTORY_AMBIGUOUS")
    return rows

def classify(store,rows):
    findings=[]
    with store.read_transaction() as db:
        for name,head in rows:
            if name in BLOCKING_ANCESTORS:
                # A Git ref cannot be both a branch and the directory for
                # descendant refs. These otherwise valid branch names block
                # every canonical candidate ref, even with no local decisions.
                findings.append({"branch":name,"observedHead":head,
                                 "status":"candidate-namespace-blocker"})
                continue
            if not name.startswith(PREFIX):
                continue
            result={"branch":name,"observedHead":head}
            # Both directions of Git's ref directory/file collision matter:
            # a canonical asset ancestor blocks all revisions, and any
            # descendant of a canonical revision blocks that revision ref.
            parts=name[len(PREFIX):].split("/")
            if parts[0] in store.specs:
                asset=parts[0]
                if len(parts)==1:
                    findings.append(dict(result,status="candidate-asset-namespace-blocker",
                                         asset=asset,blockedPrefix=name+"/"))
                    continue
                if len(parts)>2 and re.fullmatch(r"[a-f0-9]{64}",parts[1]):
                    revision=parts[1]
                    findings.append(dict(result,status="candidate-revision-namespace-blocker",
                                         asset=asset,revision=revision,
                                         blockedBranch=PREFIX+asset+"/"+revision))
                    continue
            match=NAME.fullmatch(name)
            if not match or match[1] not in store.specs:
                findings.append(dict(result,status="malformed-candidate-ref"))
                continue
            asset,revision=match.groups()
            result.update(asset=asset,revision=revision)
            publication=db.execute("SELECT request FROM publications WHERE asset=? AND revision=?",
                                   (asset,revision)).fetchone()
            if publication is None:
                findings.append(dict(result,status="orphan-ref"))
                continue
            request=publication["request"]
            result["requestId"]=request
            receipt=store.checked_request(db,db.execute("SELECT * FROM requests WHERE id=?",
                                                         (request,)).fetchone())
            need(receipt["asset"]==asset and receipt["revision"]==revision,"STATE_CORRUPT")
            intent_row=db.execute("SELECT intent FROM projection_intents WHERE request=?",(request,)).fetchone()
            projection_row=db.execute("SELECT receipt FROM projections WHERE request=?",(request,)).fetchone()
            if intent_row is None:
                need(projection_row is None,"STATE_CORRUPT")
                findings.append(dict(result,status="unrecorded-ref-conflict"))
                continue
            intent=strict_json(intent_row["intent"])
            digest=sha(canonical(receipt))
            need(set(intent)=={"version","requestId","authorityReceiptSHA256","branch","tree","base","commit"}
                 and intent["version"]==1 and intent["requestId"]==request
                 and intent["branch"]==name and intent["base"]==receipt["base"]
                 and intent["authorityReceiptSHA256"]==digest
                 and SHA.fullmatch(intent["commit"]) and SHA.fullmatch(intent["tree"]),"STATE_CORRUPT")
            if projection_row:
                projection=strict_json(projection_row["receipt"])
                need(projection["requestId"]==request and projection["authorityReceiptSHA256"]==digest
                     and all(projection["git"][k]==intent[k] for k in ("commit","tree","base","branch"))
                     and projection["git"]["revision"]==revision
                     and projection["git"]["status"]=="candidate-bytes-verified","STATE_CORRUPT")
            status=("completed" if projection_row else "prepared")
            result["expectedHead"]=intent["commit"]
            # Matching a reference is not exact remote byte verification.
            findings.append(dict(result,status=status+("-ref-observed" if head==intent["commit"] else "-ref-conflict")))
    return findings

def scan_candidate_refs(store,api,page=1,size=100):
    need(type(page) is int and 1<=page<=MAX_PAGE,"INVALID_PAGE")
    need(type(size) is int and 1<=size<=100,"INVALID_LIMIT")
    first=remote_page(api,page,size)
    findings=classify(store,first)
    need(remote_page(api,page,size)==first,"REMOTE_INVENTORY_PAGE_CHANGED")
    need(classify(store,first)==findings,"LOCAL_INVENTORY_PAGE_CHANGED")
    # Offset pages cannot certify a stable snapshot across concurrent writes.
    full=len(first)==size
    return {"status":"observed-bounded-ref-inventory","page":page,"pageSize":size,
            "observedBranches":len(first),"candidateRefs":len(findings),
            "nextPage":page+1 if full and page<MAX_PAGE else None,
            "pageLimitReached":full and page==MAX_PAGE,
            "endObserved":not full,"crossPageAtomic":False,
            "remoteBytesVerified":False,"repairAuthorized":False,
            "findings":findings}
