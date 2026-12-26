#!/usr/bin/env python3
"""Publish exact PR17 Operations scale correction and refreshed evidence."""
import hashlib
import importlib.util
import json
import os
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("pub",ROOT/"validation/role-identity/publish-review.py")
pub = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pub)
api,read_blob,transfer = pub.api,pub.read_blob,pub.transfer

def main():
    if os.environ.get("GITHUB_REPOSITORY") != pub.REPO or os.environ.get("GITHUB_REF") != "refs/heads/"+pub.BRANCH:
        raise RuntimeError("Wrong repo or ref")
    head = os.environ["GITHUB_SHA"]
    pr = api("/pulls/17")
    if pr["state"]!="open" or not pr["draft"] or pr["head"]["sha"]!=head or pr["head"]["ref"]!=pub.BRANCH:
        raise RuntimeError("PR head moved")
    main_sha = api("/git/refs/heads/main")["object"]["sha"]
    if api("/compare/"+main_sha+"..."+head)["behind_by"]:
        raise RuntimeError("Reconcile main")
    tree = api("/git/commits/"+head)["tree"]["sha"]
    listing = api("/git/trees/"+tree+"?recursive=1")
    if listing.get("truncated"):
        raise RuntimeError("Truncated tree")
    mapping = {e["path"]:e["sha"] for e in listing["tree"] if e["type"]=="blob"}
    out = Path(sys.argv[1])
    correction = json.loads((out/"scale-correction.json").read_text())
    report = json.loads((out/"review.json").read_text())
    changed = {}
    for stem, old in pub.EXPECTED.items():
        rel = "candidates/characters/"+stem+".png"
        data = (ROOT/rel).read_bytes()
        if mapping.get(rel)!=old or transfer.git_blob_sha(read_blob(old))!=old:
            raise RuntimeError("Source binding mismatch: "+rel)
        record = report["records"]["characters/"+stem+".png"]
        if record["canonical_errors"] or record["git_blob"]!=transfer.git_blob_sha(data):
            raise RuntimeError("Canonical validation mismatch: "+rel)
        if stem.startswith("lead-"):
            proof = correction["sheets"]["characters/"+stem+".png"]
            if proof["before"]["git_blob"]!=old or proof["after"]["git_blob"]!=record["git_blob"] or old==record["git_blob"]:
                raise RuntimeError("Invalid scale correction")
            changed[rel] = data
        elif data != read_blob(old):
            raise RuntimeError("Accepted PM bytes changed")
    required = {f"{role}-{scale}-{kind}.gif" for role in ("lead","project-manager") for scale in ("desktop","mobile") for kind in ("complete","walk","swim","water-transition")}
    required |= {f"cross-role-{scale}-{bg}.png" for scale in ("desktop","mobile") for bg in ("light","dark","water")}
    required |= {f"lead-scale-{scale}-{bg}.png" for scale in ("desktop","mobile") for bg in ("light","dark","water")}
    required |= {"review.json","canonical-structural.json","canonical-structural.log","scale-correction.json"}
    if not required.issubset({p.name for p in out.iterdir()}):
        raise RuntimeError("Missing previews")
    for f in out.iterdir():
        if f.is_file() and f.suffix in (".png",".gif",".json",".log"):
            changed[pub.PREFIX+f.name]=f.read_bytes()
    generator = "validation/role-identity/generate-review.py"
    changed[generator]=(ROOT/generator).read_bytes()
    docpath = "validation/role-identity.md"
    doc = (ROOT/docpath).read_text()
    doc += "\n\n## Operations uniform scale correction\n\n"
    doc += "The previous equal-cell comparison placed Operations close to cub size. Both lead sheets now use uniform 1.12x sprite enlargement, 608 x 544 cells (2432 x 1088 sheets), preserving ground anchors and allowing horizontal aquatic frames to retain the same scale without clipping. The PM pair is byte-identical. No poses were redrawn or reordered; gait and runtime destination rectangles still require verification. The wider cell aspect ratio is a candidate-only decision pending runtime review. See generated/scale-correction.json and before/after contact sheets. The existing older lead previews outside generated/ are historical.\n\n"
    for rel,rec in correction["sheets"].items():
        doc += "- "+rel+": "+rec["before"]["git_blob"]+" -> "+rec["after"]["git_blob"]+"; SHA-256 "+rec["after"]["sha256"]+"\n"
    changed[docpath]=doc.encode()
    objects={}; entries=[]
    for rel,data in sorted(changed.items()):
        rec=transfer.upload_blob(data,pub.REPO,os.environ["GH_TOKEN"])
        sha=rec["returned_sha"]
        if sha!=transfer.git_blob_sha(data) or read_blob(sha)!=data:
            raise RuntimeError("Blob verification failure: "+rel)
        objects[rel]=rec
        entries.append({"path":rel,"mode":"100644","type":"blob","sha":sha})
    receipt=(json.dumps({"source_head":head,"source_main":main_sha,"objects":objects},indent=2)+"\n").encode()
    receipt_sha=transfer.upload_blob(receipt,pub.REPO,os.environ["GH_TOKEN"])["returned_sha"]
    if read_blob(receipt_sha)!=receipt:
        raise RuntimeError("Receipt readback")
    entries.append({"path":pub.PREFIX+"binary-receipt.json","mode":"100644","type":"blob","sha":receipt_sha})
    # One-shot workflow must not be merged into main.
    workflow=".github/workflows/pr17-scale-correction.yml"
    entries.append({"path":workflow,"mode":"100644","type":"blob","sha":None})
    new_tree=api("/git/trees","POST",{"base_tree":tree,"tree":entries})["sha"]
    commit=api("/git/commits","POST",{"message":"Improve Operations scale and publish verified animation previews (Refs #16)","tree":new_tree,"parents":[head]})["sha"]
    result=api("/git/trees/"+new_tree+"?recursive=1")
    if result.get("truncated"):
        raise RuntimeError("Truncated final tree")
    actual={e["path"]:e["sha"] for e in result["tree"] if e["type"]=="blob"}
    intended=dict(mapping)
    for e in entries:
        if e["sha"] is None: intended.pop(e["path"])
        else: intended[e["path"]]=e["sha"]
    if actual!=intended:
        raise RuntimeError("Unexpected changed paths")
    if api(pub.REF)["object"]["sha"]!=head or api("/git/refs/heads/main")["object"]["sha"]!=main_sha:
        raise RuntimeError("Branch moved before publication")
    api(pub.REF,"PATCH",{"sha":commit,"force":False})
    for i in range(6):
        observed=api(pub.REF)["object"]["sha"]
        if observed==commit: break
        if observed!=head: raise RuntimeError("Unexpected new head")
        time.sleep(2**i)
    else: raise RuntimeError("Published ref not yet visible; inspect remote before retry")
    if api("/git/commits/"+commit)["tree"]["sha"]!=new_tree:
        raise RuntimeError("Committed tree mismatch")
    for rel,rec in objects.items():
        if hashlib.sha256(read_blob(actual[rel])).hexdigest()!=rec["sha256"]:
            raise RuntimeError("Committed readback mismatch "+rel)
    print("Verified publication commit",commit)

if __name__=="__main__":
    main()
