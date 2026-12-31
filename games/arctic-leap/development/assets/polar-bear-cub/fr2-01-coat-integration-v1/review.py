"""Matched integrated Frost review: v4+v5 winding, with/without localized atlas coverage.

Uses the existing specialist wrappers; preserves original committed DEV assets.
Run Blender generation and host-Python qualification as separate processes.
"""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
import sys

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
LANE = HERE.parent
PROJECT = next(p for p in HERE.parents if p.name == "arctic-leap")
FACTORY = PROJECT / "factory"
REPO = PROJECT.parents[1]
WINDING = LANE / "pb-08/guard-winding-v5"
RELIEF = LANE / "pb-08/guard-relief-v4"
ATLAS = LANE / "pb-09/atlas-coverage-v1"
sys.path[:0] = [str(FACTORY), str(FACTORY / "producer"), str(WINDING), str(ATLAS)]
MODES = ("cards-on", "cards-off", "clay")
REGISTERED_SHA = "c74c44f436088cd3c6719153b7c65e1b439c453170a4c6a274091a4359ec6711"
REGISTERED_PATH = LANE / "integration/85fbc1f35e56e37f0d66c3d038bb704060a5ba006553969b3e73b5092f40619f/model.glb"


def require(ok, message):
    if not ok:
        raise ValueError(message)


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def read(path):
    return json.loads(path.read_text())


def write(path, value):
    path.write_text(json.dumps(value, indent=2, allow_nan=False) + "\n")


def inputs():
    paths = [Path(__file__), FACTORY / "pb11_assemble.py", FACTORY / "pb11_qualify_assembly.py",
             FACTORY / "pb11_compatibility.cjs", FACTORY / "derive_lods.cjs",
             PROJECT / "game/package-lock.json"]
    paths += [p for d in (WINDING, RELIEF, ATLAS) for p in sorted(d.glob("*.py"))]
    return [{"path": p.relative_to(REPO).as_posix(), "sha256": sha(p)} for p in paths]


def load_unique(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def build(args):
    import core
    import bear_rig
    import bear_coat
    from atlas_coverage_profile import wrap
    builder = load_unique("fr2_winding_builder", WINDING / "build_winding.py")
    original, saved = core.rasterize, sys.argv
    records = []
    try:
        core.rasterize = wrap(original, bear_rig.reach, bear_coat.FUR,
                              args.variant == "combined", records)
        sys.argv = [str(WINDING / "build_winding.py"), "--", "--expected-head",
                    args.head, "--variant", "winding", "--out", str(args.out)]
        builder.main()
    finally:
        core.rasterize, sys.argv = original, saved
    require(len(records) == 1 and records[0]["rescuedTriangles"] >= 2,
            "Expected isolated throat coverage witnesses")
    write(args.out / "combined-review.json", {
        "head": args.head, "variant": args.variant, "inputs": inputs(),
        "assemblySha256": sha(args.out / "assembly.json"),
        "windingSha256": sha(args.out / "winding-review.json"),
        "guardSha256": sha(args.out / "guard-review.json"),
        "coverage": records[0], "artisticAcceptance": False, "runtimeAcceptance": False,
    })


def accessor_payload(doc, data, accessor):
    """Compare exact accessor elements, ignoring only unrelated buffer offsets."""
    view = doc["bufferViews"][accessor["bufferView"]]
    require(view["buffer"] == 0 and "sparse" not in accessor, "Unexpected accessor")
    size = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}[accessor["componentType"]]
    width = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[accessor["type"]] * size
    offset = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
    stride = view.get("byteStride", width)
    count = accessor["count"]
    require(count > 0 and stride >= width and offset >= 0 and
            offset + (count - 1) * stride + width <= view.get("byteOffset", 0) + view["byteLength"] <= len(data),
            "Accessor bounds")
    return b"".join(data[offset+i*stride:offset+i*stride+width] for i in range(count))


def verify_geometry(before, after, reader):
    a, ab = reader(before)
    b, bb = reader(after)
    for key in ("meshes", "nodes", "skins", "animations", "materials", "textures", "samplers", "scenes"):
        require(a.get(key) == b.get(key), "Non-atlas GLB contract changed: " + key)
    require(len(a["accessors"]) == len(b["accessors"]), "Accessor count changed")
    for x, y in zip(a["accessors"], b["accessors"]):
        strip = lambda q: {k: v for k, v in q.items() if k not in ("bufferView", "byteOffset")}
        require(strip(x) == strip(y) and accessor_payload(a, ab, x) == accessor_payload(b, bb, y),
                "Non-atlas accessor changed")
    require(len(a["images"]) == len(b["images"]), "Image inventory changed")
    changes = []
    for i, (x, y) in enumerate(zip(a["images"], b["images"])):
        require({k:v for k,v in x.items() if k != "bufferView"} ==
                {k:v for k,v in y.items() if k != "bufferView"}, "Image identity changed")
        def payload(d, binary, image):
            view = d["bufferViews"][image["bufferView"]]
            start = view.get("byteOffset", 0)
            require(view["buffer"] == 0 and 0 <= start < start+view["byteLength"] <= len(binary),
                    "Image bounds")
            return binary[start:start+view["byteLength"]]
        if payload(a, ab, x) != payload(b, bb, y):
            changes.append(x.get("name", str(i)))
    require(changes, "No actual atlas image changes")
    return {"accessorsVerified": len(a["accessors"]), "changedImages": changes}


def compatibility(a, b, output):
    result = subprocess.run(["node", str(FACTORY / "pb11_compatibility.cjs"),
                             str(a), sha(a), str(b), sha(b)],
                            text=True, capture_output=True, timeout=180)
    output.write_text(result.stdout)
    require(result.returncode in (0, 2), "Compatibility failure: " + result.stderr + result.stdout)
    report = json.loads(result.stdout)
    require(report["baseSha256"] == sha(a) and report["nextSha256"] == sha(b),
            "Compatibility identity mismatch")
    return report["status"]


def verify(args):
    import pb11_qualify_assembly as qualification
    from verify_winding import guard_export, read_glb
    variants = ("winding-only", "combined")
    roots = [args.out / variant for variant in variants]
    reports, winding, guards, visuals = [], [], [], []
    for root, variant in zip(roots, variants):
        r = read(root / "combined-review.json")
        require(r["head"] == args.head and r["variant"] == variant and r["inputs"] == inputs()
                and r["assemblySha256"] == sha(root / "assembly.json")
                and r["windingSha256"] == sha(root / "winding-review.json")
                and r["guardSha256"] == sha(root / "guard-review.json")
                and not r["artisticAcceptance"] and not r["runtimeAcceptance"], "Integration receipt mismatch")
        reports.append(r["coverage"])
        winding.append(read(root / "winding-review.json")["orientation"])
        guards.append(read(root / "guard-review.json")["cards"])
        visuals.append(read(root / "assembly.json")["visualReview"])
    a, b = reports
    for key in ("originalMaskSha256", "proposedTexels", "rescuedTriangles", "skippedConflicts", "witnesses"):
        require(a[key] == b[key], "Unmatched throat atlas witness: " + key)
    require(a["addedTexels"] == 0 and a["resultMaskSha256"] == a["originalMaskSha256"]
            and b["addedTexels"] == b["proposedTexels"] > 0
            and b["resultMaskSha256"] != a["resultMaskSha256"] and b["rescuedTriangles"] >= 2,
            "Atlas intervention did not execute")
    require(winding[0] == winding[1] and winding[0]["reversedAfter"] == 0
            and winding[0]["reversedBefore"] == winding[0]["triangles"] and guards[0] == guards[1],
            "Unmatched guard geometry or orientation")
    for key in ("profile", "resolution", "views", "lights", "renderInputs", "groomStatistics"):
        require(visuals[0][key] == visuals[1][key], "Unmatched visual configuration: " + key)
    qualification.RENDER_MODES = MODES
    base, candidate = [qualification.qualify(root, args.head, "frost", args.blender.resolve())[0]
                       for root in roots]
    g0, sig0, mat0 = guard_export(base)
    g1, sig1, mat1 = guard_export(candidate)
    require(g0["reversed"] == g1["reversed"] == 0 and g0["triangles"] == g1["triangles"]
            == winding[0]["triangles"] and sig0 == sig1 and mat0 == mat1, "Exported guard change")
    geometry = verify_geometry(base, candidate, read_glb)
    require(sha(REGISTERED_PATH) == REGISTERED_SHA, "Original registered Frost changed")
    pair = compatibility(base, candidate, args.out / "compatibility.json")
    registered = compatibility(REGISTERED_PATH, candidate, args.out / "registered-compatibility.json")
    write(args.out / "combined-qualification.json", {
        "head": args.head, "registeredFrostSha256": REGISTERED_SHA, "windingOnlySha256": sha(base),
        "combinedSha256": sha(candidate), "geometry": geometry, "guard": g1,
        "pairCompatibility": pair, "registeredCompatibility": registered,
        "coverage": b, "artisticAcceptance": False, "runtimeAcceptance": False,
        "classification": "review-only; current producer may differ from historical registered Frost",
    })


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--head", required=True)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--variant", choices=("winding-only", "combined"))
    parser.add_argument("--blender", type=Path)
    argv = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else sys.argv[1:]
    args = parser.parse_args(argv)
    require(subprocess.check_output(["git", "-C", str(REPO), "rev-parse", "HEAD"], text=True).strip()
            == args.head, "Wrong integration checkout")
    args.out = args.out.resolve()
    require(not args.out.is_relative_to(REPO), "External output required")
    require(bool(args.variant) != bool(args.blender), "Specify a build variant or qualification Blender")
    if args.variant:
        build(args)
    else:
        verify(args)


if __name__ == "__main__":
    main()
