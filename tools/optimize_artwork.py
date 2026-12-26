#!/usr/bin/env python3
"""Build provisional runtime derivatives from immutable canonical PNG masters."""
import argparse
import hashlib
import json
import os
import re
import subprocess
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path, PurePosixPath

from PIL import Image, ImageChops, ImageStat, features, __version__ as pillow_version
from validate import check

ROOT = Path(__file__).resolve().parents[1]


def sha(data):
    return hashlib.sha256(data).hexdigest()


def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args])


def safe_path(name):
    p = PurePosixPath(name)
    return (len(p.parts) == 2 and p.parts[0] in {"characters", "environment", "ui"}
            and p.suffix == ".png" and p.as_posix() == name
            and all(part not in {".", ".."} for part in p.parts)
            and not p.is_absolute() and "\\" not in name)


def bounds(w, h, cols, rows, i):
    c, r = i % cols, i // cols
    return (c*w//cols, r*h//rows, (c+1)*w//cols, (r+1)*h//rows)


def canonical_rgba(im):
    # Hidden RGB under alpha zero is irrelevant, but can break exact codec comparisons.
    alpha = im.getchannel("A")
    mask = alpha.point(lambda a: 255 if a else 0)
    return Image.composite(im, Image.new("RGBA", im.size), mask)


def target_size(size, spec, limit):
    w, h = size
    cols, rows = spec["columns"], spec["rows"]
    # Preserve the master aspect ratio to within grid rounding; never upscale.
    # Use integer ratios: float multiplication can turn an exact 512 into
    # 511.99999999999994 and unnecessarily drop an entire grid column.
    numerator, denominator = 1, 1
    for cap, dimension in zip(limit, size):
        if cap * denominator < numerator * dimension:
            numerator, denominator = cap, dimension
    return (w*numerator//(denominator*cols)*cols,
            h*numerator//(denominator*rows)*rows)


def visible_bbox(im):
    return im.getchannel("A").point(lambda a: 255 if a >= 32 else 0).getbbox()


def composite(im, bg, size):
    # Resize premultiplied RGBA via Pillow, then composite at a representative size.
    im = im.resize(size, Image.Resampling.LANCZOS)
    out = Image.new("RGBA", size, (*bg, 255))
    out.alpha_composite(im)
    return out.convert("RGB")


def resize_sheet(source, spec, limit, display_height, backgrounds, max_mae):
    w, h = source.size
    cols, rows = spec["columns"], spec["rows"]
    tw, th = target_size(source.size, spec, limit)
    if tw < cols or th < rows:
        raise ValueError("Target too small for grid")
    result = Image.new("RGBA", (tw, th))
    records = []
    for i, name in enumerate(spec["frames"]):
        src_rect = bounds(w, h, cols, rows, i)
        dst_rect = bounds(tw, th, cols, rows, i)
        original = source.crop(src_rect)
        if name is None:
            if original.getchannel("A").getbbox():
                raise ValueError("Unused source cell is not transparent")
            records.append({"index": i, "name": None, "rect": dst_rect})
            continue
        dw, dh = dst_rect[2]-dst_rect[0], dst_rect[3]-dst_rect[1]
        if dw > original.width or dh > original.height:
            raise ValueError("Unexpected frame upscale")
        frame = canonical_rgba(original.resize((dw, dh), Image.Resampling.LANCZOS))
        alpha = frame.getchannel("A")
        bbox = alpha.getbbox()
        before, after = visible_bbox(original), visible_bbox(frame)
        if not bbox or not before or not after:
            raise ValueError(f"{name}: frame disappeared")
        margin = min(bbox[0], bbox[1], dw-bbox[2], dh-bbox[3])
        if margin < 1:
            raise ValueError(f"{name}: no transparent gutter after resizing")
        expected = [before[j]*((dw/original.width) if j%2==0 else (dh/original.height))
                    for j in range(4)]
        drift = max(abs(a-b) for a,b in zip(after, expected))
        if drift > 3:
            raise ValueError(f"{name}: alpha bounds drift {drift:.2f} px")
        display_size = (max(1, round(original.width*display_height/original.height)), display_height)
        errors = [sum(ImageStat.Stat(ImageChops.difference(
            composite(original, bg, display_size), composite(frame, bg, display_size))).mean)/3
                  for bg in backgrounds]
        worst = max(errors)
        if worst > max_mae:
            raise ValueError(f"{name}: composited RGB MAE {worst:.2f} exceeds {max_mae}")
        # Retain the entire cell, its normalized coordinates and frame order.
        result.paste(frame, dst_rect[:2])
        records.append({"index": i, "name": name, "rect": dst_rect,
                        "source_rect": src_rect, "alpha_bounds": bbox,
                        "source_alpha_bounds_32": before, "alpha_bounds_32": after,
                        "gutter_px": margin, "bounds_drift_px": round(drift, 3),
                        "composite_mae": round(worst, 4)})
    return result, records


def write_formats(im, stem):
    stem.parent.mkdir(parents=True, exist_ok=True)
    records = {}
    for fmt in ("png", "webp"):
        path = stem.with_suffix("." + fmt)
        if fmt == "png":
            im.save(path, format="PNG", optimize=True)
        else:
            im.save(path, format="WEBP", lossless=True, quality=100, method=6, exact=True)
        raw = path.read_bytes()
        with Image.open(path) as decoded:
            decoded.load()
            if decoded.size != im.size or canonical_rgba(decoded.convert("RGBA")).tobytes() != im.tobytes():
                raise ValueError(f"Lossless codec roundtrip failed: {path}")
        records[fmt] = {"bytes": len(raw), "sha256": sha(raw)}
    return records


def make_variant(source, spec, limit, height, backgrounds, max_mae, stem):
    """One sheet for one profile, in its own process: returns its details or the error text."""
    try:
        with Image.open(source) as im:
            im.load()
            output, frames = resize_sheet(im, spec, limit, height, backgrounds, max_mae)
            return {"size": output.size, "source": im.size, "frames": frames, "codecs": write_formats(output, stem)}, None
    except (OSError, ValueError) as exc:
        return None, str(exc)


def build(root, out, source_mode, expected_head, require_complete=False):
    if not features.check("webp"):
        raise ValueError("Pillow WebP support is required")
    root, out = root.resolve(), out.resolve()
    if out == root or root in out.parents:
        raise ValueError("Output must be outside the repository")
    if git(root, "rev-parse", "HEAD").decode().strip() != expected_head:
        raise ValueError("Checkout does not match expected head")
    if git(root, "status", "--porcelain", "--untracked-files=no") or git(
            root, "status", "--porcelain", "--untracked-files=all", "--",
            "assets", "candidates", "manifest.json", "runtime-profiles.json"):
        raise ValueError("Inputs differ from committed head")
    manifest_raw = (root/"manifest.json").read_bytes()
    policy_raw = (root/"runtime-profiles.json").read_bytes()
    manifest, policy = json.loads(manifest_raw), json.loads(policy_raw)
    out.mkdir(parents=True, exist_ok=False)
    report = {"schema_version": 1, "source_commit": expected_head,
              "master_manifest_sha256": sha(manifest_raw), "policy_sha256": sha(policy_raw),
              "pillow_version": pillow_version, "webp_version": features.version("webp"),
              "source_mode": source_mode, "runtime_contract": "PROVISIONAL; not verified against game engine",
              "missing": [], "errors": [], "profiles": {}}
    for pname, profile in policy["profiles"].items():
        report["profiles"][pname] = {"limits": profile["limits"], "sheets": {},
                                      "totals": {"source_rgba_bytes":0,"rgba_bytes":0,"preferred_bytes":0,
                                                 "source_png_bytes":0,"png_bytes":0,"webp_bytes":0}}
    jobs = []
    with ProcessPoolExecutor(max_workers=min(4, os.cpu_count() or 1)) as pool:
        for name, spec in sorted(manifest["sheets"].items()):
            if not safe_path(name):
                raise ValueError(f"Unsafe manifest path: {name}")
            folders = ("candidates", "assets") if source_mode == "candidate-preview" else ("assets",)
            source = next((root/f/name for f in folders if (root/f/name).is_file()), None)
            if source is None:
                report["missing"].append(name)
                continue
            if source.is_symlink() or source.resolve() != source:
                report["errors"].append(f"{name}: nonregular source")
                continue
            errors, _ = check(source, spec, manifest)
            if errors:
                report["errors"].extend(f"{name}: {e}" for e in errors)
                continue
            for pname, profile in policy["profiles"].items():
                jobs.append((name, spec, source, pname, profile, pool.submit(
                    make_variant, source, spec, profile["limits"][name.split("/")[0]], profile["display_cell_height"],
                    policy["backgrounds"], policy["max_composite_mae"], out/pname/name)))
    # Collected in the order of the manifest, so the report never depends on which job ends first.
    for name, spec, source, pname, profile, job in jobs:
        made, error = job.result()
        if error:
            report["errors"].append(f"{pname}/{name}: {error}")
            continue
        raw, codecs = source.read_bytes(), made["codecs"]
        for fmt, data in codecs.items():
            data["path"] = (out/pname/name).with_suffix("." + fmt).relative_to(out).as_posix()
        preferred = min(codecs, key=lambda fmt: codecs[fmt]["bytes"])
        (width, height), (source_width, source_height) = made["size"], made["source"]
        record = {"source_path":source.relative_to(root).as_posix(),
                  "source_sha256":sha(raw), "source_dimensions":made["source"],
                  "source_png_bytes":len(raw), "dimensions":made["size"],
                  "grid":[spec["columns"],spec["rows"]], "frames":made["frames"],
                  "formats":codecs, "preferred_format":preferred,
                  "rgba_bytes":width*height*4,
                  "source_rgba_bytes":source_width*source_height*4}
        report["profiles"][pname]["sheets"][name] = record
        totals = report["profiles"][pname]["totals"]
        for key in ("rgba_bytes","source_rgba_bytes","source_png_bytes"):
            totals[key] += record[key]
        for fmt in codecs:
            totals[fmt+"_bytes"] += codecs[fmt]["bytes"]
        totals["preferred_bytes"] += codecs[preferred]["bytes"]
        if codecs[preferred]["bytes"] > profile["max_sheet_bytes"]:
            report["errors"].append(f"{pname}/{name}: encoded sheet budget exceeded")
    for pname, pr in report["profiles"].items():
        t, p = pr["totals"], policy["profiles"][pname]
        if not pr["sheets"]:
            report["errors"].append(f"{pname}: no successfully built sheets")
        if t["preferred_bytes"] > p["max_total_bytes"]:
            report["errors"].append(f"{pname}: total encoded budget exceeded")
        if t["rgba_bytes"] > p["max_total_rgba_bytes"]:
            report["errors"].append(f"{pname}: decoded RGBA budget exceeded")
    if require_complete and report["missing"]:
        report["errors"].append("Complete canonical collection required")
    report["complete"] = not report["missing"] and not report["errors"]
    report["distribution_eligible"] = False  # Engine integration and independent acceptance are external.
    (out/"runtime-manifest.json").write_text(json.dumps(report, indent=2, sort_keys=True)+"\n")
    print(json.dumps({"source":source_mode,"commit":expected_head,"missing":report["missing"],
                     "errors":report["errors"],"profiles":{k:{"sheets":len(v["sheets"]),**v["totals"]}
                                                           for k,v in report["profiles"].items()}},indent=2))
    return int(bool(report["errors"]))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--expected-head", required=True)
    parser.add_argument("--source", choices=["final-only","candidate-preview"], default="final-only")
    parser.add_argument("--require-complete", action="store_true")
    args = parser.parse_args()
    if not re.fullmatch(r"[0-9a-f]{40}", args.expected_head):
        parser.error("Expected full commit SHA")
    try:
        return build(args.root,args.out,args.source,args.expected_head,args.require_complete)
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        parser.exit(1, f"Optimization failed: {exc}\n")


if __name__ == "__main__":
    raise SystemExit(main())
