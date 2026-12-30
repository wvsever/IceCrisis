"""Inspection renders of the material tile sets with Cycles on the CPU.

    blender -b --factory-startup -P blender_materials_inspect.py -- \\
        --materials DIR --out DIR [--only af-rock] [--samples 32] [--threads 2]

For each material it renders <name>-block.png (one flat tile plus a sphere,
normal-mapped only, as the runtime shows it) and <name>-tiled.png (a flat 3x3 repeat seen at a slant), in neutral
light with the Standard view transform. The tiled view shows the raw repeat,
without the runtime macro variation.
"""
import argparse
import json
import math
import sys
import time
from pathlib import Path

import bpy


def image_node(nodes, folder, entry, vector, links):
    node = nodes.new("ShaderNodeTexImage")
    node.image = bpy.data.images.load(str(folder / entry["path"]))
    node.image.colorspace_settings.name = "sRGB" if entry["colorSpace"] == "srgb" else "Non-Color"
    links.new(vector, node.inputs["Vector"])
    return node


def make_material(folder, item):
    material = bpy.data.materials.new(item["name"])
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    shader = nodes["Principled BSDF"]
    uv = nodes.new("ShaderNodeUVMap").outputs["UV"]
    maps, scalars = item["maps"], item["scalars"]
    colour = image_node(nodes, folder, maps["baseColor"], uv, links)
    links.new(colour.outputs["Color"], shader.inputs["Base Color"])
    split = nodes.new("ShaderNodeSeparateColor")
    links.new(image_node(nodes, folder, maps["orm"], uv, links).outputs["Color"], split.inputs["Color"])
    links.new(split.outputs["Green"], shader.inputs["Roughness"])
    normal = nodes.new("ShaderNodeNormalMap")
    normal.uv_map = "UVMap"
    normal.inputs["Strength"].default_value = scalars["normalStrength"]
    links.new(image_node(nodes, folder, maps["normal"], uv, links).outputs["Color"], normal.inputs["Color"])
    links.new(normal.outputs["Normal"], shader.inputs["Normal"])
    shader.inputs["IOR"].default_value = scalars["ior"]
    return material


def plane(name, metres, tile, material, origin=(0.0, 0.0)):
    """Flat square in XY with UVs in metres / tileMetres."""
    h = metres / 2
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(-h, -h, 0), (h, -h, 0), (h, h, 0), (-h, h, 0)], [], [(0, 1, 2, 3)])
    layer = mesh.uv_layers.new(name="UVMap")
    for loop, corner in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
        layer.data[loop].uv = [origin[k] + corner[k] * metres / tile for k in (0, 1)]
    mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def sphere(radius, tile, material, location):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=48, radius=radius, location=location)
    obj = bpy.context.object
    for data in obj.data.uv_layers["UVMap"].data:
        data.uv = (data.uv[0] * round(2 * math.pi * radius / tile + 0.5), data.uv[1] * math.pi * radius / tile)
    obj.data.materials.append(material)
    bpy.ops.object.shade_smooth()


def setup(args, sun_strength, sky):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = args.samples
    scene.cycles.seed = 1
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 4
    scene.render.threads_mode = "FIXED"
    scene.render.threads = args.threads
    scene.render.resolution_x, scene.render.resolution_y = args.size
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("neutral")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (sky, sky, sky, 1)
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = sun_strength
    sun.data.angle = math.radians(3)
    sun.rotation_euler = (math.radians(52), 0, math.radians(-50))
    scene.collection.objects.link(sun)
    return scene


def aim(scene, position, target, fov):
    from mathutils import Vector

    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    camera.data.angle = math.radians(fov)
    camera.location = position
    camera.rotation_euler = (Vector(target) - Vector(position)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(camera)
    scene.camera = camera


def render(scene, path):
    scene.render.filepath = str(path)
    start = time.perf_counter()
    bpy.ops.render.render(write_still=True)
    print(f"{path.name}: measured {time.perf_counter() - start:.1f} s", flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--materials", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--only")
    parser.add_argument("--samples", type=int, default=32)
    parser.add_argument("--threads", type=int, default=2)
    parser.add_argument("--size", type=int, nargs=2, default=(1280, 800))
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])
    manifest = json.loads((args.materials / "materials.json").read_text("utf-8"))
    args.out.mkdir(parents=True, exist_ok=True)
    found = [m for m in manifest["materials"] if args.only in (None, m["name"])]
    if not found:
        parser.error(f"no material named {args.only}")
    for item in found:
        tile = item["tileMetres"]
        cliff = item["name"] in ("af-rock", "af-glacial-ice")

        scene = setup(args, 2.2, 0.35)
        material = make_material(args.materials, item)
        if cliff:
            wall = plane("wall", tile, tile, material)
            wall.rotation_euler = (math.radians(90), 0, 0)
            wall.location = (0, 0, tile / 2)
            sphere(1.4, tile, material, (tile * 0.30, -3.2, 1.6))
            aim(scene, (-2.8, -9.5, 2.6), (0.3, 0, 3.4), 50)
        else:
            plane("ground", tile, tile, material)
            sphere(0.7, tile, material, (1.3, 1.2, 0.72))
            aim(scene, (-1.3, -4.4, 1.7), (0.2, 0.0, 0.1), 50)
        render(scene, args.out / f"{item['name']}-block.png")

        scene = setup(args, 2.2, 0.35)
        flat = plane("tiled", 3 * tile, tile, make_material(args.materials, item))
        if cliff:
            flat.rotation_euler = (math.radians(90), 0, 0)
            aim(scene, (-1.2 * tile, -2.6 * tile, 0), (0, 0, 0), 62)
        else:
            aim(scene, (0, -2.3 * tile, 1.5 * tile), (0, -0.2 * tile, 0), 62)
        render(scene, args.out / f"{item['name']}-tiled.png")


if __name__ == "__main__":
    main()
