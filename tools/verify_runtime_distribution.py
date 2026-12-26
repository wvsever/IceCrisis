#!/usr/bin/env python3
"""Verify a pinned runtime distribution for integration only; never authorize deployment."""
import argparse
import hashlib
import io
import json
import re
import stat
from pathlib import Path, PurePosixPath
from zipfile import ZipFile, ZIP_STORED, BadZipFile
from PIL import Image

MAX_INDEX = 1024 * 1024
MAX_MANIFEST = 4 * 1024 * 1024
MAX_ARCHIVE = 128 * 1024 * 1024


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, "Duplicate JSON key: " + key)
        result[key] = value
    return result


def parse(raw):
    return json.loads(raw, object_pairs_hook=unique_object)


def bounded(path, limit):
    with path.open("rb") as f:
        raw = f.read(limit + 1)
    require(len(raw) <= limit, "File size limit exceeded: " + str(path))
    return raw


def grid_rect(w, h, cols, rows, i):
    c, r = i % cols, i // cols
    return [c*w//cols, r*h//rows, (c+1)*w//cols, (r+1)*h//rows]


def safe_sheet(name):
    p = PurePosixPath(name)
    return (len(p.parts) == 2 and p.parts[0] in {"characters","environment","ui"}
            and p.as_posix() == name and p.suffix == ".png"
            and re.fullmatch(r"[a-z0-9][a-z0-9-]*\.png", p.name))


def verify(index_path, archive_path, canonical_path, policy_path, head, index_sha,
           profile, codec, allow_partial=False, allow_review=False):
    require(bool(re.fullmatch(r"[0-9a-f]{40}",head)) and
            bool(re.fullmatch(r"[0-9a-f]{64}",index_sha)), "Full trusted pins required")
    require(codec in {"png","webp"}, "Unsupported codec")
    raw = bounded(index_path, MAX_INDEX)
    require(digest(raw) == index_sha, "Distribution index SHA-256 mismatch")
    index = parse(raw)
    require(index["schema_version"] == 1 and index["source_commit"] == head,
            "Distribution revision mismatch")
    require(index["deployment_authorized"] is False, "Unexpected deployment authorization")
    channel, mode = index["channel"], index["source_mode"]
    require(channel in {"main","review"} and mode in {"final-only","candidate-preview"},
            "Invalid channel or source mode")
    require(channel != "review" or allow_review, "Review snapshots require explicit opt-in")
    require(channel != "main" or mode == "final-only", "Main cannot contain candidates")
    canonical_raw = bounded(canonical_path, MAX_MANIFEST)
    policy_raw = bounded(policy_path, MAX_INDEX)
    require(digest(canonical_raw) == index["master_manifest_sha256"] and
            digest(policy_raw) == index["policy_sha256"], "Canonical manifest or policy pin mismatch")
    canonical, policy = parse(canonical_raw)["sheets"], parse(policy_raw)["profiles"]
    require(all(safe_sheet(n) for n in canonical), "Invalid canonical sheet path")
    missing = set(index["missing"])
    require(missing <= set(canonical) and len(missing) == len(index["missing"]),
            "Invalid missing inventory")
    present = set(canonical) - missing
    require(bool(present) and index["complete"] is (not missing), "Invalid completeness")
    require(not missing or allow_partial, "Incomplete collection requires explicit opt-in")
    tier = ("review-preview" if channel == "review" else
            "partial-final-preview" if missing else "complete-final-integration-preview")
    require(index["tier"] == tier, "Distribution tier mismatch")
    rules = policy[profile]
    packages = [p for p in index["packages"] if p["profile"] == profile and p["format"] == codec]
    require(len(packages) == 1 and packages[0]["available"] is True, "Requested package unavailable or ambiguous")
    record = packages[0]
    expected_name = f"icecrisis-{head}-{profile}-{codec}.zip"
    require(record["path"] == expected_name and archive_path.name == expected_name, "Package name mismatch")
    archive_raw = bounded(archive_path, min(MAX_ARCHIVE, rules["max_total_bytes"] + MAX_MANIFEST + 65536))
    require(len(archive_raw) == record["bytes"] and digest(archive_raw) == record["sha256"],
            "Package SHA-256 or size mismatch")
    expected = {PurePosixPath(n).with_suffix("."+codec).as_posix() for n in present}
    with ZipFile(io.BytesIO(archive_raw)) as z:
        infos = z.infolist()
        names = [i.filename for i in infos]
        require(len(names) == len(set(names)) and set(names) == expected | {"runtime-manifest.json"},
                "Unexpected, missing or duplicate ZIP members")
        for i in infos:
            require(i.compress_type == ZIP_STORED and not (i.flag_bits & 1)
                    and stat.S_ISREG(i.external_attr >> 16), "Unsupported ZIP member type")
            require(i.file_size <= (MAX_MANIFEST if i.filename == "runtime-manifest.json"
                                    else rules["max_sheet_bytes"]), "ZIP member exceeds limit")
        manifest = parse(z.read("runtime-manifest.json"))
        for k,v in index.items():
            if k != "packages":
                require(manifest.get(k) == v, "Manifest/index mismatch: " + k)
        require(manifest["profile"] == profile and manifest["format"] == codec,
                "Package profile/format mismatch")
        require(set(manifest["sheets"]) == present, "Package sheet inventory mismatch")
        encoded = rgba = 0
        for name, sheet in manifest["sheets"].items():
            spec = canonical[name]
            dest = PurePosixPath(name).with_suffix("."+codec).as_posix()
            file = sheet["file"]
            require(file["path"] == dest, "Invalid sheet filename")
            expected_sources = {"assets/"+name} if mode == "final-only" else {"assets/"+name,"candidates/"+name}
            require(sheet["source_path"] in expected_sources, "Invalid sheet source")
            require(bool(re.fullmatch(r"[0-9a-f]{64}",sheet["source_sha256"])), "Invalid source hash")
            w,h = sheet["dimensions"]
            sw,sh = sheet["source_dimensions"]
            cols,rows = spec["columns"],spec["rows"]
            capw,caph = rules["limits"][name.split("/")[0]]
            require(all(type(v) is int and v > 0 for v in (w,h,sw,sh,cols,rows))
                    and w <= min(sw,capw) and h <= min(sh,caph)
                    and w % cols == 0 and h % rows == 0, "Invalid sheet dimensions")
            require(sheet["grid"] == [cols,rows] and sheet["rgba_bytes"] == w*h*4,
                    "Invalid grid or decoded budget")
            require(len(sheet["frames"]) == len(spec["frames"]), "Frame count mismatch")
            for i,(frame,label) in enumerate(zip(sheet["frames"],spec["frames"])):
                require(frame["index"] == i and frame["name"] == label
                        and frame["rect"] == grid_rect(w,h,cols,rows,i), "Frame mapping mismatch")
                if label is not None:
                    require(frame["source_rect"] == grid_rect(sw,sh,cols,rows,i), "Source frame mismatch")
                    x1,y1,x2,y2 = frame["alpha_bounds"]
                    require(0 <= x1 < x2 <= w//cols and 0 <= y1 < y2 <= h//rows,
                            "Alpha bounds outside cell")
            data = z.read(dest)
            require(len(data) == file["bytes"] and digest(data) == file["sha256"],
                    "Sheet SHA-256 or size mismatch")
            with Image.open(io.BytesIO(data)) as im:
                require(im.format == codec.upper() and im.size == (w,h) and im.mode == "RGBA",
                        "Image metadata mismatch")
                im.load()
            encoded += len(data)
            rgba += w*h*4
        require(encoded == manifest["encoded_bytes"] == record["encoded_bytes"]
                and rgba == manifest["rgba_bytes"] == record["rgba_bytes"],
                "Package totals mismatch")
        require(encoded <= rules["max_total_bytes"] and rgba <= rules["max_total_rgba_bytes"],
                "Package budget exceeded")
    return {"source_commit":head,"index_sha256":index_sha,"archive_sha256":record["sha256"],
            "profile":profile,"format":codec,"tier":tier,"complete":not missing,
            "missing":sorted(missing),"sheets":len(present),"encoded_bytes":encoded,
            "rgba_bytes":rgba,"deployment_authorized":False,"verified":True}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    for name in ("index","archive","canonical","policy"):
        p.add_argument("--"+name,type=Path,required=True)
    for name in ("expected-head","expected-index-sha256","profile"):
        p.add_argument("--"+name,required=True)
    p.add_argument("--format",choices=["png","webp"],required=True)
    p.add_argument("--allow-partial",action="store_true")
    p.add_argument("--allow-review",action="store_true")
    a = p.parse_args()
    try:
        result = verify(a.index,a.archive,a.canonical,a.policy,a.expected_head,
                        a.expected_index_sha256,a.profile,a.format,a.allow_partial,a.allow_review)
    except (OSError,ValueError,KeyError,TypeError,BadZipFile) as exc:
        p.exit(1,f"Verification failed: {exc}\n")
    print(json.dumps(result,sort_keys=True))


if __name__ == "__main__":
    main()
