#!/usr/bin/env python3
"""Lossless character-cell assembly; never publishes or approves artwork."""
import argparse
import hashlib
import io
import json
import re
import shutil
import tempfile
from pathlib import Path
from PIL import Image, __version__ as pillow_version
from validate import check

ROOT = Path(__file__).resolve().parents[1]
GROUPS = {"idle": ["idle"], "walk": [f"walk{i}" for i in range(6)],
          "tense": ["tense"], "alert": ["alert0", "alert1"], "cheer": ["cheer"],
          "jump": ["jump"], "swim": ["swim0", "swim1"], "sink": ["sink"], "dive": ["dive"]}

def sha(data):
    return hashlib.sha256(data).hexdigest()

def git_blob(data):
    return hashlib.sha1(f"blob {len(data)}\0".encode() + data).hexdigest()

def require(condition, message):
    if not condition:
        raise ValueError(message)

def unique_object(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, f"Duplicate JSON key: {key}")
        result[key] = value
    return result

def keys(obj, expected, label):
    require(isinstance(obj, dict) and set(obj) == set(expected), f"Invalid {label} keys")

def ints(value, length, label):
    require(isinstance(value, list) and len(value) == length
            and all(type(x) is int for x in value), f"Invalid {label}")
    return tuple(value)

def nonempty(value, label):
    require(isinstance(value, str) and bool(value.strip()), f"Missing {label}")

def source_bytes(workspace, entry):
    nonempty(entry["path"], "source path")
    path = Path(entry["path"])
    require(not path.is_absolute() and ".." not in path.parts, "Source must be workspace-relative")
    current = workspace
    for part in path.parts:
        current = current / part
        require(not current.is_symlink(), f"Symlink source: {path}")
    require(current.is_file(), f"Not a regular source file: {path}")
    data = current.read_bytes()
    require(sha(data) == entry["sha256"], f"Source hash mismatch: {path}")
    return data

def png(data, label):
    with Image.open(io.BytesIO(data)) as im:
        require(im.format == "PNG" and im.mode == "RGBA" and not getattr(im, "is_animated", False),
                f"{label}: expected single-frame RGBA PNG")
        im.load()
        return im.copy()

def bounds(image, spec, i):
    w, h = image.size
    cols, rows = spec["columns"], spec["rows"]
    x, y = i % cols, i // cols
    return (x*w//cols, y*h//rows, (x+1)*w//cols, (y+1)*h//rows)

def digest(im):
    return sha(str(im.size).encode() + im.tobytes())

def visible_digest(im):
    crop = im.crop(im.getchannel("A").getbbox())
    clean = Image.new("RGBA", crop.size)
    clean.alpha_composite(crop)
    return digest(clean)

def anchor_names(name):
    if name.startswith("swim"):
        return {"body_center", "waterline"}
    if name in ("sink", "dive"):
        return {"body_center", "pivot"}
    if name == "jump":
        return {"body_center", "standing_reference"}
    return {"body_center", "foot_contact"}

def pack(source, entry, name, size, margin):
    w, h = source.size
    x, y = ints(entry["offset"], 2, "offset")
    require(x >= 0 and y >= 0 and x+w <= size[0] and y+h <= size[1],
            f"{name}: source canvas does not fit cell")
    bbox = source.getchannel("A").getbbox()
    require(bbox is not None, f"{name}: empty source")
    l,t,r,b = bbox
    require(min(l,t,w-r,h-b) >= 1, f"{name}: source foreground touches edge")
    require(min(x+l,y+t,size[0]-x-r,size[1]-y-b) >= margin,
            f"{name}: insufficient packed margin")
    anchors = entry["anchors"]
    keys(anchors, anchor_names(name), f"{name} anchors")
    packed = {}
    for key, value in anchors.items():
        ax, ay = ints(value, 2, f"{name} {key}")
        require(0 <= ax < w and 0 <= ay < h, f"{name}: anchor outside source")
        packed[key] = {"source": [ax,ay], "cell": [ax+x,ay+y]}
    result = Image.new("RGBA", size)
    result.paste(source, (x,y))  # deliberately no mask; preserve edge RGBA exactly
    return result, packed

def assemble(plan_path, out, *, dry_run=False, manifest_path=ROOT/"manifest.json"):
    plan_path, out = Path(plan_path), Path(out)
    require(not plan_path.is_symlink(), "Plan must not be a symlink")
    workspace = plan_path.parent.resolve()
    out = out.absolute()
    # Do not publish into any existing repository path or replace an existing output.
    require(out.parent.is_dir() and out.parent.resolve() == out.parent,
            "Output parent must exist and be a resolved directory")
    require(not out.exists() and not out.is_symlink(), "Output directory already exists")
    require(not out.is_relative_to(ROOT.resolve()), "Output must be outside repository")
    plan = json.loads(plan_path.read_text(), object_pairs_hook=unique_object)
    keys(plan, {"role","base_commit","manifest_sha256","reference","scale_note",
                "baseline","cell_size","frames"}, "plan")
    require(isinstance(plan["base_commit"], str) and
            re.fullmatch(r"[0-9a-f]{40}", plan["base_commit"]), "Invalid base commit")
    nonempty(plan["scale_note"], "scale note")
    raw_manifest = manifest_path.read_bytes()
    require(sha(raw_manifest) == plan["manifest_sha256"], "Manifest hash mismatch")
    manifest = json.loads(raw_manifest, object_pairs_hook=unique_object)
    role = plan["role"]
    require(isinstance(role,str) and re.fullmatch(r"[a-z][a-z-]*",role), "Invalid role")
    names = {s:f"characters/{role}-{s}.png" for s in ("a","b")}
    require(all(p in manifest["sheets"] for p in names.values()), "Unknown role")
    specs = {s:manifest["sheets"][p] for s,p in names.items()}
    ordered = [f for s in ("a","b") for f in specs[s]["frames"]]
    require(len(ordered) == 16 and set(ordered) == {f for fs in GROUPS.values() for f in fs},
            "Unsupported character manifest")
    reference = plan["reference"]
    keys(reference, {"path","sha256","approval"}, "reference")
    nonempty(reference["approval"], "owner approval reference")
    png(source_bytes(workspace, reference), "reference")
    frames = plan["frames"]
    require(isinstance(frames,dict) and bool(frames) and set(frames) <= set(ordered),
            "Missing or noncanonical replacement frames")
    baseline = plan["baseline"]
    sheets, baseline_meta = {}, {}
    if baseline is None:
        require(set(frames) == set(ordered), "Complete generation requires all sixteen frames")
        cw,ch = ints(plan["cell_size"], 2, "cell size")
        require(cw > 0 and ch > 0, "Invalid cell size")
        for s,spec in specs.items():
            sheets[s] = Image.new("RGBA", (cw*spec["columns"],ch*spec["rows"]))
    else:
        keys(baseline, {"a","b"}, "baseline")
        require(plan["cell_size"] is None, "Baseline repair must preserve cell geometry")
        for s in ("a","b"):
            keys(baseline[s], {"path","sha256"}, "baseline entry")
            data = source_bytes(workspace, baseline[s])
            sheets[s] = png(data, f"baseline {s}")
            baseline_meta[s] = {**baseline[s],"git_blob_sha1":git_blob(data)}
    seen_sources, seen_visible, records = set(), {}, {}
    margin = manifest["minimum_clear_margin_px"]
    for s,spec in specs.items():
        for i,name in enumerate(spec["frames"]):
            sheet = sheets[s]
            box = bounds(sheet,spec,i)
            previous = sheet.crop(box)
            record = {"sheet":names[s],"cell":list(box),"replaced":name in frames,
                      "anchors":None,"previous_pixel_sha256":digest(previous) if baseline else None}
            if name in frames:
                entry = frames[name]
                keys(entry, {"path","sha256","offset","anchors"}, f"frame {name}")
                data = source_bytes(workspace, entry)
                require(sha(data) not in seen_sources, f"{name}: duplicate source bytes")
                seen_sources.add(sha(data))
                cell, anchors = pack(png(data,name),entry,name,previous.size,margin)
                sheet.paste(cell,box[:2])
                record.update(source=entry["path"],source_sha256=sha(data),
                              offset=entry["offset"],anchors=anchors)
            else:
                cell = previous
            require(cell.getchannel("A").getbbox() is not None, f"{name}: empty cell")
            fingerprint = visible_digest(cell)
            require(fingerprint not in seen_visible,
                    f"{name}: visible duplicate of {seen_visible.get(fingerprint)}")
            seen_visible[fingerprint] = name
            record.update(pixel_sha256=digest(cell),alpha_bbox=list(cell.getchannel("A").getbbox()))
            records[name] = record
    # Stage complete pair and receipt in a sibling temporary directory. No partial output.
    stage = Path(tempfile.mkdtemp(prefix=".assembly-",dir=out.parent))
    try:
        outputs = {}
        for s,spec in specs.items():
            path = stage / Path(names[s]).name
            sheets[s].save(path, format="PNG", compress_level=9, optimize=False)
            errors,_ = check(path,spec,manifest)
            require(not errors, f"{s}: canonical validation failed: {errors}")
            data = path.read_bytes()
            decoded = png(data,s)
            for i,name in enumerate(spec["frames"]):
                require(digest(decoded.crop(bounds(decoded,spec,i))) == records[name]["pixel_sha256"],
                        f"{name}: encoded readback mismatch")
            outputs[names[s]] = {"sha256":sha(data),"git_blob_sha1":git_blob(data),
                                 "bytes":len(data),"size":list(decoded.size)}
        receipt = {"schema":1,"role":role,"base_commit":plan["base_commit"],
                   "manifest_sha256":sha(raw_manifest),"reference":reference,
                   "scale_note":plan["scale_note"],"baseline":baseline_meta,
                   "pillow_version":pillow_version,"frames":records,"outputs":outputs,
                   "review_groups":[g for g,fs in GROUPS.items() if set(fs)&set(frames)],
                   "acceptance":"structural only; independent exact-pair artistic and runtime review required",
                   "limitations":"Reference approval and base revision are declared, not independently authenticated; semantic anchors are supplied, not inferred; opacity/halo/artistic review remains manual."}
        (stage/"assembly.json").write_text(json.dumps(receipt,sort_keys=True,indent=2)+"\n")
        if not dry_run:
            require(not out.exists() and not out.is_symlink(), "Output appeared during assembly")
            stage.rename(out)
        return receipt
    finally:
        if stage.exists():
            shutil.rmtree(stage)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--plan",required=True,type=Path)
    parser.add_argument("--out",required=True,type=Path)
    parser.add_argument("--dry-run",action="store_true")
    args = parser.parse_args()
    try:
        receipt = assemble(args.plan,args.out,dry_run=args.dry_run)
    except (ValueError,OSError,KeyError,TypeError) as exc:
        parser.exit(1,f"Assembly rejected: {exc}\n")
    print(json.dumps(receipt,sort_keys=True,indent=2))

if __name__ == "__main__":
    main()
