"""Generate local ear-surface comparisons with pinned Blender, outside the repo."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys

import bpy
import numpy as np
from mathutils import Vector

HERE = Path(__file__).resolve().parent
PROJECT = next(p for p in HERE.parents if p.name == "arctic-leap")
REPO = PROJECT.parents[1]
PRODUCER = PROJECT.parents[1] / "3d-factory" / "producer"
sys.path.insert(0, str(PRODUCER))
sys.path.insert(0, str(HERE))
import bear
import core
from ear_profile import SHIFT, review_field


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def mesh(field, side, step):
    # Crop the current producer skin around one ear. Cut edges are deliberate;
    # neither this crop nor its tessellation is a production mesh.
    xlo, xhi = (.045, .135) if side > 0 else (-.135, -.045)
    lo = np.array([xlo, .680, .300]) + SHIFT
    hi = np.array([xhi, .785, .395]) + SHIFT
    vertices, quads = core.surface_nets(field, lo, hi, step)
    if len(vertices) == 0 or len(quads) == 0 or not np.isfinite(vertices).all():
        raise ValueError("invalid local ear surface")
    return bear.reach(vertices), quads


def point_at(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


def render(vertices, quads, side, name, out):
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    data = bpy.data.meshes.new("Local ear surface")
    data.from_pydata(vertices.tolist(), [], quads.tolist())
    data.update()
    obj = bpy.data.objects.new("Local ear surface", data)
    bpy.context.collection.objects.link(obj)
    for polygon in data.polygons:
        polygon.use_smooth = True
    material = bpy.data.materials.new("Neutral clay")
    material.diffuse_color = (.62, .62, .62, 1)
    data.materials.append(material)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 1200
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    scene.world = bpy.data.worlds.new("Neutral world")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (.20, .20, .20, 1)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = .35
    target = bear.reach(np.array([[side * .092, .733, .354]]) + SHIFT)[0]
    camera = bpy.data.objects.new("Matched camera", bpy.data.cameras.new("Matched camera"))
    bpy.context.collection.objects.link(camera)
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = .13
    scene.camera = camera
    lamp = bpy.data.objects.new("Matched key", bpy.data.lights.new("Matched key", "AREA"))
    bpy.context.collection.objects.link(lamp)
    lamp.data.energy = 8
    for view, direction in (("front", (0, .10, 1)), ("oblique", (side * .7, .15, 1))):
        camera.location = Vector(target) + Vector(direction).normalized() * .30
        point_at(camera, target)
        for lighting, offset, size in (("neutral", (0, .18, .24), .18),
                                      ("side", (side * .22, .04, .08), .07)):
            lamp.location = Vector(target) + Vector(offset)
            lamp.data.size = size
            point_at(lamp, target)
            scene.render.filepath = str(out / f"{name}-{side:+d}-{view}-{lighting}.png")
            bpy.ops.render.render(write_still=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--revision", required=True)
    parser.add_argument("--step", type=float, default=.001)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    head = subprocess.check_output(["git", "-C", str(REPO), "rev-parse", "HEAD"], text=True).strip()
    if args.revision != head or subprocess.check_output(
        ["git", "-C", str(REPO), "status", "--porcelain", "--untracked-files=no"], text=True
    ).strip():
        parser.error("require matching exact revision and clean tracked checkout")
    if bpy.app.version[:3] != (4, 5, 14):
        parser.error("require Blender 4.5.14")
    if not .0008 <= args.step <= .0015:
        parser.error("step must be .8–1.5 mm")
    out = args.out.resolve()
    if out == REPO or REPO in out.parents:
        parser.error("output must be outside repository")
    out.mkdir(parents=True, exist_ok=False)
    report = {"revision": head, "blender": bpy.app.version_string,
              "step_m": args.step, "component_sha256": sha(HERE / "ear_profile.py"),
              "evidence_type": "local procedural clay crop, not a master or runtime",
              "variants": {}}
    for name, field in (("baseline", bear.field), ("ear-v1", review_field(bear.field))):
        for side in (-1, 1):
            vertices, quads = mesh(field, side, args.step)
            report["variants"][f"{name}-{side:+d}"] = {"vertices": len(vertices), "quads": len(quads)}
            render(vertices, quads, side, name, out)
    report["renders"] = {p.name: sha(p) for p in sorted(out.glob("*.png"))}
    if len(report["renders"]) != 16:
        raise RuntimeError("incomplete matched render set")
    (out / "report.json").write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()
