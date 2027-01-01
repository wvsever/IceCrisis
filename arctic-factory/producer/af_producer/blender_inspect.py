"""Neutral diagnostics and editable master, run by Blender:

blender -b --factory-startup -P blender_inspect.py -- --in BUILD --out DIR
    [--lod 0|1|2|mixed] [--views a,b] [--samples 12] [--size 960x540] [--clay] [--no-master]

Diagnostics use mask-driven neutral shading, not the Factory PBR sets.
"""
import argparse
import json
import math
import os
import sys
import time

import bpy
from mathutils import Vector

ap = argparse.ArgumentParser()
ap.add_argument("--in", dest="src", required=True)
ap.add_argument("--out", required=True)
ap.add_argument("--lod", default="0")
ap.add_argument("--views", default="")
ap.add_argument("--samples", type=int, default=12)
ap.add_argument("--size", default="960x540")
ap.add_argument("--threads", type=int, default=2)
ap.add_argument("--clay", action="store_true")
ap.add_argument("--no-master", action="store_true")
a = ap.parse_args(sys.argv[sys.argv.index("--") + 1:])
os.makedirs(a.out, exist_ok=True)
T0 = time.perf_counter()


def bl(p):                                     # runtime -> Blender axes
    return Vector((p[0], -p[2], p[1]))


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
sources = [("AF-TERRAIN-001", "terrain"), ("AF-GLACIER-001", "glacier"), ("AF-SEAICE-001", "seaice")]
for asset, stem in sources:
    metadata = os.path.join(a.src, asset, f"{stem}.json")
    if not os.path.exists(metadata):
        continue
    with open(metadata, encoding="utf-8") as f:
        records = json.load(f)["files"]
    for lod in ("0", "1", "2") if a.lod == "mixed" else (a.lod,):
        paths = [os.path.join(a.src, item["path"]) for item in records if item["lod"] == int(lod)]
        if not paths:
            continue
        col = bpy.data.collections.new(f"{asset} lod{lod}"); scene.collection.children.link(col)
        for path in paths:
            before = set(bpy.data.objects)
            bpy.ops.import_scene.gltf(filepath=path, merge_vertices=False)
            for o in set(bpy.data.objects) - before:
                if a.lod == "mixed" and stem != "seaice":   # checkerboard of levels exposes any crack
                    ix, iz = (int(v) for v in o.name.split("/")[1].split("_")[1:3])
                    if (ix + 2 * iz) % 3 != int(lod):
                        bpy.data.objects.remove(o); continue
                for c in o.users_collection:
                    c.objects.unlink(o)
                col.objects.link(o)


def shader(name, rock, ice, rough):
    # every imported file brings its own copy (af-rock, af-rock.001, ...)
    for m in [m for m in bpy.data.materials if m.name.split(".")[0] == name]:
        shade(m, name, rock, ice, rough)


def shade(m, name, rock, ice, rough):
    m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    N = nt.nodes.new; L = nt.links.new
    out, b = N("ShaderNodeOutputMaterial"), N("ShaderNodeBsdfPrincipled")
    L(b.outputs[0], out.inputs[0])
    at = N("ShaderNodeAttribute"); at.attribute_name = "_AFMASK"
    sep = N("ShaderNodeSeparateColor"); L(at.outputs["Color"], sep.inputs[0])

    def mix(f, c1, c2):
        n = N("ShaderNodeMix"); n.data_type = "RGBA"
        for s, v in ((n.inputs[0], f), (n.inputs[6], c1), (n.inputs[7], c2)):
            if hasattr(v, "links"):
                L(v, s)
            else:
                s.default_value = v
        return n.outputs[2]
    base = ice if ice else rock
    if a.clay:
        col = (.45, .45, .45, 1)
    else:
        dark = tuple(v * .45 for v in base[:3]) + (1,)
        col = mix(sep.outputs[2], base, dark)
        if name == "af-glacial-ice":           # low AO without a crevasse means debris
            col = mix(at.outputs["Alpha"], (.13, .12, .11, 1), col)
        col = mix(sep.outputs[0], col, (.83, .86, .90, 1))
        g = N("ShaderNodeMix"); g.data_type = "RGBA"; g.blend_type = "MULTIPLY"; g.inputs[0].default_value = .55
        c = N("ShaderNodeCombineColor")
        for i in range(3):
            L(sep.outputs[1], c.inputs[i])
        L(col, g.inputs[6]); L(c.outputs[0], g.inputs[7]); col = g.outputs[2]
    if hasattr(col, "links"):
        L(col, b.inputs["Base Color"])
    else:
        b.inputs["Base Color"].default_value = col
    b.inputs["Roughness"].default_value = rough


shader("af-rock", (.17, .145, .125, 1), None, .95)
shader("af-glacial-ice", None, (.50, .68, .78, 1), .5)
shader("af-sea-ice", None, (.60, .72, .78, 1), .5)

meta = {}
p = os.path.join(a.src, "AF-SEAICE-001", "seaice.json")
if os.path.exists(p):
    meta = json.load(open(p))
    lod = "0" if a.lod == "mixed" else a.lod
    col = bpy.data.collections.new("placements"); scene.collection.children.link(col)
    for i, q in enumerate(meta["placements"]):
        src = bpy.data.objects.get(f"AF-SEAICE-001/{q['part']}/lod{lod}")
        o = bpy.data.objects.new(f"floe_{i:04d}", src.data); col.objects.link(o)
        o.location = bl((q["x"], 0, q["z"])); o.rotation_euler = (0, 0, q["yawRadians"]); o.scale = (q["scale"],) * 3
    for o in list(bpy.data.objects):           # keep library meshes, hide them at the origin
        if o.name.startswith("AF-SEAICE-001/"):
            o.hide_render = True; o.hide_viewport = True

wm = bpy.data.meshes.new("water")
s = 30000
wm.from_pydata([(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [], [(0, 1, 2, 3)])
water = bpy.data.objects.new("diagnostic-water", wm); scene.collection.objects.link(water)
m = bpy.data.materials.new("diagnostic-water"); m.use_nodes = True
b = m.node_tree.nodes["Principled BSDF"]
b.inputs["Base Color"].default_value = (.012, .035, .045, 1); b.inputs["Roughness"].default_value = .16
wm.materials.append(m)

w = bpy.data.worlds.new("neutral"); scene.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (.62, .70, .80, 1)
w.node_tree.nodes["Background"].inputs[1].default_value = .75
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); scene.collection.objects.link(sun)
sun.data.energy = 2.6; sun.data.angle = math.radians(2)
sun.rotation_euler = bl((-.55, .55, .55)).to_track_quat("Z", "Y").to_euler()

cx = 0
tj = os.path.join(a.src, "AF-TERRAIN-001", "terrain.json")
line = {q[1]: q[0] for q in json.load(open(tj))["centreline"]} if os.path.exists(tj) else {}


def c(z):
    return line.get(float(round(z / 100) * 100), 0.0)


VIEWS = {  # id: eye, target (runtime space), vertical fov
    "overview": ((c(900) + 250, 420, 1000), (c(-5000), 180, -5000), 42),
    "waterline": ((c(-600), 4, -600), (c(-4200), 230, -4200), 50),
    "west_wall": ((c(-3000) + 200, 30, -3000), (c(-3700) - 900, 420, -3900), 55),
    "east_wall": ((c(-2400) - 250, 30, -2400), (c(-3300) + 900, 380, -3300), 55),
    "glacier": ((c(-5700) + 60, 28, -5700), (c(-7000), 90, -7100), 45),
    "front": ((c(-6500) - 60, 14, -6560), (c(-7000) + 80, 38, -7050), 48),
    "glacier_top": ((c(-6500) + 200, 330, -6350), (c(-7400) - 40, 40, -7400), 45),
    "crevasse": ((c(-7000) + 160, 105, -6960), (c(-7100) + 10, 45, -7130), 50),
    "aerial": ((2600, 2700, 2600), (-150, 300, -4600), 42),
    "aerial_back": ((-1500, 2300, -10500), (300, 200, -5500), 50),
    "coast": ((c(-1300) - 60, 9, -1250), (c(-1700) - 620, 60, -1900), 50),
    "floes": ((c(-300) + 40, 6, -300), (c(-700) + 160, 0, -650), 50),
    "ridge": ((c(-1500), 250, -1500), (3000, 1000, -5000), 25),
    "top": ((0, 15000, -5000), (0, 0, -5000.01), 46),
}
if meta:                                       # close view of a mid-size floe near the start
    q = min((q for q in meta["placements"] if q["part"] == "floe_06"), key=lambda q: abs(q["z"] + 300) + abs(q["x"]))
    VIEWS["floes"] = ((q["x"] + 16, 6, q["z"] + 24), (q["x"], 0, q["z"] - 4), 50)
if os.path.exists(tj):                         # gentlest landing, seen from the water
    q = next(v["position"] for v in json.load(open(tj))["anchors"] if v["id"] == "shore-landing-1")
    s_ = math.copysign(1, q[0] - c(q[2]))
    VIEWS["landing"] = ((q[0] - s_ * 190, 22, q[2] + 150), (q[0] + s_ * 60, 14, q[2] - 20), 50)
VIEWS["margin"] = ((c(-6500) + 150, 60, -6650), (c(-7100) + 560, 40, -7120), 45)
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"; scene.cycles.samples = a.samples; scene.cycles.seed = 1
scene.cycles.max_bounces = 3; scene.cycles.use_denoising = True
scene.cycles.use_adaptive_sampling = False
scene.render.threads_mode = "FIXED"; scene.render.threads = a.threads
scene.render.use_persistent_data = True
scene.view_settings.view_transform = "AgX"; scene.view_settings.exposure = -.35
scene.render.resolution_x, scene.render.resolution_y = (int(v) for v in a.size.split("x"))
for name, (eye, tgt, fov) in VIEWS.items():
    cam = bpy.data.objects.new(f"cam-{name}", bpy.data.cameras.new(name)); scene.collection.objects.link(cam)
    cam.data.sensor_fit = "VERTICAL"; cam.data.angle = math.radians(fov)
    cam.data.clip_start, cam.data.clip_end = .5, 60000
    cam.location = bl(eye); cam.rotation_euler = (bl(tgt) - bl(eye)).to_track_quat("-Z", "Y").to_euler()
timing = {"importSeconds": round(time.perf_counter() - T0, 2), "blender": bpy.app.version_string, "renders": {}}
if not a.no_master:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(a.out, "arctic-landscape-master.blend"), compress=False)
want = [v for v in a.views.split(",") if v] or list(VIEWS)
for name in want:
    t = time.perf_counter()
    scene.camera = bpy.data.objects[f"cam-{name}"]
    scene.render.filepath = os.path.join(a.out, f"{name}-lod{a.lod}{'-clay' if a.clay else ''}.png")
    bpy.ops.render.render(write_still=True)
    timing["renders"][name] = round(time.perf_counter() - t, 2)
json.dump(timing, open(os.path.join(a.out, "inspect-timings.json"), "w"), indent=1)
print("AF-INSPECT", json.dumps(timing))
