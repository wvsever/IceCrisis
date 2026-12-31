"""FR2-04: inspect exact existing guard-review master, without editing it."""
import argparse
import hashlib
import json
from pathlib import Path
import struct
import subprocess
import sys

HERE = Path(__file__).resolve().parent
PROJECT = next(p for p in HERE.parents if p.name == "arctic-leap")
REPO = PROJECT.parents[1]
GROOM = HERE.parents[1] / "pb-08/groom-review-v1"
HEAD = "6546e4b42ce1c875dfcfb24e64189469869c8e0d"
REVISION = "f41ec0c7a627e5a8100acf72b1e3717d02cab3dcb1279a41f694a2625017d7b3"
MASTER_SHA = "f95d387ff62db4562583754990d13356851e7105ba45a58c1cd37de9b1d8b045"
GLB_SHA = "eda5b746f8e4fa0e6c2a54c5b7a795863c2d4a626a116f3832d12d20d9faae4f"
ASSEMBLY_SHA = "de146b62654117271f794e11b789b6c0ec6ba576dc9524bf39c2ee2c96930412"
RESOLUTION = 768
# Author-space centre; Blender viewing direction; fixed orthographic extent.
CENTER = (0., .665, .475)
VIEWS = {name: (CENTER, direction, .66) for name, direction in (
    ("front", (0., -1., 0.)),
    ("left", (1., 0., 0.)),
    ("right", (-1., 0., 0.)),
    ("three-quarter", (1., -1., .10)),
)}
MODES = ("cards-on", "cards-off", "clay")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def png_record(path):
    require(path.is_file() and not path.is_symlink(), "Missing original: " + path.name)
    with path.open("rb") as stream:
        header = stream.read(24)
    require(len(header) == 24 and header[:16] == b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
            and struct.unpack(">II", header[16:24]) == (RESOLUTION, RESOLUTION),
            "Wrong PNG resolution/header: " + path.name)
    return {"bytes": path.stat().st_size, "sha256": sha(path)}


def inventory(folder, modes):
    expected = {f"{view}-{mode}.png" for view in VIEWS for mode in modes}
    require({p.name for p in folder.iterdir()} == expected, "Unexpected render inventory")
    return {name: png_record(folder / name) for name in sorted(expected)}


def match_camera_light(first, second):
    require(first == second, "Diagnostic camera/light mismatch")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expected-head", required=True)
    parser.add_argument("--artifact", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    def git(*parts):
        return subprocess.check_output(["git", "-C", str(REPO), *parts], text=True).strip()
    require(git("rev-parse", "HEAD") == args.expected_head and not git("status", "--porcelain"),
            "Require exact clean checkout")
    sys.dont_write_bytecode = True
    sys.path[:0] = [str(GROOM), str(REPO / "3d-factory/producer")]
    import bpy
    import build_review as review
    require(tuple(bpy.app.version) == (4, 5, 14), "Unexpected Blender version")
    root = args.artifact.resolve() / "guard"
    master, glb = root / REVISION / "master.blend", root / REVISION / "model.glb"
    report_path = root / "assembly.json"
    require(sha(master) == MASTER_SHA and sha(glb) == GLB_SHA
            and sha(report_path) == ASSEMBLY_SHA, "Original artifact identity mismatch")
    old = json.loads(report_path.read_text())
    require(old["head"] == HEAD, "Unexpected source head")
    renderer = Path(review.__file__).resolve()
    expected = next(row["sha256"] for row in old["visualReview"]["renderInputs"]
                    if row["path"].endswith("/groom-review-v1/build_review.py"))
    require(sha(renderer) == expected, "Renderer changed; reconcile first")
    out = args.out.resolve()
    require(not out.is_relative_to(REPO), "Output must be outside repository")
    out.mkdir(parents=True, exist_ok=False)
    records, configurations = {}, {}
    for case, modes in (("complete", MODES), ("skin-only", ("clay",))):
        require(bpy.ops.wm.open_mainfile(filepath=str(master), load_ui=False)
                == {"FINISHED"}, "Master reload failed")
        body = bpy.data.objects["Bear body"]
        fur = bpy.data.objects["Bear fur cards"]
        rig = bpy.data.objects["Bear rig"]
        mesh_objects = sorted((obj for obj in bpy.context.scene.objects if obj.type == "MESH"),
                              key=lambda obj: obj.name)
        require(body in mesh_objects and fur in mesh_objects, "Missing source geometry")
        hidden = []
        if case == "skin-only":
            # Hide separate eyes, lids, ears, mouth lining and other meshes if present.
            # The body envelope itself is untouched; this is not a skeletal render.
            for obj in mesh_objects:
                if obj != body:
                    obj.hide_render = True
                    hidden.append(obj.name)
            require(hidden, "No separate meshes to isolate")
        review.VIEWS = dict(VIEWS)
        review.MODES = modes
        review.RESOLUTION = RESOLUTION
        folder = out / case
        folder.mkdir()
        cameras, lights = review.render(folder, rig, fur)
        configurations[case] = (cameras, lights)
        records[case] = {"modes": list(modes), "meshObjects": [obj.name for obj in mesh_objects],
                         "explicitlyHiddenMeshes": hidden, "images": inventory(folder, modes)}
    match_camera_light(configurations["complete"], configurations["skin-only"])
    require(sha(master) == MASTER_SHA and sha(glb) == GLB_SHA
            and sha(report_path) == ASSEMBLY_SHA, "Original bytes changed")
    cameras, lights = configurations["complete"]
    (out / "diagnostics.json").write_text(json.dumps({
        "head": args.expected_head, "sourceRun": 52829994658, "sourceArtifact": 18275630267,
        "sourceHead": HEAD, "sourceRevision": REVISION, "masterSha256": MASTER_SHA,
        "glbSha256": GLB_SHA, "assemblySha256": ASSEMBLY_SHA, "rendererSha256": expected,
        "diagnosticSourceSha256": sha(Path(__file__)), "blender": bpy.app.version_string,
        "resolution": [RESOLUTION, RESOLUTION], "cameras": cameras, "lights": lights,
        "cases": records, "classification": "offline exact-master craniofacial cause isolation",
        "geometryChanged": False, "runtimeAcceptance": False, "artisticAcceptance": False,
    }, indent=2, allow_nan=False) + "\n")


if __name__ == "__main__":
    main()
