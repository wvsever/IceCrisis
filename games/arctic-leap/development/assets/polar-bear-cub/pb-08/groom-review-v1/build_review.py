"""Generate original PB-08 DEV review assets with the pinned producer."""
import argparse
import json
from pathlib import Path
import subprocess
import sys

import bpy
import numpy as np
from mathutils import Vector

HERE = Path(__file__).resolve().parent
PROJECT = next(p for p in HERE.parents if p.name == "arctic-leap")
ROOT = PROJECT.parents[1]
PRODUCER = PROJECT / "factory" / "producer"
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(PRODUCER))
import bear_rig
import blender_io
import worker
from groom_statistics import decode_groom, regional_stats
from review_contract import FILES, MODES, PROFILE, RESOLUTION, VIEWS, require, sha, verify


def git(*args):
    return subprocess.check_output(["git", "-C", str(ROOT), *args], text=True).strip()


def inspect_groom(body, fur):
    mesh = body.data
    indices = np.empty(len(mesh.loops), dtype=np.int32)
    mesh.loops.foreach_get("vertex_index", indices)
    uv = []
    for name in ("ExtraA", "ExtraB"):
        require(mesh.uv_layers.get(name) is not None, "Missing " + name)
        values = np.empty(len(indices) * 2, dtype=np.float32)
        mesh.uv_layers[name].data.foreach_get("uv", values)
        uv.append(values.reshape(-1, 2))
    tips, clump = decode_groom(len(mesh.vertices), indices, *uv)
    points = np.array([tuple(body.matrix_world @ v.co) for v in mesh.vertices]) @ blender_io.AXES
    require(all(len(p.vertices) == 3 for p in fur.data.polygons), "Unexpected card topology")
    return {"units": "metres", "coordinateSpace": "export rest", "bodyVertices": len(points),
            "cardVertices": len(fur.data.vertices), "cardTriangles": len(fur.data.polygons),
            "regions": regional_stats(points, tips, clump),
            "notes": "Unique source vertices, includes bare features. Fixed coarse spatial bins; "
                     "not follicle density, physical hair counts or runtime shell measurements."}


def point_at(obj, target):
    obj.rotation_euler = (target - obj.location).to_track_quat("-Z", "Y").to_euler()


def render(out, rig, fur):
    scene = bpy.context.scene
    rig.data.pose_position = "REST"
    scene.frame_set(0)
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 8
    scene.cycles.seed = 0
    scene.cycles.use_denoising = True
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 4
    scene.render.resolution_x = scene.render.resolution_y = RESOLUTION
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.exposure = 0
    scene.view_settings.gamma = 1
    scene.world = bpy.data.worlds.new("PB08 neutral world")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (.22, .22, .22, 1)
    bg.inputs[1].default_value = .7
    light_records = []
    for name, pos, energy, size in (("Key", (2,-3,3), 280, 2.5),
                                    ("Fill", (-2,-1,2), 180, 2.5),
                                    ("Rim", (1,3,3), 220, 2.5)):
        lamp = bpy.data.lights.new(name, "AREA")
        lamp.energy, lamp.size = energy, size
        obj = bpy.data.objects.new(name, lamp)
        scene.collection.objects.link(obj)
        obj.location = pos
        point_at(obj, Vector((0,0,.4)))
        light_records.append({"name": name, "position": list(obj.location),
                              "rotation": list(obj.rotation_euler), "energy": energy, "size": size})
    camera = bpy.data.objects.new("PB08 camera", bpy.data.cameras.new("PB08 camera"))
    scene.collection.objects.link(camera)
    camera.data.type = "ORTHO"
    camera.data.clip_start, camera.data.clip_end = .01, 20
    scene.camera = camera
    clay = bpy.data.materials.new("PB08 neutral clay")
    clay.use_nodes = True
    shader = clay.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = (.48,.48,.48,1)
    shader.inputs["Roughness"].default_value = .8
    views = {}
    for name, (center, direction, scale) in VIEWS.items():
        target = Vector(blender_io.AXES @ bear_rig.reach(np.asarray(center) + bear_rig.SHIFT))
        camera.location = target + Vector(direction).normalized() * 3
        point_at(camera, target)
        camera.data.ortho_scale = scale
        bpy.context.view_layer.update()
        views[name] = {"target": list(target), "location": list(camera.location),
                       "rotation": list(camera.rotation_euler), "orthoScale": scale}
        for mode in MODES:
            fur.hide_render = mode != "cards-on"
            bpy.context.view_layer.material_override = clay if mode == "clay" else None
            scene.render.filepath = str(out / f"{name}-{mode}.png")
            require(bpy.ops.render.render(write_still=True) == {"FINISHED"}, "Render failed")
    return views, light_records


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expected-head", required=True)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    head = git("rev-parse", "HEAD")
    require(head == args.expected_head and not git("status", "--porcelain", "--untracked-files=no"),
            "Require exact clean tracked checkout")
    require(tuple(bpy.app.version) == (4,5,14), "Use Blender 4.5.14")
    out = args.out.resolve()
    require(out != ROOT and ROOT not in out.parents, "Output must be outside repository")
    out.mkdir(parents=True, exist_ok=False)
    reference = PROJECT / "game/public/models/polar-bear-cub.glb"
    reference_sha = sha(reference)
    source_hashes = {str(p.relative_to(ROOT)): sha(p) for p in sorted(
        list(PRODUCER.glob("*.py")) + list(HERE.glob("*.py")))}
    # Existing producer writes its uncompressed master, then exports that master.
    # Do not save scene changes made for review cameras back into it.
    facts = worker.build("polar-bear-cub", out)
    body = bpy.data.objects["Bear body"]
    fur = bpy.data.objects["Bear fur cards"]
    rig = bpy.data.objects["Bear rig"]
    rig.data.pose_position = "REST"
    bpy.context.view_layer.update()
    stats = inspect_groom(body, fur)
    (out / "groom-statistics.json").write_text(json.dumps(stats, indent=2, allow_nan=False)+"\n")
    views, lights = render(out, rig, fur)
    require(sha(reference) == reference_sha, "Registered reference bytes changed")
    report = {"head": head, "profile": PROFILE, "stage": "DEV_COMPONENT_REVIEW",
              "asset": "polar-bear-cub", "blender": ".".join(map(str,bpy.app.version)),
              "sourceHashes": source_hashes, "referenceRuntimeSHA256": reference_sha,
              "referenceRuntimeGitBlob": git("rev-parse", head+":"+str(reference.relative_to(ROOT))),
              "facts": facts, "views": views, "lights": lights,
              "render": {"engine": "CYCLES", "device": "CPU", "samples": 8, "seed": 0,
                         "resolution": [RESOLUTION, RESOLUTION], "viewTransform": "AgX",
                         "exposure": 0, "gamma": 1, "pose": "REST"},
              "runtimeShellsMeasured": False, "wetSnowMeasured": False, "artisticAcceptance": False,
              "sourceKind": "regenerated producer draft, not recovered registered master",
              "files": {name: {"sha256": sha(out/name), "bytes": (out/name).stat().st_size}
                        for name in sorted(FILES)}}
    (out / "report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
    verify(out, head)


if __name__ == "__main__":
    main()
