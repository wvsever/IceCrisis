"""Generate original matched clay/wire evidence, outside the repository.

Run with Blender 4.5 in background mode. This evaluates the procedural source
on the selected checkout, NOT the owner-approved runtime GLB or editable master.
No fur, textures, eye/nose detail meshes or animation are included.
"""
import argparse
import json
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bear
import bear_face
import core
from pb03_head import review_field


def mesh_for(field, step):
    v, q = core.surface_nets(field, (-.27, -.02, -.72), (.27, .82, .62), step)
    v, q = core.largest_component(v, q)
    return bear.reach(v), q


def object_for(v, q):
    data = bpy.data.meshes.new("PB03 skin envelope")
    data.from_pydata(v.tolist(), [], q.tolist())
    data.update()
    obj = bpy.data.objects.new("PB03 skin envelope", data)
    bpy.context.collection.objects.link(obj)
    for face in data.polygons:
        face.use_smooth = True
    clay = bpy.data.materials.new("Neutral clay")
    clay.diffuse_color = (.66, .66, .66, 1)
    data.materials.append(clay)
    return obj


def camera_for(scene, direction, target):
    camera = bpy.data.objects.new("Matched orthographic camera", bpy.data.cameras.new("PB03"))
    bpy.context.collection.objects.link(camera)
    back = Vector(direction).normalized()
    right = Vector((0, 1, 0)).cross(back).normalized()
    up = back.cross(right).normalized()
    camera.rotation_euler = Matrix((right, up, back)).transposed().to_euler()
    camera.location = Vector(target) + back * 2
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = .46
    scene.camera = camera
    return camera


def render(v, q, variant, out):
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    obj = object_for(v, q)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 1600
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    shade = scene.display.shading
    shade.light = "STUDIO"
    shade.color_type = "MATERIAL"
    shade.background_type = "WORLD"
    shade.show_shadows = True
    shade.show_cavity = True
    shade.cavity_type = "BOTH"
    wire = obj.copy()
    wire.data = obj.data.copy()
    bpy.context.collection.objects.link(wire)
    dark = bpy.data.materials.new("Topology lines")
    dark.diffuse_color = (.04, .04, .04, 1)
    wire.data.materials.clear()
    wire.data.materials.append(dark)
    mod = wire.modifiers.new("Quad edge overlay", "WIREFRAME")
    mod.thickness = .00055
    mod.offset = 1.
    mod.use_replace = True
    target = bear.reach(np.array([[0., .675, .375]]))[0]
    for view, direction in (("front", (0, 0, 1)), ("side", (1, 0, 0)),
                            ("three-quarter", (1, .10, 1))):
        camera = camera_for(scene, direction, target)
        for mode in ("clay", "wire"):
            wire.hide_render = mode != "wire"
            scene.render.filepath = str(out / f"{variant}-{view}-{mode}.png")
            bpy.ops.render.render(write_still=True)
        bpy.data.objects.remove(camera, do_unlink=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--revision", required=True, help="Exact checked-out Git revision")
    parser.add_argument("--step", type=float, default=.004)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    if not .003 <= args.step <= .006:
        parser.error("step must be between .003 and .006 metres")
    out = args.out.resolve()
    repo = Path(__file__).resolve().parents[4]
    if out == repo or repo in out.parents:
        parser.error("review evidence must be generated outside the repository")
    out.mkdir(parents=True, exist_ok=True)
    stats = {"source_revision_supplied": args.revision, "step_m": args.step,
             "evidence_type": "procedural skin envelope; not runtime or editable-master evidence",
             "variants": {}}
    for name, field in (("baseline", bear.field),
                        ("pb03", review_field(bear.field, bear_face.mouth))):
        v, q = mesh_for(field, args.step)
        if not np.isfinite(v).all() or len(q) == 0:
            raise ValueError(f"{name}: invalid mesh")
        stats["variants"][name] = {"vertices": len(v), "quads": len(q)}
        render(v, q, name, out)
    (out / "report.json").write_text(json.dumps(stats, indent=2) + "\n")


if __name__ == "__main__":
    main()
