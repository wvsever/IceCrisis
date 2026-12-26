#!/usr/bin/env python3
"""Package verified runtime derivatives; never authorize game deployment."""
import argparse
import hashlib
import json
import re
import subprocess
from pathlib import Path, PurePosixPath
from zipfile import ZipFile, ZipInfo, ZIP_STORED

from PIL import Image
from optimize_artwork import safe_path, target_size

ROOT = Path(__file__).resolve().parents[1]
FORMATS = {"png", "webp"}


def sha(data):
    return hashlib.sha256(data).hexdigest()


def json_bytes(value):
    return (json.dumps(value, sort_keys=True, indent=2) + "\n").encode()


def require(condition, message):
    if not condition:
        raise ValueError(message)


def regular(root, relative):
    p = PurePosixPath(relative)
    require(not p.is_absolute() and p.as_posix() == relative and ".." not in p.parts
            and "\\" not in relative, "Unsafe path: " + relative)
    path = root / relative
    require(path.is_file() and path.resolve() == path, "Missing or nonregular file: " + relative)
    return path


def write_zip(path, files):
    # Fixed timestamps, ordering, permissions; image codecs are already compressed.
    with ZipFile(path, "x", compression=ZIP_STORED) as archive:
        for name, data in sorted(files.items()):
            info = ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data, compress_type=ZIP_STORED)
    with ZipFile(path) as archive:
        require(archive.namelist() == sorted(files), "Archive member mismatch")
        require(archive.testzip() is None, "Archive CRC failure")
        for name, data in files.items():
            require(archive.read(name) == data, "Archive readback mismatch: " + name)
    return {"path": path.name, "bytes": path.stat().st_size, "sha256": sha(path.read_bytes())}


def package(root, generated, out, head, channel):
    root, generated, out = root.resolve(), generated.resolve(), out.resolve()
    require(root not in out.parents and out != root and generated not in out.parents
            and out != generated and out not in generated.parents, "Output must be isolated")
    actual = subprocess.check_output(["git","-C",str(root),"rev-parse","HEAD"]).decode().strip()
    require(actual == head and bool(re.fullmatch(r"[0-9a-f]{40}", head)), "Wrong checkout")
    require(not subprocess.check_output(["git","-C",str(root),"status","--porcelain","--untracked-files=all",
                                        "--","assets","candidates","manifest.json","runtime-profiles.json"]),
            "Artwork inputs differ from committed head")
    master = regular(root,"manifest.json").read_bytes()
    policy_bytes = regular(root,"runtime-profiles.json").read_bytes()
    canonical, policy = json.loads(master), json.loads(policy_bytes)
    report_bytes = regular(generated,"runtime-manifest.json").read_bytes()
    report = json.loads(report_bytes)
    require(report["schema_version"] == 1 and report["source_commit"] == head
            and report["master_manifest_sha256"] == sha(master)
            and report["policy_sha256"] == sha(policy_bytes), "Provenance mismatch")
    require(report["errors"] == [] and report["distribution_eligible"] is False,
            "Optimization failed or unexpected authorization")
    mode = report["source_mode"]
    require(mode in {"final-only","candidate-preview"}, "Unknown source mode")
    require(channel in {"main","review"}, "Unknown channel")
    require(channel != "main" or mode == "final-only", "Candidates forbidden in main distribution")
    expected = set(canonical["sheets"])
    require(all(safe_path(n) for n in expected), "Unsafe canonical path")
    missing = set(report["missing"])
    require(missing <= expected and len(missing) == len(report["missing"]), "Invalid missing list")
    present = expected - missing
    require(bool(present) and report["complete"] is (not missing), "Invalid completeness")
    require(set(report["profiles"]) == set(policy["profiles"]), "Profile mismatch")
    for name in expected:
        folders = ("assets",) if mode == "final-only" else ("candidates","assets")
        available = next((f+"/"+name for f in folders if (root/f/name).is_file()), None)
        require((name in present) == bool(available), "Missing inventory mismatch: "+name)
    tier = ("complete-final-integration-preview" if channel == "main" and not missing
            else "partial-final-preview" if channel == "main" else "review-preview")
    index = {"schema_version":1,"source_commit":head,"channel":channel,"tier":tier,
             "source_mode":mode,"complete":not missing,"missing":sorted(missing),
             "deployment_authorized":False,"optimizer_manifest_sha256":sha(report_bytes),
             "master_manifest_sha256":sha(master),"policy_sha256":sha(policy_bytes),"packages":[]}
    out.mkdir(parents=True, exist_ok=False)
    for profile, pr in sorted(report["profiles"].items()):
        require(bool(re.fullmatch(r"[a-z0-9-]+",profile)), "Unsafe profile")
        rules = policy["profiles"][profile]
        require(set(pr["sheets"]) == present, "Incomplete profile "+profile)
        require(pr["limits"] == rules["limits"], "Profile cap mismatch")
        sources = {}
        for name, record in sorted(pr["sheets"].items()):
            spec = canonical["sheets"][name]
            folders = ("assets",) if mode == "final-only" else ("candidates","assets")
            expected_source = next(f+"/"+name for f in folders if (root/f/name).is_file())
            require(record["source_path"] == expected_source, "Source mismatch: "+name)
            source = regular(root,expected_source)
            require(sha(source.read_bytes()) == record["source_sha256"], "Source hash mismatch: "+name)
            with Image.open(source) as im:
                require(list(im.size) == record["source_dimensions"], "Source dimensions mismatch")
                size = target_size(im.size,spec,rules["limits"][name.split("/")[0]])
            require(list(size) == record["dimensions"] and record["rgba_bytes"] == size[0]*size[1]*4,
                    "Output dimensions mismatch: "+name)
            require(record["grid"] == [spec["columns"],spec["rows"]]
                    and [f["name"] for f in record["frames"]] == spec["frames"], "Frame mapping mismatch")
            require(set(record["formats"]) == FORMATS, "Format mismatch")
            sources[name] = record
        for codec in sorted(FORMATS):
            files, sheets = {}, {}
            total_bytes = total_rgba = 0
            violations = []
            for name, record in sources.items():
                dest = PurePosixPath(name).with_suffix("."+codec).as_posix()
                expected_path = profile+"/"+dest
                data = record["formats"][codec]
                require(data["path"] == expected_path, "Derivative path mismatch")
                path = regular(generated,expected_path)
                raw = path.read_bytes()
                require(len(raw) == data["bytes"] and sha(raw) == data["sha256"],
                        "Derivative hash mismatch: "+expected_path)
                with Image.open(path) as im:
                    im.load()
                    require(im.format == codec.upper() and list(im.size) == record["dimensions"]
                            and im.mode == "RGBA", "Derivative decode mismatch: "+expected_path)
                files[dest] = raw
                sheets[name] = {k:v for k,v in record.items() if k != "formats"}
                sheets[name]["file"] = {"path":dest,"bytes":len(raw),"sha256":data["sha256"]}
                sheets[name].pop("preferred_format",None)
                total_bytes += len(raw)
                total_rgba += record["rgba_bytes"]
                if len(raw) > rules["max_sheet_bytes"]:
                    violations.append(name+": sheet encoded budget exceeded")
            if total_bytes > rules["max_total_bytes"]:
                violations.append("Total encoded budget exceeded")
            if total_rgba > rules["max_total_rgba_bytes"]:
                violations.append("Total decoded budget exceeded")
            # A larger fallback must not masquerade as an in-budget runtime package.
            if violations:
                index["packages"].append({"profile":profile,"format":codec,"available":False,
                                           "violations":violations})
                continue
            bundle = {k:v for k,v in index.items() if k != "packages"}
            bundle.update(profile=profile,format=codec,sheets=sheets,
                          encoded_bytes=total_bytes,rgba_bytes=total_rgba,
                          runtime_contract=report["runtime_contract"],
                          pillow_version=report["pillow_version"],webp_version=report["webp_version"])
            files["runtime-manifest.json"] = json_bytes(bundle)
            name = f"icecrisis-{head}-{profile}-{codec}.zip"
            receipt = write_zip(out/name,files)
            index["packages"].append({"profile":profile,"format":codec,"available":True,
                                      "encoded_bytes":total_bytes,"rgba_bytes":total_rgba,**receipt})
        require(any(p["profile"] == profile and p["available"] for p in index["packages"]),
                "No in-budget package for "+profile)
    (out/"distribution-index.json").write_bytes(json_bytes(index))
    print(json.dumps({k:v for k,v in index.items() if k != "packages"},indent=2))
    print(json.dumps(index["packages"],indent=2))
    return index


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root",type=Path,default=ROOT)
    p.add_argument("--generated",type=Path,required=True)
    p.add_argument("--out",type=Path,required=True)
    p.add_argument("--expected-head",required=True)
    p.add_argument("--channel",choices=["main","review"],required=True)
    args = p.parse_args()
    try:
        package(args.root,args.generated,args.out,args.expected_head,args.channel)
    except (OSError,ValueError,KeyError,subprocess.CalledProcessError) as exc:
        p.exit(1,f"Packaging failed: {exc}\n")


if __name__ == "__main__":
    main()
