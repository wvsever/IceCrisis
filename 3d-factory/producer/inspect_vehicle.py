"""Headless CPU Cycles inspection of an original vehicle GLB, not game evidence.

blender -b --factory-startup --python-exit-code 1 -P inspect_vehicle.py -- \
    --glb FILE --manifest FILE --out NEW_DIR
"""
import argparse
import hashlib
import json
import math
from pathlib import Path
import struct
import sys
import time

# Runtime axes: metres, +Y up, +Z front. Camera values are fixed for matched
# comparisons, rather than automatically reframing each candidate.
VIEWS = {
    "front": ((0, 1.65, 8), (0, 1.0, 0), 35),
    "front-quarter": ((5.8, 2.8, 7.2), (0, 1.05, 0), 35),
    "side": ((9, 1.6, 0), (0, 1.05, 0), 38),
    "rear": ((0, 1.65, -8), (0, 1.0, 0), 35),
    "rear-above": ((4.8, 6, -6.5), (0, 1, 0), 38),
    "overhead": ((0, 9.5, 0.001), (0, 0, 0), 44),
    "front-detail": ((1.8, 1.6, 4.8), (.55, 1.05, 2.3), 34),
    "wheel-detail": ((2.5, .65, 2.3), (.87, .43, 1.62), 40),
}
PARTS = {"body", "wheel", "steering", "body-lod1", "wheel-lod1"}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read_source(glb, manifest):
    data = glb.read_bytes()
    meta = json.loads(manifest.read_text(encoding="utf-8"))
    if meta["sha256"] != digest(data) or meta["bytes"] != len(data):
        raise ValueError("GLB does not match manifest")
    magic, version, total, length, kind = struct.unpack_from("<5I", data)
    if (magic, version, total, kind) != (0x46546C67, 2, len(data), 0x4E4F534A):
        raise ValueError("Invalid GLB header")
    doc = json.loads(data[20:20 + length])
    nodes = doc["nodes"]
    if {n["name"] for n in nodes} != PARTS or len(nodes) != len(PARTS):
        raise ValueError("Unexpected vehicle part contract")
    for name in ("axleFront", "axleRear", "steering"):
        anchor = meta["anchors"][name]
        if len(anchor) != 3 or not all(math.isfinite(x) for x in anchor):
            raise ValueError("Invalid mount: " + name)
    return meta


def mounts(meta):
    anchors = meta["anchors"]
    wheels = [(sign * x, y, z) for x, y, z in
              (anchors["axleFront"], anchors["axleRear"]) for sign in (1, -1)]
    return wheels, tuple(anchors["steering"])


def settings(args):
    width, height = (int(x) for x in args.size.split("x"))
    names = args.views.split(",") if args.views else list(VIEWS)
    if not (64 <= width <= 3840 and 64 <= height <= 2160 and
            1 <= args.samples <= 512 and 1 <= args.threads <= 32):
        raise ValueError("Invalid render budget")
    if len(set(names)) != len(names) or not set(names) <= VIEWS.keys():
        raise ValueError("Invalid or duplicate camera name")
    return width, height, names


def render(args):
    import bpy
    from mathutils import Matrix, Vector

    width, height, names = settings(args)
    meta = read_source(args.glb, args.manifest)
    args.out.mkdir(parents=True, exist_ok=False)
    started = time.perf_counter()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    bpy.ops.import_scene.gltf(filepath=str(args.glb.resolve()), merge_vertices=False)
    roots = {name: bpy.data.objects.get(name) for name in PARTS}
    if any(obj is None or obj.parent is not None for obj in roots.values()):
        raise RuntimeError("Missing or non-root imported vehicle part")
    bpy.context.view_layer.update()

    def bl(p):
        return Vector((p[0], -p[2], p[1]))

    def meshes(root):
        return [o for o in [root, *root.children_recursive] if o.type == "MESH"]

    def instance(root, label, position, tilt=0):
        source = meshes(root)
        if not source:
            raise RuntimeError("No mesh for " + label)
        transform = Matrix.Translation(bl(position)) @ Matrix.Rotation(tilt, 4, "X")
        for obj in source:
            copy = bpy.data.objects.new(label + "/" + obj.name, obj.data)
            scene.collection.objects.link(copy)
            copy.matrix_world = transform @ obj.matrix_world

    wheels, steering = mounts(meta)
    for i, position in enumerate(wheels):
        instance(roots["wheel"], "wheel-" + str(i), position)
    instance(roots["steering"], "steering-mounted", steering, .5)
    for name in PARTS - {"body"}:
        for obj in [roots[name], *roots[name].children_recursive]:
            obj.hide_render = True

    # Neutral photographic studio reference, no runtime snow, livery, bear,
    # weather or gameplay. Imported GLB materials remain unmodified.
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -.012))
    ground = bpy.data.materials.new("neutral-ground")
    ground.diffuse_color = (.18, .18, .18, 1)
    bpy.context.object.data.materials.append(ground)
    world = bpy.data.worlds.new("neutral-studio")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (.7, .75, .8, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = .35
    for name, pos, power, size in (
        ("key", (4, 6, 3), 2300, 6),
        ("fill", (-4, 4, 1), 1100, 5),
        ("rim", (1, 5, -5), 1700, 4),
    ):
        light = bpy.data.lights.new(name, "AREA")
        light.energy, light.shape, light.size = power, "DISK", size
        obj = bpy.data.objects.new(name, light)
        scene.collection.objects.link(obj)
        obj.location = bl(pos)
        obj.rotation_euler = (bl((0, 1, 0)) - obj.location).to_track_quat("-Z", "Y").to_euler()

    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = args.samples
    scene.cycles.seed = 1
    scene.cycles.use_denoising = True
    scene.cycles.use_adaptive_sampling = False
    scene.render.threads_mode = "FIXED"
    scene.render.threads = args.threads
    scene.render.resolution_x, scene.render.resolution_y = width, height
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    camera = bpy.data.objects.new("inspection", bpy.data.cameras.new("inspection"))
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.data.sensor_fit = "VERTICAL"
    camera.data.clip_start = .01
    receipt = {"assetId": meta["id"], "glbSha256": meta["sha256"],
               "manifestSha256": digest(args.manifest.read_bytes()),
               "workerSha256": digest(Path(__file__).read_bytes()),
               "renderer": scene.render.engine, "device": scene.cycles.device,
               "blender": bpy.app.version_string, "size": [width, height],
               "samples": args.samples, "seed": 1, "threads": args.threads,
               "profile": "neutral-studio", "pictures": []}
    for name in names:
        eye, target, fov = VIEWS[name]
        camera.location = bl(eye)
        camera.rotation_euler = (bl(target) - camera.location).to_track_quat("-Z", "Y").to_euler()
        camera.data.angle = math.radians(fov)
        path = args.out / (name + ".png")
        scene.render.filepath = str(path.resolve())
        t = time.perf_counter()
        bpy.ops.render.render(write_still=True)
        data = path.read_bytes()
        if data[:8] != b"\x89PNG\r\n\x1a\n" or struct.unpack_from(">II", data, 16) != (width, height):
            raise RuntimeError("Unexpected PNG output")
        receipt["pictures"].append({"name": name, "path": path.name, "sha256": digest(data),
                                    "bytes": len(data), "eye": eye, "target": target,
                                    "verticalFov": fov, "seconds": time.perf_counter() - t})
    receipt["seconds"] = time.perf_counter() - started
    (args.out / "receipt.json").write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("glb", "manifest", "out"):
        parser.add_argument("--" + name, type=Path, required=True)
    parser.add_argument("--views", default="")
    parser.add_argument("--size", default="1280x720")
    parser.add_argument("--samples", type=int, default=32)
    parser.add_argument("--threads", type=int, default=2)
    render(parser.parse_args(sys.argv[sys.argv.index("--") + 1:]))
