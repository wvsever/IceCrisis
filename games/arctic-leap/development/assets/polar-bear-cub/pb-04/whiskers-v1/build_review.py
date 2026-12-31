"""Generate original whisker component and matched clay crops outside the checkout."""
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
sys.path[:0] = [str(HERE), str(PROJECT.parents[1] / "3d-factory" / "producer")]
import bear
import bear_coat
import bear_face
import bear_rig
import core
from whisker_geometry import build


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def mesh_object(name, vertices, faces, material):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices.tolist(), [], faces.tolist())
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(material)
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    return obj


def material(name, color, roughness):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = roughness
    return mat


def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--revision", required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    head = subprocess.check_output(["git", "-C", str(REPO), "rev-parse", "HEAD"], text=True).strip()
    if args.revision != head or subprocess.check_output(
        ["git", "-C", str(REPO), "status", "--porcelain", "--untracked-files=no"], text=True
    ).strip():
        parser.error("require matching exact revision and clean tracked checkout")
    if bpy.app.version[:3] != (4, 5, 14):
        parser.error("require Blender 4.5.14")
    out = args.out.resolve()
    if out == REPO or REPO in out.parents:
        parser.error("output must be outside repository")
    out.mkdir(parents=True, exist_ok=False)
    made, rejected = build(bear.field, bear_coat.FOLLICLES, bear_rig.SHIFT,
                           bear_face.mouth, bear_rig.reach)
    expected = sum(map(len, bear_coat.FOLLICLES))
    report = {"revision": head, "blender": bpy.app.version_string,
              "component_sha256": sha(HERE / "whisker_geometry.py"),
              "evidence_type": "procedural component and unrigged clay crop",
              "expected": expected, "accepted": len(made), "rejected": rejected,
              "strands": [{k: (v.tolist() if isinstance(v, np.ndarray) else v)
                           for k,v in m.items() if k not in ("vertices", "triangles")}
                          for m in made]}
    (out / "report.json").write_text(json.dumps(report, indent=2) + "\n")
    if not made or {m["side"] for m in made} != {-1,1}:
        raise ValueError("no valid bilateral component; inspect report")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    hair = material("PB04 warm-grey whisker keratin", (.24,.21,.18), .52)
    objects = []
    for m in made:
        obj = mesh_object("Whisker.%s.%02d" % ("L" if m["side"] > 0 else "R", m["index"]),
                          m["vertices"], m["triangles"], hair)
        obj["intended_joint"] = m["joint"]
        objects.append(obj)
    # Editable separate component only; head weighting is a handoff, not a rig.
    bpy.ops.wm.save_as_mainfile(filepath=str(out / "whiskers.blend"), compress=False)
    lo = np.array([-.090,.605,.535]) + bear_rig.SHIFT
    hi = np.array([.090,.700,.635]) + bear_rig.SHIFT
    v, q = core.surface_nets(bear.field, lo, hi, .0015)
    if not len(v) or not len(q):
        raise ValueError("empty muzzle crop")
    mesh_object("Muzzle skin crop", bear_rig.reach(v), q,
                material("Neutral skin clay", (.62,.62,.62), .72))
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 32
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 1200
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.world = bpy.data.worlds.new("Neutral review world")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (.20,.20,.20,1)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = .35
    target = bear_rig.reach(np.array([[0,.650,.580]]) + bear_rig.SHIFT)[0]
    camera = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
    bpy.context.collection.objects.link(camera)
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = .15
    scene.camera = camera
    lamp = bpy.data.objects.new("Key", bpy.data.lights.new("Key", "AREA"))
    bpy.context.collection.objects.link(lamp)
    lamp.data.energy = 8
    for side in (-1,1):
        camera.location = Vector(target) + Vector((side,.12,.65)).normalized() * .30
        aim(camera, target)
        for lighting, offset, size in (("neutral", (side*.12,.18,.24),.18),
                                      ("side", (side*.22,.04,.08),.07)):
            lamp.location = Vector(target) + Vector(offset)
            lamp.data.size = size
            aim(lamp, target)
            for variant in ("baseline", "whiskers"):
                for obj in objects:
                    obj.hide_render = variant == "baseline"
                scene.render.filepath = str(out / f"{side:+d}-{lighting}-{variant}.png")
                bpy.ops.render.render(write_still=True)
    report["master_sha256"] = sha(out / "whiskers.blend")
    report["renders"] = {p.name: sha(p) for p in sorted(out.glob("*.png"))}
    if len(report["renders"]) != 8:
        raise RuntimeError("incomplete matched review set")
    (out / "report.json").write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()
