"""REF-06: verify the staged original using the existing isolated source verifier.
Historical provenance is read as data only. No historical scripts are executed.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[3]
FACTORY = ROOT / "games/arctic-leap/factory"
PREFIX = "games/arctic-leap/"
PRODUCER = PREFIX + "factory/producer/"
GROOM = PREFIX + "development/assets/polar-bear-cub/pb-08/groom-review-v1/"
ASSEMBLY_TOOLS = {PREFIX+"factory/"+name for name in (
    "pb11_assemble.py", "pb11_qualify_assembly.py", "produce.py", "pb11_compatibility.cjs")}
DERIVATIVE_TOOLS = {PREFIX+"factory/"+name for name in (
    "derive_lods.cjs", "optimize_glb.cjs", "validate.cjs")} | {PREFIX+"game/package-lock.json"}

def require(ok, message):
    if not ok:
        raise ValueError(message)

def sha(data):
    return hashlib.sha256(data).hexdigest()

def git(*args):
    return subprocess.check_output(["git", "--literal-pathspecs", "-C", str(ROOT), *args], timeout=60)

def hexvalue(value, count):
    return isinstance(value, str) and re.fullmatch("[a-f0-9]{%d}" % count, value) is not None

def ancestor(commit, ceiling):
    require(hexvalue(commit,40) and hexvalue(ceiling,40), "Full commit identity required")
    subprocess.run(["git","-C",str(ROOT),"merge-base","--is-ancestor",commit,ceiling],check=True,timeout=60)

def read(commit, path):
    require(hexvalue(commit,40) and isinstance(path,str) and path.startswith(PREFIX)
            and all(re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_.-]*", p) for p in path.split("/")),
            "Unsafe historical Git reference")
    row=git("ls-tree","--full-tree",commit,"--",path).decode().rstrip("\n")
    require(re.fullmatch(r"100644 blob [a-f0-9]{40}\t"+re.escape(path),row), "Not a regular Git blob")
    oid=row.split()[2]
    size=int(git("cat-file","-s",oid))
    require(0<size<=50*1024*1024,"Historical blob exceeds budget")
    data=git("cat-file","blob",oid)
    require(len(data)==size and hashlib.sha1(("blob %d\0"%size).encode()+data).hexdigest()==oid,
            "Historical blob identity mismatch")
    return data

def python_inventory(commit, prefix):
    listing=git("ls-tree","-r","--name-only",commit,"--",prefix).decode().splitlines()
    return {p for p in listing if p.startswith(prefix) and "/" not in p[len(prefix):] and p.endswith(".py")}

def verify_rows(rows, expected, commit, reader=read, components=False):
    require(isinstance(rows,list) and 0<len(rows)<=100,"Invalid provenance inventory")
    seen=set()
    for row in rows:
        keys={"path","sha256","applied"} if components else {"path","sha256"}
        require(isinstance(row,dict) and set(row)==keys,"Unexpected provenance fields")
        p=row["path"]
        require(isinstance(p,str) and p in expected and p not in seen and hexvalue(row["sha256"],64),
                "Unknown, duplicate or invalid provenance row")
        if components:
            require(type(row["applied"]) is bool,"Invalid component application state")
        require(sha(reader(commit,p))==row["sha256"],"Historical hash mismatch: "+p)
        seen.add(p)
    require(seen==expected,"Incomplete provenance inventory")
    return len(seen)

def historical(identity):
    selected=identity["selectionCommit"]
    source=identity["source"]
    snapshot=source["commit"]
    folder=source["path"].rsplit("/",1)[0]
    def receipt(name):
        matches=[d for d in identity["dependencies"] if d["path"]==folder+"/"+name and d["commit"]==snapshot]
        require(len(matches)==1,"Missing or ambiguous bound "+name)
        row=matches[0]
        data=read(row["commit"],row["path"])
        require(sha(data)==row["sha256"],"Receipt digest mismatch: "+name)
        return json.loads(data)
    registration=receipt("registration-inputs.json")
    assembly=receipt("assembly.json")
    qualification=receipt("qualification.json")
    original=registration["assemblyCommit"]
    derivative=registration["registrationBase"]
    for commit in (original,derivative,snapshot):
        ancestor(commit,selected)
    ancestor(original,snapshot)
    ancestor(derivative,snapshot)
    require(registration["schemaVersion"]==1 and assembly["schemaVersion"]==1 and
            registration.get("variant","frost")==assembly["variant"]==qualification["variant"]=="frost" and
            assembly["head"]==qualification["head"]==original,"Historical assembly identity mismatch")
    require(assembly["files"]["master.blend"]["sha256"]==source["sha256"] and
            assembly["files"]["model.glb"]["sha256"]==identity["runtime"]["sha256"] and
            qualification["sourceSha256"]==source["sha256"] and
            qualification["runtimeSha256"]==identity["runtime"]["sha256"] and
            qualification["revision"]==identity["candidateRevision"] and qualification["freshReexport"] is True,
            "Historical qualification identity mismatch")
    component_refs={d["path"]:d for d in identity["dependencies"] if d["commit"]==original}
    if "historicalInputs" in registration:
        counts=successor(registration,assembly,component_refs,original)
    else:
        counts=first_registration(registration,assembly,component_refs,original,derivative)
    return {"classification":"historical-receipt-and-git-byte-verification",
            "identity":identity,"assemblyCommit":original,"derivativeCommit":derivative,
            "originalAssemblyRun":registration["assemblyRun"],"originalArtifactId":registration["artifactId"],
            "originalArchiveSHA256":registration["archiveSHA256"],"verifiedCounts":counts,
            "limitations":["Historical archive not downloaded by this operation",
                           "Recorded source inventories verified, not a proof of all transitive imports or environment reproducibility"],
            "published":False}

def first_registration(registration, assembly, component_refs, original, derivative):
    """Format of the first registered Frost: one list for each kind of input."""
    require(registration["producerInputs"]==assembly["producerInputs"] and
            registration["componentInputs"]==assembly["componentInputs"],"Producer receipt mismatch")
    components=registration["componentInputs"]
    require(all(row["applied"] is True and row["path"] in component_refs and
                row["sha256"]==component_refs[row["path"]]["sha256"] for row in components),
            "Component not bound to stage dependency")
    return {
        "assemblyTools":verify_rows(registration["assemblyTools"],ASSEMBLY_TOOLS,original),
        "derivativeTools":verify_rows(registration["derivativeTools"],DERIVATIVE_TOOLS,derivative),
        "producerFiles":verify_rows(registration["producerInputs"],python_inventory(original,PRODUCER),original),
        "groomReviewFiles":verify_rows(assembly["visualReview"]["renderInputs"],python_inventory(original,GROOM),original),
        "components":verify_rows(components,set(component_refs),original,components=True),
    }

def successor(registration, assembly, component_refs, original, reader=read, inventory=python_inventory):
    """Format since FR2-01: one list with every input of the assembly commit. It
    must hold what the assembly receipt names, with the same hashes, and the
    whole producer folder."""
    rows=registration["historicalInputs"]
    listed={row["path"]:row["sha256"] for row in rows}
    components=assembly["componentInputs"]
    require(all(row["applied"] is True and row["path"] in component_refs for row in components),
            "Component not bound to stage dependency")
    named=components+assembly["producerInputs"]+assembly["visualReview"]["renderInputs"]
    require(all(listed.get(row["path"])==row["sha256"] for row in named),"Producer receipt mismatch")
    require(all(listed.get(path)==ref["sha256"] for path,ref in component_refs.items()),
            "Stage dependency missing from historical inputs")
    require({row["path"] for row in assembly["producerInputs"]}==inventory(original,PRODUCER) and
            {row["path"] for row in assembly["visualReview"]["renderInputs"]}==inventory(original,GROOM),
            "Incomplete provenance inventory")
    tools={PREFIX+"factory/"+name for name in ("pb11_assemble.py","pb11_qualify_assembly.py",
           "pb11_compatibility.cjs","derive_lods.cjs")} | {PREFIX+"game/package-lock.json"}
    expected=tools|{row["path"] for row in named}|set(component_refs)
    return {"historicalInputs":verify_rows(rows,expected,original,reader),"components":len(components)}

def write(path, result):
    with path.open("x") as stream:
        json.dump(result,stream,indent=2,allow_nan=False)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input",required=True,type=Path)
    parser.add_argument("--blender",required=True,type=Path)
    args=parser.parse_args()
    folder=args.input.resolve()
    require(not folder.is_relative_to(ROOT),"External input required")
    identity=json.loads((folder/"identity.json").read_text())
    require(git("rev-parse","HEAD").decode().strip()==identity["trustedCommit"],"Trusted checkout mismatch")
    revision=identity["candidateRevision"]
    require(hexvalue(revision,64),"Invalid candidate revision")
    write(folder/"historical-provenance.json",historical(identity))
    candidate=folder/revision
    files={}
    for name in ("master.blend","model.glb","candidate.json"):
        p=candidate/name
        require(p.is_file() and p.resolve()==p and 0<p.stat().st_size<=50*1024*1024,"Unsafe candidate input")
        files[name]=p.read_bytes()
    require(sha(files["master.blend"])==identity["source"]["sha256"] and
            sha(files["model.glb"])==identity["runtime"]["sha256"] and
            sha(files["candidate.json"])==identity["candidate"]["sha256"],"Materialized bytes changed")
    descriptor=json.loads(files["candidate.json"])
    require(descriptor["id"]=="polar-bear-cub" and descriptor["revision"]==revision,"Candidate identity mismatch")
    sys.path.insert(0,str(FACTORY))
    import source_verify
    import runtime_preview
    spec=next(s for s in json.loads((FACTORY/"manifest.json").read_text())["assets"] if s["id"]=="polar-bear-cub")
    runtime_preview.validate_snapshot(files,descriptor,spec)
    result=source_verify.verify(args.blender.resolve(),spec,descriptor,files)
    require(result["sourceVerified"] is True and result["exactReexport"] is True and
            result["runtimeSHA256"]==identity["runtime"]["sha256"],"Source verification incomplete")
    require(all(sha((candidate/name).read_bytes())==sha(data) for name,data in files.items()),"Original input changed")
    write(folder/"source-qualification.json",{"classification":"offline-source-qualification",
        "identity":identity,"technicalEvidence":result,"artisticAcceptance":False,
        "runtimeAcceptance":False,"published":False})

if __name__=="__main__":
    main()
