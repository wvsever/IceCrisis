"""FR2-06 supplemental diagnostic views of the exact #790 masters."""
import argparse
import hashlib
import json
from pathlib import Path
import struct
import subprocess
import sys

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
PROJECT = next(p for p in HERE.parents if p.name == "arctic-leap")
ROOT = PROJECT.parents[1]
# Resolve the sibling workstream without importing the PB-05 builder.
GROOM = PROJECT / "development/assets/polar-bear-cub/pb-08/groom-review-v1"
sys.path[:0] = [str(GROOM), str(PROJECT.parents[1] / "3d-factory/producer")]

SOURCE_HEAD = "64dfcb1ced1247016268550072a87b9c2c6139c6"
ARTIFACT = 18281211705
MODELS = {
    "baseline": (
        "44bb59417bc8261c70903a8cb3e55f0c83f442d954c1383ce9e72c4a8a8dfde6",
        "9db21647e35aee66b95bc7dad84d0f03e59d2b9870dd2fd3fe19794fe19e139a",
        "a44c7bd0db4b126857dc0b2e4477f97c1cd2ad72c05dda298c826ec09ae06e7f"),
    "hindpaw": (
        "fd01867e289c74330c6d475e43e76c5571f0babfb363c185c62e6418e5d1e7dc",
        "f89fffecddbead110c565780e9377a1bcdb47e2d845d37237a230e94cceff01b",
        "1417277967225bbf9f0c6c4160be5bc0e994c7a487b1420548e645b5aa5e873c"),
}
# Centers in author-space metres; directions in Blender world coordinates.
# +Y is rear, +Z is above; a small obliquity avoids an ambiguous camera up axis.
VIEWS = {
    "rear-pair": ((0, .068, -.25), (0, 1, .10), .43),
    "left-digits": ((.118, .05, -.19), (.35, -1, .80), .24),
    "right-digits": ((-.118, .05, -.19), (-.35, -1, .80), .24),
    "left-dorsal": ((.118, .045, -.21), (.1, -.4, 1), .25),
    "right-dorsal": ((-.118, .045, -.21), (-.1, -.4, 1), .25),
    "sole-pair": ((0, .025, -.24), (0, -.18, -1), .43),
}
MODES = ("clay", "cards-off", "cards-on")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def sha(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def describe_png(path):
    with path.open("rb") as f:
        prefix = f.read(24)
    require(len(prefix) == 24 and prefix[:8] == b"\x89PNG\r\n\x1a\n"
            and prefix[12:16] == b"IHDR"
            and struct.unpack(">II", prefix[16:24]) == (512,512),
            "Invalid PNG: " + str(path))
    return {"sha256": sha(path), "bytes": path.stat().st_size}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expected-head", required=True)
    parser.add_argument("--artifact", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    head = subprocess.check_output(["git","rev-parse","HEAD"], cwd=ROOT, text=True).strip()
    require(head == args.expected_head, "Exact checkout required")
    artifact, out = args.artifact.resolve(), args.out.resolve()
    require(not out.exists() and not out.is_relative_to(ROOT) and
            not artifact.is_relative_to(ROOT), "Use external input/output directories")
    import bpy
    import build_review as review
    require(bpy.app.version == (4,5,14), "Pinned Blender required")
    receipt = json.loads((artifact/"matched-review.json").read_text())
    require(receipt["head"] == SOURCE_HEAD and receipt["kind"] == "offline-blender-rest-review",
            "Wrong original review")
    require(receipt["baselineGlbSha256"] == MODELS["baseline"][2] and
            receipt["hindpawGlbSha256"] == MODELS["hindpaw"][2],
            "Original comparison GLB identity mismatch")
    require(len(receipt["pairs"]) == 12, "Original comparison incomplete")
    for name, pair in receipt["pairs"].items():
        require(Path(name).name == name, "Unsafe original PNG name")
        for variant in MODELS:
            require(describe_png(artifact/variant/"renders"/name)["sha256"] == pair[variant],
                    "Original PNG hash mismatch: "+variant+"/"+name)
    # Verify both original model pairs before opening either master.
    for variant, (revision, master_hash, glb_hash) in MODELS.items():
        folder = artifact/variant/revision
        qualification = json.loads((artifact/variant/"qualification.json").read_text())
        require(qualification["head"] == SOURCE_HEAD and qualification["revision"] == revision
                and qualification["sourceSha256"] == master_hash
                and qualification["runtimeSha256"] == glb_hash,
                "Qualification identity mismatch: "+variant)
        require(sha(folder/"master.blend") == master_hash and sha(folder/"model.glb") == glb_hash,
                "Source pair mismatch: "+variant)
    out.mkdir(parents=True)
    results = {}
    for variant, (revision, master_hash, glb_hash) in MODELS.items():
        folder = artifact/variant/revision
        require(bpy.ops.wm.open_mainfile(filepath=str(folder/"master.blend"),
                                         load_ui=False, use_scripts=False) == {"FINISHED"},
                "Could not open master")
        review.VIEWS, review.MODES, review.RESOLUTION = VIEWS, MODES, 512
        target = out/variant
        target.mkdir()
        views, lights = review.render(target, bpy.data.objects["Bear rig"],
                                       bpy.data.objects["Bear fur cards"])
        expected = {f"{v}-{m}.png" for v in VIEWS for m in MODES}
        require({p.name for p in target.iterdir()} == expected, "Render inventory mismatch")
        require(sha(folder/"master.blend") == master_hash and sha(folder/"model.glb") == glb_hash,
                "Original source changed")
        results[variant] = {"revision": revision, "masterSha256": master_hash,
                            "glbSha256": glb_hash, "views": views, "lights": lights,
                            "files": {name: describe_png(target/name) for name in sorted(expected)}}
    for key in ("views", "lights"):
        require(results["baseline"][key] == results["hindpaw"][key],
                "Unmatched diagnostic "+key)
    (out/"diagnostics.json").write_text(json.dumps({
        "head": head, "sourceHead": SOURCE_HEAD, "artifactId": ARTIFACT,
        "kind": "offline-exact-master-rest-diagnostic", "blender": bpy.app.version_string,
        "originalReceiptSha256": sha(artifact/"matched-review.json"),
        "originalPairs": receipt["pairs"],
        "renderHelperSha256": sha(GROOM/"build_review.py"),
        "scriptSha256": sha(Path(__file__)), "resolution": [512,512],
        "variants": results, "artisticAcceptance": False, "runtimeAcceptance": False,
        "contactQualification": False,
    }, indent=2, allow_nan=False)+"\n")


if __name__ == "__main__":
    main()
