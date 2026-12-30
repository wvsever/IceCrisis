"""Build original baseline or PB-02 draft and matched review renders in Blender."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
REPO = next(p for p in HERE.parents if (p / ".git").exists())
sys.path.insert(0, str(REPO / "games/arctic-leap/factory/producer"))
import bear
import bear_rig
import worker
# Blender --python does not guarantee that the script directory is on sys.path.
sys.path.insert(0, str(HERE))
from body_profile import review_field


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def render(out):
    scene = bpy.context.scene
    rig = bpy.data.objects["Bear rig"]
    rig.data.pose_position = "REST"
    fur = bpy.data.objects["Bear fur cards"]
    bpy.context.view_layer.update()
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    scene.cycles.seed = 7
    scene.cycles.use_animated_seed = False
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 2
    scene.render.resolution_x = 1100
    scene.render.resolution_y = 900
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.image_settings.color_depth = "8"
    scene.world = bpy.data.worlds.new("PB02 neutral world")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (.45,.45,.45,1)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = .6
    target = Vector((0,0,.40))
    for name, pos, energy, size in (("Key",(1,-1,2),120,2),
                                     ("Fill",(-1,-.4,1),75,2),
                                     ("Rim",(0,1,1.8),100,1.5)):
        data = bpy.data.lights.new(name,"AREA")
        data.energy, data.shape, data.size = energy,"DISK",size
        obj = bpy.data.objects.new(name,data)
        scene.collection.objects.link(obj)
        obj.location = pos
        obj.rotation_euler = (target-obj.location).to_track_quat("-Z","Y").to_euler()
    data = bpy.data.cameras.new("Matched camera")
    camera = bpy.data.objects.new("Matched camera",data)
    scene.collection.objects.link(camera)
    data.type, data.ortho_scale = "ORTHO",1.65
    scene.camera = camera
    clay = bpy.data.materials.new("Neutral skin clay")
    clay.diffuse_color = (.55,.55,.55,1)
    clay.use_nodes = True
    clay.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (.55,.55,.55,1)
    clay.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = .8
    for view, direction in (("front",(0,-1,0)),("side",(1,0,0)),
                            ("rear",(0,1,0)),("three-quarter",(1,-1,.18))):
        camera.location = target + Vector(direction).normalized()*3
        camera.rotation_euler = (target-camera.location).to_track_quat("-Z","Y").to_euler()
        for mode in ("clay","coat"):
            fur.hide_render = mode == "clay"
            scene.view_layers[0].material_override = clay if mode == "clay" else None
            scene.render.filepath = str(out / f"{view}-{mode}.png")
            bpy.ops.render.render(write_still=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out",required=True,type=Path)
    parser.add_argument("--expected-head",required=True)
    parser.add_argument("--variant",choices=("baseline","pb02","pb02-v2"),required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    head = subprocess.check_output(["git","-C",str(REPO),"rev-parse","HEAD"],text=True).strip()
    if head != args.expected_head:
        parser.error("Checkout does not match expected head")
    if subprocess.check_output(["git","-C",str(REPO),"status","--porcelain"],text=True).strip():
        parser.error("Review requires a clean checkout")
    if bpy.app.version != (4,5,14):
        parser.error("Use pinned Blender 4.5.14")
    out = args.out.resolve()
    if out == REPO or REPO in out.parents:
        parser.error("Generate drafts outside repository")
    out.mkdir(parents=True,exist_ok=False)
    if args.variant == "pb02":
        bear.field = review_field(bear.field,bear_rig.SHIFT)
    elif args.variant == "pb02-v2":
        sys.path.insert(0, str(HERE.parent / "torso-v2"))
        from adult_body_profile import review_field as adult_field
        bear.field = adult_field(bear.field, bear_rig.SHIFT)
    facts = worker.build("polar-bear-cub",out)
    render(out)
    report = {"head":head,"variant":args.variant,"facts":facts,
              "hashes":{p.name:sha(p) for p in sorted(out.iterdir()) if p.is_file()},
              "scope":"regenerated producer draft; not owner-approved GLB, production or independent acceptance"}
    (out/"report.json").write_text(json.dumps(report,indent=2)+"\n")


if __name__ == "__main__":
    main()
