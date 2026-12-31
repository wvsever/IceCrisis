#!/usr/bin/env python3
"""Structural validation only; not artistic acceptance."""
import argparse
import hashlib
import json
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]

def check(path, spec, manifest, *, decoded_cells=None, frame_digests=None):
    """Optionally return occupied cell crops and normalized pose hashes from the same decode.

    Callers must discard the optional outputs whenever validation reports errors.
    Existing callers and the structural report schema are unchanged.
    """
    errors, frames = [], []
    try:
        with Image.open(path) as im:
            im.load()
            w, h = im.size
            if im.format != "PNG":
                errors.append("Not PNG")
            if im.mode != "RGBA":
                return errors + [f"Expected RGBA, got {im.mode}"], frames
            mw, mh = manifest["minimum_dimensions"]
            if w < mw or h < mh:
                errors.append(f"Insufficient resolution: {w}x{h}")
            alpha = im.getchannel("A")
            cols, rows = spec["columns"], spec["rows"]
            seen = {}
            for i, frame in enumerate(spec["frames"]):
                c, r = i % cols, i // cols
                x0, x1 = c*w//cols, (c+1)*w//cols
                y0, y1 = r*h//rows, (r+1)*h//rows
                bbox = alpha.crop((x0,y0,x1,y1)).getbbox()
                entry = {"index": i, "name": frame, "cell": [x0,y0,x1,y1], "alpha_bbox": bbox}
                frames.append(entry)
                if frame is None:
                    if bbox:
                        errors.append(f"Cell {i}: unused cell contains nontransparent pixels")
                    continue
                if not bbox:
                    errors.append(f"Cell {i} ({frame}): empty")
                    continue
                l,t,rr,bb = bbox
                margin = min(l,t,x1-x0-rr,y1-y0-bb)
                entry["clear_margin_px"] = margin
                if margin < manifest["minimum_clear_margin_px"]:
                    errors.append(f"Cell {i} ({frame}): margin {margin}px")
                sprite = im.crop((x0+l,y0+t,x0+rr,y0+bb))
                clean = Image.new("RGBA", sprite.size)
                clean.alpha_composite(sprite)
                digest = hashlib.sha256(str(clean.size).encode()+clean.tobytes()).hexdigest()
                if digest in seen:
                    errors.append(f"Cell {i} ({frame}): exact cropped duplicate of cell {seen[digest]}")
                seen[digest] = i
                if decoded_cells is not None:
                    decoded_cells[frame] = im.crop((x0,y0,x1,y1))
                if frame_digests is not None:
                    frame_digests[frame] = digest
    except (OSError, ValueError) as exc:
        errors.append(str(exc))
    return errors, frames

def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--root", choices=["assets","candidates"], default="assets")
    ap.add_argument("--report", type=Path)
    args = ap.parse_args()
    m = json.loads((ROOT/"manifest.json").read_text())
    base = ROOT/args.root
    result = {"root":args.root,"scope":"structural only","sheets":{},"missing":[],"unexpected":[]}
    for name,spec in m["sheets"].items():
        path = base/name
        if not path.is_file():
            result["missing"].append(name)
            print("MISSING",name)
            continue
        errors,frames = check(path,spec,m)
        result["sheets"][name] = {"errors":errors,"frames":frames,"sha256":hashlib.sha256(path.read_bytes()).hexdigest()}
        print("FAIL" if errors else "PASS",name)
        for err in errors:
            print(" ",err)
    result["unexpected"] = sorted(p.relative_to(base).as_posix() for p in base.rglob("*.png") if p.relative_to(base).as_posix() not in m["sheets"])
    failed = sum(bool(s["errors"]) for s in result["sheets"].values())
    result["summary"] = {"present":len(result["sheets"]),"structurally_passing":len(result["sheets"])-failed,"failed":failed,"missing":len(result["missing"]),"unexpected":len(result["unexpected"])}
    print(json.dumps(result["summary"]))
    if args.report:
        args.report.parent.mkdir(parents=True,exist_ok=True)
        args.report.write_text(json.dumps(result,indent=2)+"\n")
    required_candidates = {n for n,s in m["sheets"].items() if s["candidate_available"]}
    missing_required = required_candidates.intersection(result["missing"]) if args.root=="candidates" else result["missing"]
    return int(bool(failed or result["unexpected"] or missing_required))

if __name__ == "__main__":
    raise SystemExit(main())
