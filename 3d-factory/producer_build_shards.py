"""Assemble exact-head producer build shards without cross-run cache trust.

The existing producer validates each generated candidate. Assembly checks
complete disjoint manifest coverage, report identities, exact file bytes,
descriptor-bound hashes, and rebuilds the canonical production report.
Subsequent source and scene reviews still independently validate the bytes.
"""
import argparse
import hashlib
import json
import math
from pathlib import Path
import re
import shutil
import subprocess
import time

from produce import MANIFEST, SPECS, REPOSITORY

# Long jobs first. Group 0 also runs the producer unit tests. Based on
# observed per-asset durations in run 52172670970, not a performance promise.
GROUPS = {
    "0": ("snow", "wet-surface", "polar-bear-cub", "arctic-fish", "game-hud", "ice-floe-c"),
    "1": ("ice", "polar-bear-young", "ice-floe-a", "ice-floe-b", "ice-floe-d", "ice-floe-e", "fur", "water", "foam",
          "iceberg", "arctic-ambience", "splash", "gameplay-effects", "snow-particles"),
}
FLAGS = ("published", "artisticAcceptance", "runtimeAcceptance", "releaseReady")
HEX = re.compile(r"[0-9a-f]{64}")
HEAD = re.compile(r"[0-9a-f]{40}")
NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,127}")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024*1024), b""):
            h.update(chunk)
    return h.hexdigest()


def assignments(group):
    all_assets = GROUPS["0"] + GROUPS["1"]
    require(len(all_assets) == len(set(all_assets)) == len(SPECS)
            and set(all_assets) == set(SPECS), "Update audited producer partition for changed inventory")
    require(group in ("0", "1", "all"), "Invalid build group")
    return all_assets if group == "all" else GROUPS[group]


def totals(rows):
    models = [r for r in rows if r["kind"] == "model"]
    return {"triangles": sum(r["triangles"] for r in models),
            "drawCalls": sum(r["drawCalls"] for r in models),
            "runtimeBytes": sum(r["runtimeBytes"] for r in rows),
            "provisionalPayloadBudgetBytes": MANIFEST["budgets"]["desktop"]["initialPayloadBytes"]}


def report_for(rows):
    return {"schemaVersion": 1, "assets": rows, "failures": {},
            "notProduced": [a for a in SPECS if a not in {r["id"] for r in rows}],
            "selection": {r["id"]: r["revision"] for r in rows},
            "totals": totals(rows), **{k: False for k in FLAGS}}


def files_in(root):
    require(root.is_dir() and not root.is_symlink(), "Invalid artifact root")
    entries = {}
    for p in root.rglob("*"):
        require(not p.is_symlink() and (p.is_file() or p.is_dir()), "Unsafe artifact entry")
        if p.is_file():
            entries[p.relative_to(root).as_posix()] = p
    return entries


def inspect(root, group, sealed):
    expected = set(assignments(group))
    entries = files_in(root)
    raw = json.loads((root/"production.json").read_text())
    rows = raw["assets"]
    require(type(raw["schemaVersion"]) is int and raw["schemaVersion"] == 1
            and isinstance(rows,list) and len(rows) == len(expected)
            and {r["id"] for r in rows} == expected
            and raw == report_for(rows)
            and all(raw[k] is False for k in FLAGS), "Incomplete or inconsistent shard report")
    paths = {"production.json"}
    if sealed:
        paths.add("build-shard.json")
    hashes = {"production.json": digest(root/"production.json")}
    for row in rows:
        asset = row["id"]
        spec = SPECS[asset]
        revision = row["revision"]
        require(isinstance(revision,str) and HEX.fullmatch(revision), "Invalid revision")
        require(row["kind"] == spec["kind"] and row["structuralValidation"] is True,
                "Invalid canonical validation row")
        require(type(row["runtimeBytes"]) is int and row["runtimeBytes"] > 0
                and type(row["elapsedSeconds"]) in (int,float) and math.isfinite(row["elapsedSeconds"])
                and row["elapsedSeconds"] >= 0, "Invalid production measurement")
        if spec["kind"] == "model":
            require(row["masterReproducesRuntime"] is True and
                    all(type(row[k]) is int and row[k] > 0 for k in ("triangles","drawCalls","textureBytes")),
                    "Missing model reproduction or metrics")
        rel = f'candidates/{spec["category"]}/{asset}/{revision}'
        require(row["path"] == rel, "Candidate path mismatch")
        desc_path = rel+"/candidate.json"
        desc = json.loads(entries[desc_path].read_text())
        require(desc["id"] == asset and desc["revision"] == revision, "Candidate descriptor identity mismatch")
        paths.add(desc_path)
        hashes[desc_path] = digest(entries[desc_path])
        if spec["kind"] == "model":
            pairs = [desc]
        else:
            pairs = desc["files"]
            require(len(pairs) == len(spec["roles"]) and {p["role"] for p in pairs} == set(spec["roles"]),
                    "Candidate role mismatch")
        runtime_bytes = 0
        for pair in pairs:
            for role in ("runtime","source"):
                item = pair[role]
                name = item["path"]
                require(isinstance(name,str) and NAME.fullmatch(name) and name not in (".",".."),
                        "Unsafe candidate file name")
                path = rel+"/"+name
                require(path not in paths and path in entries, "Duplicate or missing candidate file")
                paths.add(path)
                hashes[path] = digest(entries[path])
                require(hashes[path] == item["sha256"], "Candidate bytes disagree with descriptor")
                if role == "runtime":
                    runtime_bytes += entries[path].stat().st_size
        require(runtime_bytes == row["runtimeBytes"], "Runtime byte count mismatch")
    require(set(entries) == paths, "Unexpected artifact files")
    return rows, hashes


def seal(root, group, head):
    require(isinstance(head,str) and HEAD.fullmatch(head), "Invalid exact head")
    _, hashes = inspect(root, group, False)
    evidence = {"version":1,"head":head,"group":group,"files":hashes}
    with (root/"build-shard.json").open("x") as f:
        json.dump(evidence,f,sort_keys=True)


def assemble(root, out, mode, head):
    require(mode in ("split","all") and HEAD.fullmatch(head), "Invalid build mode or head")
    groups = ("0","1") if mode == "split" else ("all",)
    started = time.monotonic()
    require(not out.exists(), "Assembly output already exists")
    all_rows = {}
    copies = {}
    for group in groups:
        folder = root/("build-"+group)
        rows, hashes = inspect(folder,group,True)
        evidence = json.loads((folder/"build-shard.json").read_text())
        require(evidence == {"version":1,"head":head,"group":group,"files":hashes},
                "Stale, mixed or changed build evidence")
        for r in rows:
            require(r["id"] not in all_rows, "Duplicate asset across shards")
            all_rows[r["id"]] = r
        for p,h in hashes.items():
            if p != "production.json":
                require(p not in copies, "Duplicate shard output path")
                copies[p] = (folder/p,h)
    require(set(all_rows) == set(SPECS), "Incomplete assembled inventory")
    out.mkdir(parents=True)
    for path,(source,expected) in sorted(copies.items()):
        dest = out/path
        dest.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(source,dest)
        require(digest(dest) == expected, "Copied candidate hash mismatch")
    report = report_for([all_rows[a] for a in SPECS])
    (out/"production.json").write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps({"head":head,"buildGroups":list(groups),"assets":len(all_rows),
                      "assemblySeconds":time.monotonic()-started,"totals":report["totals"]}))
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command",required=True)
    listing = sub.add_parser("list")
    listing.add_argument("--group",required=True)
    sealing = sub.add_parser("seal")
    sealing.add_argument("--group",required=True)
    sealing.add_argument("--head",required=True)
    sealing.add_argument("--root",type=Path,required=True)
    combining = sub.add_parser("assemble")
    combining.add_argument("--mode",required=True)
    combining.add_argument("--head",required=True)
    combining.add_argument("--root",type=Path,required=True)
    combining.add_argument("--out",type=Path,required=True)
    args = parser.parse_args()
    if args.command == "list":
        print("\n".join(assignments(args.group)))
        return
    require(subprocess.check_output(["git","rev-parse","HEAD"],cwd=REPOSITORY,text=True).strip()==args.head,
            "Build evidence must bind exact checkout")
    require(not args.root.resolve().is_relative_to(REPOSITORY), "Artifact root must remain outside checkout")
    if args.command == "seal":
        seal(args.root,args.group,args.head)
    else:
        require(not args.out.resolve().is_relative_to(REPOSITORY), "Assembly output must remain outside checkout")
        assemble(args.root,args.out,args.mode,args.head)


if __name__ == "__main__":
    main()
