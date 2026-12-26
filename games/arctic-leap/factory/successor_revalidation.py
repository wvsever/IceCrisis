"""Trusted operator-only immutable successor revalidation. No producer RPC."""
import re
from authority import need, sha
from publish_candidate import (MANIFEST,PREFIX,describe,lookup,read_remote,
                               check_dependencies,validate_snapshot)
from verify_acceptance import canonical,strict_json,load_policy,select_review,REPO,numeric_id

MAX_ANCESTRY=256

def current_main(api):
    head=api.get("git/ref/heads/main")["object"]["sha"]
    need(isinstance(head,str) and re.fullmatch(r"[a-f0-9]{40}",head),"INVALID_MAIN")
    return head

def tree_at(api,head):
    commit=api.get("git/commits/"+head)
    need(commit["sha"]==head,"COMMIT_IDENTITY_MISMATCH")
    return commit["tree"]["sha"]

def ancestry(api,old,new):
    # Conservative bounded first-parent proof; no acceptance of rewrites.
    cursor=new
    for _ in range(MAX_ANCESTRY):
        if cursor==old:
            return
        obj=api.get("git/commits/"+cursor)
        need(obj["sha"]==cursor and obj["parents"],"SUCCESSOR_ANCESTRY_UNPROVEN")
        cursor=obj["parents"][0]["sha"]
    raise ValueError("SUCCESSOR_ANCESTRY_UNPROVEN")

def original(store,asset,revision):
    with store.read_transaction() as db:
        row=db.execute("SELECT request FROM publications WHERE asset=? AND revision=?",
                       (asset,revision)).fetchone()
        need(row is not None,"PUBLICATION_RECEIPT_MISSING")
        request=row["request"]
    return request

def pr_binding(api,pr,base,head,actor):
    info=api.get("pulls/"+str(pr))
    need(info["state"]=="open" and info["head"]["sha"]==head
         and info["head"]["repo"]["full_name"].lower()==REPO.lower()
         and info["base"]["sha"]==base and info["base"]["ref"]=="main"
         and info["base"]["repo"]["full_name"].lower()==REPO.lower()
         and info["user"]["id"]==actor,"SUCCESSOR_PR_CHANGED")
    need(current_main(api)==base,"STALE_BASE")

def prepare(store,api,pr,asset,revision,base,head,actor,policy_raw):
    policy=load_policy(policy_raw)
    need(policy["version"]==2 and frozenset(policy["producerIds"])==store.producers,
         "SUCCESSOR_POLICY_REQUIRED")
    need(numeric_id(pr) and numeric_id(actor) and actor in store.producers,
         "SUCCESSOR_IDENTITY_MISMATCH")
    request=original(store,asset,revision)
    receipt,files=store.publication_bytes(request)
    old=receipt["base"]
    need(old!=base,"SUCCESSOR_NOT_REQUIRED")
    pr_binding(api,pr,base,head,actor)
    ancestry(api,old,base)
    original_binding=store.verify_publication(api,asset,revision,old,head,actor)
    old_tree,new_tree=tree_at(api,old),tree_at(api,base)
    for tree in (old_tree,new_tree):
        need(read_remote(api,lookup(api,tree,MANIFEST),65536)==store.manifest,
             "STALE_INVENTORY")
    _,_,path=describe(files,store.specs)
    need(lookup(api,new_tree,path) is None,"SUCCESSOR_CANDIDATE_COLLISION")
    # Canonical validation over exact bytes and complete transitive closure on
    # both immutable bases. Compare every revision's byte digest, not only IDs.
    def closure(tree):
        observed={}
        def validate(snapshot,m,spec):
            (store.validator or validate_snapshot)(snapshot,m,spec)
            key=m["id"]
            observed[key]={"revision":m["revision"],
                           "files":{name:sha(data) for name,data in sorted(snapshot.items())}}
        check_dependencies(api,tree,files,store.specs,validate)
        return observed
    old_closure=closure(old_tree)
    new_closure=closure(new_tree)
    need(old_closure==new_closure,"SUCCESSOR_DEPENDENCY_CHANGED")
    pr_binding(api,pr,base,head,actor)
    payload={"version":1,"kind":"arctic-leap-successor-revalidation","repository":REPO,
             "pr":pr,"head":head,"asset":asset,"revision":revision,"producerId":actor,
             "originalRequestId":request,"originalBase":old,"base":base,
             "originalAuthoritySHA256":sha(canonical(original_binding)),
             "inventorySHA256":sha(store.manifest),"policySHA256":sha(policy_raw),
             "dependencyClosure":new_closure}
    return payload,original_binding

def reviewed(api,payload,policy_raw):
    policy=load_policy(policy_raw)
    path="pulls/"+str(payload["pr"])+"/reviews?per_page=100"
    reviews=api.get(path)
    # Reuse exact GitHub authenticated approval semantics, independently of
    # structural/artistic/runtime approval roles.
    selected=select_review(reviews,payload,set(policy["revalidatorIds"]),
                           set(policy["producerIds"]))
    need(api.get(path)==reviews,"SUCCESSOR_REVIEWS_CHANGED")
    pr_binding(api,payload["pr"],payload["base"],payload["head"],payload["producerId"])
    return {"binding":payload,"reviews":selected}

def record(store,api,pr,asset,revision,base,head,actor,policy_raw):
    """Operator-only, after an authenticated independent review. Idempotent."""
    payload,_=prepare(store,api,pr,asset,revision,base,head,actor,policy_raw)
    attestation=reviewed(api,payload,policy_raw)
    raw=canonical(attestation)
    digest=sha(raw)
    with store.transaction() as db:
        # The same immutable review evidence can recover after a lost response.
        prior=db.execute("SELECT receipt FROM successor_attestations WHERE digest=?",
                         (digest,)).fetchone()
        if prior:
            need(prior["receipt"]==raw,"SUCCESSOR_STATE_CORRUPT")
        else:
            db.execute("INSERT INTO successor_attestations VALUES (?,?,?)",
                       (digest,payload["originalRequestId"],raw))
    pr_binding(api,pr,base,head,actor)
    return attestation

def verify_for_acceptance(store,api,pr,asset,revision,base,head,actor,policy_raw):
    request=original(store,asset,revision)
    receipt,_=store.publication_bytes(request)
    if receipt["base"]==base:
        # Do not change the existing exact-original-base path.
        return store.verify_publication(api,asset,revision,base,head,actor)
    payload,binding=prepare(store,api,pr,asset,revision,base,head,actor,policy_raw)
    attestation=reviewed(api,payload,policy_raw)
    raw=canonical(attestation)
    with store.read_transaction() as db:
        row=db.execute("SELECT request,receipt FROM successor_attestations WHERE digest=?",
                       (sha(raw),)).fetchone()
        need(row is not None and row["request"]==request and row["receipt"]==raw,
             "SUCCESSOR_ATTESTATION_MISSING")
    pr_binding(api,pr,base,head,actor)
    return dict(binding,successorRevalidation=attestation)
