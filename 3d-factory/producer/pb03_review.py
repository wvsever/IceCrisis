"""Generate original matched clay/wire evidence, outside the repository.

Run with Blender 4.5 in background mode. This evaluates the procedural source
on the selected checkout, NOT the owner-approved runtime GLB or editable master.
No fur, textures, eye/nose detail meshes or animation are included.
"""
import argparse
import json
import hashlib
import subprocess
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]
import bear
import bear_face
import core
from bear_rig import EYE, SHIFT
from factory_paths import ASSETS, ROOT
DEV = ASSETS / "development/assets/polar-bear-cub/pb-03/head-v4"
sys.path.insert(0, str(DEV.parent / "head-v3"))
sys.path.insert(0, str(DEV))
from head_profile import audited_sculpt
from head_profile_v4 import sculpt


def mesh_for(field, step):
    v, q = core.surface_nets(field, (-.27, -.02, -.72), (.27, .82, .62), step)
    v, q = core.largest_component(v, q)
    return v, q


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
    clay.use_nodes = True
    clay.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = (.66, .66, .66, 1)
    clay.node_tree.nodes.get("Principled BSDF").inputs["Roughness"].default_value = .85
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
    # Match the repository's existing CPU-only evidence renderers. No
    # OpenGL/Workbench context or paid graphics runner is required.
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 12
    scene.cycles.seed = 17
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 1600
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "AgX"
    # V2 review was nearly white; retain a neutral clay with clearer form.
    scene.view_settings.exposure = -1.0
    scene.world = bpy.data.worlds.new("PB03 neutral environment")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (.32, .32, .32, 1)
    bg.inputs[1].default_value = .55
    # Fixed world-space neutral lighting, identical for both variants.
    target = bear.reach(np.array([[0., .675, .375]]))[0]
    for name, pos, energy, size in (
        ("Key", (.65, 1.35, 1.05), 100, .75),
        ("Fill", (-.65, 1.00, .85), 55, .8),
        ("Rim", (.10, 1.2, -.15), 65, .6),
    ):
        data = bpy.data.lights.new(name, "AREA")
        data.energy, data.shape, data.size = energy, "DISK", size
        light = bpy.data.objects.new(name, data)
        bpy.context.collection.objects.link(light)
        light.location = pos
        light.rotation_euler = (Vector(target) - light.location).to_track_quat("-Z", "Y").to_euler()
    wire = obj.copy()
    wire.data = obj.data.copy()
    bpy.context.collection.objects.link(wire)
    dark = bpy.data.materials.new("Topology lines")
    dark.diffuse_color = (.04, .04, .04, 1)
    dark.use_nodes = True
    dark.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = (.04, .04, .04, 1)
    wire.data.materials.clear()
    wire.data.materials.append(dark)
    mod = wire.modifiers.new("Quad edge overlay", "WIREFRAME")
    mod.thickness = .00055
    mod.offset = 1.
    mod.use_replace = True
    for view, direction in (("front", (0, 0, 1)), ("side", (1, 0, 0)),
                            ("three-quarter", (1, .10, 1))):
        camera = camera_for(scene, direction, target)
        for mode in ("clay", "wire"):
            wire.hide_render = mode != "wire"
            scene.render.filepath = str(out / f"{variant}-{view}-{mode}.png")
            bpy.ops.render.render(write_still=True)
        bpy.data.objects.remove(camera, do_unlink=True)


def save_component(baseline, candidate, quads, out, head, audit):
    """Editable original skin-envelope mesh with a reversible PB03 shape key.

    This is not a recovered canonical master or an integration-ready rig.
    """
    out.mkdir(parents=True, exist_ok=False)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    obj = object_for(baseline, quads)
    obj.name = "PB03 DEV skin envelope"
    obj.shape_key_add(name="Basis")
    key = obj.shape_key_add(name="PB03 head-v4")
    for item, xyz in zip(key.data, candidate):
        item.co = xyz
    key.value = 1.
    obj["source_head"] = head
    obj["scope"] = "Review-only regenerated unrigged envelope; producer Y-up"
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    blend = out / "pb03-head-v4.blend"
    bpy.ops.wm.save_as_mainfile(filepath=str(blend), compress=False)
    bpy.ops.wm.open_mainfile(filepath=str(blend))
    loaded = bpy.data.objects["PB03 DEV skin envelope"]
    keys = loaded.data.shape_keys.key_blocks
    if len(loaded.data.vertices) != len(baseline) or len(loaded.data.polygons) != len(quads):
        raise ValueError("Saved component topology counts changed")
    if len(keys) != 2 or keys["PB03 head-v4"].value != 1.:
        raise ValueError("Saved component shape key missing")
    for name, expected in (("Basis", baseline), ("PB03 head-v4", candidate)):
        actual = np.asarray([tuple(v.co) for v in keys[name].data])
        if not np.allclose(actual, expected, rtol=0, atol=1e-7):
            raise ValueError("Saved component coordinates changed: " + name)
    faces = np.asarray([tuple(p.vertices) for p in loaded.data.polygons])
    if not np.array_equal(faces, quads):
        raise ValueError("Saved component face indices changed")
    (out / "component.json").write_text(json.dumps({
        "head": head, "revision": "head-v4", "blender": bpy.app.version_string,
        "scope": "regenerated unrigged skin envelope; not approved or accepted",
        "vertices": len(baseline), "quads": len(quads),
        "bytes": blend.stat().st_size, "sha256": hashlib.sha256(blend.read_bytes()).hexdigest(),
        "max_displacement_m": float(np.linalg.norm(candidate-baseline,axis=1).max()),
        "mesh_audit": audit,
        "reopened_and_verified": True,
    }, indent=2) + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--revision", required=True, help="Exact checked-out Git revision")
    parser.add_argument("--step", type=float, default=.004)
    parser.add_argument("--component-out", type=Path, help="Optional separate editable review component directory")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    if not .003 <= args.step <= .006:
        parser.error("step must be between .003 and .006 metres")
    out = args.out.resolve()
    repo = ROOT
    head = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=repo, text=True).strip()
    if head != args.revision:
        parser.error("revision must match the actual checkout")
    if subprocess.check_output(["git", "status", "--porcelain", "--untracked-files=no"], cwd=repo, text=True).strip():
        parser.error("tracked checkout must be clean")
    if out == repo or repo in out.parents:
        parser.error("review evidence must be generated outside the repository")
    out.mkdir(parents=True, exist_ok=True)
    if any(out.iterdir()):
        parser.error("output directory must be empty")
    component_out = args.component_out.resolve() if args.component_out else None
    if component_out and (component_out == repo or repo in component_out.parents or component_out == out or out in component_out.parents or component_out in out.parents):
        parser.error("component output must be separate and outside the repository")
    stats = {"schema": "pb03-envelope-review-v1", "head": head, "step_m": args.step,
             "blender": bpy.app.version_string, "engine": "CYCLES", "device": "CPU",
             "evidence_type": "procedural skin envelope; not runtime or editable-master evidence",
             "variants": {}}
    stats["component_revision"] = "head-v4"
    source, q = mesh_for(bear.field, args.step)
    altered = sculpt(source, SHIFT, EYE, bear_face.mouth)
    baseline, target = bear.reach(source), bear.reach(altered)
    candidate, stats["mesh_audit"] = audited_sculpt(baseline, target, q)
    for name, v in (("baseline", baseline), ("pb03", candidate)):
        if not np.isfinite(v).all() or len(q) == 0:
            raise ValueError(f"{name}: invalid mesh")
        stats["variants"][name] = {"vertices": len(v), "quads": len(q)}
        render(v, q, name, out)
    if component_out:
        save_component(baseline, candidate, q, component_out, head, stats["mesh_audit"])
    stats["images"] = {p.name: {"bytes": p.stat().st_size, "sha256": hashlib.sha256(p.read_bytes()).hexdigest()}
                       for p in sorted(out.glob("*.png"))}
    (out / "report.json").write_text(json.dumps(stats, indent=2) + "\n")


if __name__ == "__main__":
    main()
