"""Generate a review-only rest-pose Blender shape-key experiment.

No runtime export, physics integration, canonical asset mutation or acceptance.
"""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys

import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
REPO = next(p for p in HERE.parents if (p / ".git").exists())
sys.path.insert(0,str(REPO/"games/arctic-leap/factory/producer"))
import bear
import bear_rig
import blender_io
# Blender's -P launcher does not add the script directory to sys.path.
sys.path.insert(0, str(HERE))
from review_metrics import claw_groups, strain
sys.path.insert(0,str(HERE.parent/"paw-load-v1"))
from paw_load import deform, rigid_attachment
sys.path.insert(0,str(HERE.parent/"limb-v1"))
from limb_profile import review_field
from mathutils import Vector
import bear_face


def render(out):
    scene = bpy.context.scene
    rig = bpy.data.objects["Bear rig"]
    rig.data.pose_position = "REST"
    fur = bpy.data.objects["Bear fur cards"]
    bpy.context.view_layer.update()
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 16
    scene.cycles.use_denoising = True
    scene.cycles.seed = 7
    scene.cycles.use_animated_seed = False
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 2
    scene.render.resolution_x = 900
    scene.render.resolution_y = 720
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.image_settings.color_depth = "8"
    scene.world = bpy.data.worlds.new("PB05 v2 neutral world")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (.45,.45,.45,1)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = .6
    target = Vector((0,0,.40))
    for name, pos, energy, size in (("Key",(1,-1,2),120,2),
                                     ("Fill",(-1,-.4,1),75,2),
                                     ("Rim",(0,1,1.8),100,1.5),
                                     ("Sole fill",(0,0,-1),45,1.5)):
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
    # Blender coordinates: X lateral, -Y forward, Z up.
    # Fixed rest-space targets for comparable baseline/candidate views.
    views = (
        ("side", (0,0,.40), (1,0,0), 1.65),
        ("forelimbs", (0,-.025,.20), (1,-.35,.10), .55),
        ("hindlimbs", (0,.30,.20), (1,.30,.10), .55),
        ("front", (0,0,.23), (0,-1,.03), .85),
        ("rear", (0,0,.23), (0,1,.03), .85),
        ("sole", (0,0,.025), (.08,-.10,-1), .85),
    )
    for view, aim, direction, scale in views:
        target = Vector(aim)
        data.ortho_scale = scale
        camera.location = target + Vector(direction).normalized()*3
        camera.rotation_euler = (target-camera.location).to_track_quat("-Z","Y").to_euler()
        for mode in ("clay","coat"):
            fur.hide_render = mode == "clay"
            scene.view_layers[0].material_override = clay if mode == "clay" else None
            scene.render.filepath = str(out / f"{view}-{mode}.png")
            bpy.ops.render.render(write_still=True)



def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out",type=Path,required=True)
    parser.add_argument("--expected-head",required=True)
    parser.add_argument("--load",type=float,choices=(0.,.5,1.),required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    head = subprocess.check_output(["git","-C",str(REPO),"rev-parse","HEAD"],text=True).strip()
    if head != args.expected_head or subprocess.check_output(
            ["git","-C",str(REPO),"status","--porcelain"],text=True).strip():
        parser.error("Exact clean checkout required")
    if bpy.app.version != (4,5,14):
        parser.error("Use pinned Blender 4.5.14")
    out = args.out.resolve()
    if out == REPO or REPO in out.parents:
        parser.error("Generate review outside repository")
    out.mkdir(parents=True,exist_ok=False)
    bear.field = review_field(bear.field,bear_rig.SHIFT)
    facts = bear.build()
    rig = bpy.data.objects["Bear rig"]
    rig.data.pose_position = "REST"
    objects = [bpy.data.objects[n] for n in ("Bear body","Bear fur cards","Bear eyes and claws")]
    keys = []
    stats = {}
    for obj in objects:
        if obj.data.shape_keys is not None:
            raise ValueError("Unexpected existing shape keys")
        obj.shape_key_add(name="Basis")
        raw = np.empty(len(obj.data.vertices)*3,np.float32)
        obj.data.vertices.foreach_get("co",raw)
        p = raw.reshape(-1,3) @ blender_io.AXES
        stats[obj.name] = {}
        obj.data.calc_loop_triangles()
        triangles = np.array([tuple(t.vertices) for t in obj.data.loop_triangles],dtype=int)
        details = obj.name == "Bear eyes and claws"
        groups = []
        if details:
            if obj.data.materials[1].name != "bear-claw":
                raise ValueError("Unexpected detail material layout")
            ids = sorted({i for poly in obj.data.polygons if poly.material_index == 1 for i in poly.vertices})
            groups = claw_groups(p,ids,bear_face.claws())
        for front,pivot,angle in ((True,bear_rig.WRIST,bear_rig.FORE_OUT),
                                   (False,bear_rig.ANKLE,bear_rig.HIND_OUT)):
            for side,label in ((1,"L"),(-1,"R")):
                name = ("fore" if front else "hind")+"."+label
                if details:
                    changed = p.copy()
                    joint = ("fingers." if front else "toes.")+label
                    for indices,owner,anchor in groups:
                        if owner == joint:
                            changed[indices] = rigid_attachment(p[indices],anchor,pivot,angle,side,front,1.)
                else:
                    changed = deform(p,pivot,angle,side,front,1.)
                delta = np.linalg.norm(changed-p,axis=1)
                key = obj.shape_key_add(name=name)
                key.data.foreach_set("co",(changed @ blender_io.AXES.T).astype(np.float32).ravel())
                keys.append((name,key))
                stats[obj.name][name] = {"affected":int(np.count_nonzero(delta>1e-10)),
                                         "maximumOffsetMetres":float(delta.max()),
                                         "strainAtFullLoad":strain(p,changed,triangles)}
                if details:
                    stats[obj.name][name]["clawsMatched"] = sum(owner == joint for _,owner,_ in groups)
    # Avoid duplicated cameras/lights from the limb-v1 renderer by building
    # one matched camera set ourselves through its single render call.
    # Save the editable rest experiment before adding diagnostic cameras.
    blender_io.save(out/"paw-load-review.blend")
    # Each invocation uses the same fixed cameras and an explicit review load.
    # The saved master always defaults to zero.
    for _,key in keys:
        key.value = args.load
    bpy.context.view_layer.update()
    render(out)
    report = {"head":head,"facts":facts,"meshDisplacement":stats,
              "renderLoad":args.load,"renderState":"all four paw loads equal; rigid claw root translations",
              "scope":"rest-only DEV shape experiment; no runtime export or animated contact evidence",
              "hashes":{p.name:hashlib.sha256(p.read_bytes()).hexdigest()
                        for p in sorted(out.iterdir()) if p.is_file()}}
    (out/"report.json").write_text(json.dumps(report,indent=2)+"\n")


if __name__ == "__main__":
    main()
