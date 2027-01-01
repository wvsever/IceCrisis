"""Path-traced close-ups of single structure parts, straight from their generators, with Cycles on the CPU. Run by Blender:

blender -b --factory-startup -P blender_parts.py -- --package PACKAGE --out DIR --part spruce [--part ...]
    [--layout scenes/AF-LANDSCAPE-006.layout.json --cases camera:profile,...]
    [--views front34,near] [--light clear-daylight] [--size 640x360] [--samples 32] [--lod 0|1|2] [--eye-height M] [--sun AZIMUTH] [--threads N]

With --layout it draws all structures of a scene at their places instead, without land, from the cameras of that layout
and in the light of the package.
PACKAGE is any built scene package with AF-MATERIAL-001 and -002; only its maps and lighting profiles are used. No scene is composed,
so a change to a generator can be looked at within seconds. Occlusion is not baked: the path tracer finds it by itself.
DIR gets PART-lodN--VIEW.png and parts.json with triangles, times and peak memory. A development tool, not evidence of a scene.
"""
from __future__ import annotations

import argparse
import json
import math
import resource
import sys
import time
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix

ROOT = Path(__file__).resolve().parents[3]
sys.path[:0] = [str(ROOT / "producer"), str(ROOT / "contracts"), str(ROOT / "scenes")]
from af_producer import blender_scene as scene_tool, blender_scene_materials as materials  # noqa: E402
from af_producer.mesh import Mesh  # noqa: E402
from af_producer.structures.assets import MODULES, parts_of  # noqa: E402
from af_producer.structures.build import SEED  # noqa: E402
from af_producer.structures.kit import Kit  # noqa: E402
from preview_structures import VIEWS  # noqa: E402

FOV = 34


def ground(library, sea):
    """Level snow with a soft roll, or the sea."""
    if sea:
        return scene_tool.add_sea(library)
    x, z = np.meshgrid(np.linspace(-1, 1, 161), np.linspace(1, -1, 161)); x, z = np.sign(x) * np.abs(x) ** 3 * 600, np.sign(z) * np.abs(z) ** 3 * 600
    y = .05 * np.sin(x / 2.3 + np.sin(z / 3.1)) * np.sin(z / 1.9 + 1) + .5 * np.sin(x / 31) * np.sin(z / 23) * np.minimum(1, (np.hypot(x, z) / 60) ** 2) - .03
    i = (np.arange(160)[:, None] * 161 + np.arange(160)).ravel(); tri = np.concatenate([np.stack([i, i + 1, i + 162], 1), np.stack([i, i + 162, i + 161], 1)])
    p = np.stack([x, y, z], -1); n = np.cross(np.gradient(p, axis=1), np.gradient(p, axis=0)).reshape(-1, 3); n /= np.linalg.norm(n, axis=1, keepdims=True)
    mesh = Mesh(p.reshape(-1, 3), n, p[..., [0, 2]].reshape(-1, 2), tri, "af-structure", np.tile(np.uint8((255, 255, 128, 10)), (len(n), 1)), tints=np.full((len(n), 4), 240, np.uint8)); mesh.name = "ground"
    o = bpy.data.objects.new("ground", scene_tool.blender_mesh(mesh, library, False)); bpy.context.scene.collection.objects.link(o)
    return o


def camera(name, lo, hi, view, eye, aspect):
    """As in preview_structures.py: the front of a part looks at the sun and at the camera."""
    lo, hi = -hi * (1, -1, 1), -lo * (1, -1, 1)                       # turned by 180 degrees
    lo, hi = np.minimum(lo, hi), np.maximum(lo, hi); low = max(lo[1], 0); centre = (lo + hi) / 2; centre[1] = (low + hi[1]) / 2; half = (hi - lo) / 2; half[1] = (hi[1] - low) / 2
    yaw, up, times = VIEWS[view]; a, e = math.radians(yaw), math.radians(up); t = math.tan(math.radians(FOV / 2))
    across, depth = abs(half[0] * math.cos(a)) + abs(half[2] * math.sin(a)), abs(half[0] * math.sin(a)) + abs(half[2] * math.cos(a))
    far = max(across / (t * aspect), (half[1] * math.cos(e) + depth * math.sin(e)) / t) * 1.12 * times + depth * min(times, 1)
    at = centre + far * np.array([-math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e)]); at[1] = max(at[1], 1.7)
    if eye is not None:
        at[1] = eye
    return {"id": name, "position": at.tolist(), "target": centre.tolist(), "verticalFovDegrees": FOV, "near": .05, "far": 14000}


def drawn(part, lod, library):
    """The finished Blender mesh of a part, its bounds and the seconds that its generator took."""
    start = time.perf_counter(); kit = Kit(SEED, lod, part.name); part.make(kit); seconds = time.perf_counter() - start
    m = kit.mesh(part, (4, 20_000)); m.name = part.name; m.colors[:, 1] = 255
    return scene_tool.blender_mesh(m, library, False), m.positions.min(0).astype(float), m.positions.max(0).astype(float), seconds


def render(path, report, **facts):
    bpy.context.scene.render.filepath = str(path); begin = time.perf_counter(); bpy.ops.render.render(write_still=True)
    report.append({"image": path.name, **facts, "renderSeconds": round(time.perf_counter() - begin, 2), "peakRssMiB": round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024, 1)})
    print("AF-PART", json.dumps(report[-1]), flush=True)


def site(a, parts, library, lights, report):
    """The structures of a layout at their places."""
    layout = json.loads(a.layout.read_text("utf-8")); made = {}; turn = scene_tool.TURN
    for item in layout["structures"]["placements"]:
        if not isinstance(item["y"], (int, float)) or item["part"] not in parts:
            continue                                             # stands on land that is not here
        if item["part"] not in made:
            made[item["part"]] = drawn(parts[item["part"]], a.lod, library)[0]
        o = bpy.data.objects.new(item["id"], made[item["part"]]); o.matrix_world = turn @ Matrix.Translation((item["x"], item["y"], item["z"])) @ Matrix.Rotation(math.radians(item["yawDegrees"]), 4, "Y") @ turn.inverted()
        bpy.context.scene.collection.objects.link(o)
    scene_tool.add_sea(library); cameras = {x["id"]: x for x in layout["cameras"]}
    for case in a.cases.split(","):
        name, light = case.split(":"); scene_tool.set_camera(cameras[name]); materials.set_light(lights[light])
        render(a.out / f"{name}-lod{a.lod}--{light}.png", report, meshes=len(made), triangles=sum(len(m.polygons) for m in made.values()))


def main(argv):
    ap = argparse.ArgumentParser(prog="blender_parts.py", allow_abbrev=False)
    ap.add_argument("--package", type=Path, required=True); ap.add_argument("--out", type=Path, required=True); ap.add_argument("--part", action="append", default=[])
    ap.add_argument("--layout", type=Path); ap.add_argument("--cases")
    ap.add_argument("--views", default="front34"); ap.add_argument("--light", default="clear-daylight"); ap.add_argument("--size", type=scene_tool.size_of, default=(640, 360))
    ap.add_argument("--samples", type=int, default=32); ap.add_argument("--lod", type=int, choices=(0, 1, 2), default=0); ap.add_argument("--eye-height", type=float)
    ap.add_argument("--threads", type=int, default=0); ap.add_argument("--seed", type=int, default=1); ap.add_argument("--clay", action="store_true"); ap.add_argument("--sun", type=float, default=155, help="azimuth in degrees; the front of a part looks at 180")
    a = ap.parse_args(argv); parts = {p.name: p for asset in MODULES for p in parts_of(asset)}
    if bool(a.layout) != bool(a.cases) or not (a.layout or a.part):
        ap.error("give --part, or --layout with --cases")
    for name in a.part:
        if name not in parts:
            ap.error(f"unknown part {name}; choose from {', '.join(parts)}")
    package = scene_tool.Package(a.package); profiles = {p["id"]: p for p in package.scene["lightingProfiles"]}
    if a.light not in profiles:
        ap.error(f"unknown light {a.light}; choose from {', '.join(profiles)}")
    a.out.mkdir(parents=True, exist_ok=True); bpy.ops.wm.read_factory_settings(use_empty=True)
    library = materials.Library(package, clay=a.clay); scene_tool.set_cycles(scene_tool.QUALITY["preview"], a); materials.set_light({**profiles[a.light], "sunAzimuthDegrees": a.sun}); report = []
    if a.layout:
        site(a, parts, library, profiles, report)
    for name in a.part:
        part = parts[name]; data, lo, hi, seconds = drawn(part, a.lod, library); o = bpy.data.objects.new(name, data); o.rotation_euler[2] = math.pi; bpy.context.scene.collection.objects.link(o)
        base = ground(library, part.kind == "water")
        for view in a.views.split(","):
            scene_tool.set_camera(camera(f"{name}-{view}", lo, hi, view, a.eye_height, a.size[0] / a.size[1]))
            render(a.out / f"{name}-lod{a.lod}--{view}.png", report, triangles=len(data.polygons), drawSeconds=round(seconds, 2))
        bpy.data.objects.remove(o); bpy.data.objects.remove(base)
    (a.out / "parts.json").write_text(json.dumps({"renderer": f"Blender {bpy.app.version_string} Cycles CPU", "samples": a.samples, "light": a.light, "pictures": report}, indent=2) + "\n", "utf-8")


if __name__ == "__main__":
    try:
        main(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    except Exception:                                            # Blender would end with status 0
        import traceback
        traceback.print_exc()
        sys.exit(1)
