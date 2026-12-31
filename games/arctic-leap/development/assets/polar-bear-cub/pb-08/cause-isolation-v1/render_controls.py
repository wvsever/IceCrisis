"""Render single-variable, review-only controls on the original #757 guard master.

No producer regeneration, asset export or saved Blender scene changes.
"""
import argparse
import hashlib
import json
from pathlib import Path
import struct
import sys

HERE = Path(__file__).resolve().parent
PROJECT = next(p for p in HERE.parents if p.name == "arctic-leap")
sys.path[:0] = [str(HERE.parent / "groom-review-v1"), str(PROJECT.parents[1] / "3d-factory/producer")]

HEAD = "6546e4b42ce1c875dfcfb24e64189469869c8e0d"
REVISION = "f41ec0c7a627e5a8100acf72b1e3717d02cab3dcb1279a41f694a2625017d7b3"
MASTER_SHA = "f95d387ff62db4562583754990d13356851e7105ba45a58c1cd37de9b1d8b045"
GLB_SHA = "eda5b746f8e4fa0e6c2a54c5b7a795863c2d4a626a116f3832d12d20d9faae4f"
ASSEMBLY_SHA = "de146b62654117271f794e11b789b6c0ec6ba576dc9524bf39c2ee2c96930412"
CASES = {
    "face-control": ("cards-off", ("face",)),
    "body-normal-off": ("cards-off", ("face",)),
    "body-color-off": ("cards-off", ("face",)),
    "body-orm-off": ("cards-off", ("face",)),
    "guard-control": ("cards-on", ("side", "hindpaw")),
    "guard-shadow-off": ("cards-on", ("side", "hindpaw")),
    "guard-color-off": ("cards-on", ("side", "hindpaw")),
    "guard-alpha-soft": ("cards-on", ("side", "hindpaw")),
}


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def require(value, message):
    if not value:
        raise ValueError(message)


def unlink_input(material, name, value=None):
    shader = material.node_tree.nodes["Principled BSDF"]
    socket = shader.inputs[name]
    require(len(socket.links) == 1, "Expected exactly one input link: " + name)
    material.node_tree.links.remove(socket.links[0])
    if value is not None:
        socket.default_value = value


def intervene(case, body, fur):
    coat = body.data.materials[0]
    card = fur.data.materials[0]
    require(coat.name == "bear-coat" and card.name == "bear-fur",
            "Unexpected material identity")
    if case == "body-normal-off":
        unlink_input(coat, "Normal")
    elif case == "body-color-off":
        unlink_input(coat, "Base Color", (.75, .75, .75, 1))
    elif case == "body-orm-off":
        unlink_input(coat, "Roughness", .8)
        unlink_input(coat, "Metallic", 0.)
    elif case == "guard-shadow-off":
        require(fur.visible_shadow, "Guard shadows were already disabled")
        fur.visible_shadow = False
    elif case == "guard-color-off":
        unlink_input(card, "Base Color", (.75, .75, .75, 1))
    elif case == "guard-alpha-soft":
        tree = card.node_tree
        alpha = tree.nodes["Principled BSDF"].inputs["Alpha"]
        require(len(alpha.links) == 1, "Missing alpha link")
        clip = alpha.links[0].from_node
        require(clip.type == "MATH" and clip.operation == "ROUND"
                and len(clip.inputs[0].links) == 1, "Unexpected alpha graph")
        source = clip.inputs[0].links[0].from_socket
        tree.links.remove(alpha.links[0])
        tree.links.new(source, alpha)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--artifact", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    import bpy
    import build_review as review
    require(tuple(bpy.app.version) == (4, 5, 14), "Unexpected Blender version")
    root = args.artifact.resolve() / "guard"
    master = root / REVISION / "master.blend"
    glb = root / REVISION / "model.glb"
    report_path = root / "assembly.json"
    require(sha(master) == MASTER_SHA and sha(glb) == GLB_SHA
            and sha(report_path) == ASSEMBLY_SHA, "Original artifact identity mismatch")
    assembly = json.loads(report_path.read_text())
    require(assembly["head"] == HEAD, "Unexpected assembly head")
    old = assembly["visualReview"]
    review_source = Path(review.__file__).resolve()
    expected = next(row["sha256"] for row in old["renderInputs"]
                    if row["path"].endswith("/groom-review-v1/build_review.py"))
    require(sha(review_source) == expected, "Review renderer changed; reconcile first")
    require(old["resolution"] == [512, 512], "Unexpected source resolution")
    out = args.out.resolve()
    require(not out.is_relative_to(PROJECT.parents[1]), "Use isolated output")
    out.mkdir(parents=True, exist_ok=False)
    views = dict(review.VIEWS)
    views["hindpaw"] = ((.118, .07, -.25), (1, 1, .35), .27)
    records = {}
    for case, (mode, names) in CASES.items():
        # Reload original master for every intervention; controls cannot leak.
        require(bpy.ops.wm.open_mainfile(filepath=str(master), load_ui=False)
                == {"FINISHED"}, "Master reload failed")
        body = bpy.data.objects["Bear body"]
        fur = bpy.data.objects["Bear fur cards"]
        rig = bpy.data.objects["Bear rig"]
        intervene(case, body, fur)
        review.VIEWS = {name: views[name] for name in names}
        review.MODES = (mode,)
        folder = out / case
        folder.mkdir()
        cameras, lights = review.render(folder, rig, fur)
        require(cameras == {name: old["views"][name] for name in names}
                and lights == old["lights"], "Camera or light mismatch")
        images = {}
        for name in names:
            image = folder / f"{name}-{mode}.png"
            with image.open("rb") as stream:
                header = stream.read(24)
            require(header[:16] == b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
                    and struct.unpack(">II", header[16:24]) == (512, 512),
                    "Invalid image")
            images[image.name] = {"sha256": sha(image), "bytes": image.stat().st_size,
                                  "originalSha256": old["files"][image.name]["sha256"]}
        records[case] = {"mode": mode, "images": images}
    require(sha(master) == MASTER_SHA and sha(glb) == GLB_SHA,
            "Source or runtime bytes changed")
    (out / "diagnostics.json").write_text(json.dumps({
        "sourceRun": 52829994658, "sourceArtifact": 18275630267,
        "sourceHead": HEAD, "sourceRevision": REVISION,
        "masterSha256": MASTER_SHA, "glbSha256": GLB_SHA,
        "rendererSha256": expected, "cases": records,
        "classification": "offline single-variable diagnostic",
        "artisticAcceptance": False, "runtimeAcceptance": False,
    }, indent=2) + "\n")


if __name__ == "__main__":
    main()
