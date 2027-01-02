"""Path-traced reference pictures of a composed scene package, with Cycles on the CPU. Run by Blender:

blender -b --factory-startup -P blender_scene.py -- --package PACKAGE --out DIR
    [--quality preview|inspection|full] [--cameras a,b] [--profiles a,b] [--cases camera:profile,...]
    [--size 1280x720] [--samples N] [--threads N] [--seed 1] [--clay] [--meter] [--save-blend FILE]

It reads the same package as the WebGPU viewer: the same geometry, maps, cameras and light, in the same units and with the same
exposure. Every file is compared with the hash in its descriptor first. Geometry is always the finest level. The sun and sky are
physical (lux and EV100, pre-exposed), so a picture can be laid beside that of `runtime/capture.mjs`.
With --meter the camera measures the light first and adjusts as a photographer would, for pictures that are looked at, not compared.
DIR gets one PNG per case and `renders.json` with settings, measured times, peak memory and hashes.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import resource
import sys
import tempfile
import time
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "producer"), str(ROOT / "contracts")]
from af_contracts.canonical import content_sha256  # noqa: E402
from af_producer import blender_scene_materials as materials  # noqa: E402
from af_producer.scene_light import stops  # noqa: E402
from af_producer.glb import read_glb  # noqa: E402
from af_producer.render_quality import QUALITY, WATER_VOLUME_BOUNCES, WATER_SCATTERING_ANISOTROPY, water_scattering_density  # noqa: E402
from af_producer.structures.surface_conditions import water_exposure  # noqa: E402

# Runtime (x, y up, z) to Blender (x, -z, y).
TURN = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))


class PackageError(Exception):
    pass


class Package:
    """A runtime package on disk. Nothing is returned before its size and SHA-256 agree with the descriptor."""

    def __init__(self, root: Path):
        self.root = root
        manifest_bytes = (root / "af-package.json").read_bytes()
        self.manifest_sha256 = hashlib.sha256(manifest_bytes).hexdigest()
        manifest = json.loads(manifest_bytes)
        if manifest.get("packageVersion") != 1 or manifest.get("buildKind") != "isolated":
            raise PackageError("not an isolated package of version 1")
        self.scene = self._descriptor(manifest["scene"])
        self.assets = {d["assetId"]: (self._descriptor(d), root / d["assetId"] / d["revision"]) for d in self.scene["dependencies"]}

    def _descriptor(self, reference):
        found = json.loads((self.root / reference["assetId"] / reference["revision"] / "descriptor.json").read_text("utf-8"))
        if content_sha256(found) != reference["contentSha256"]:
            raise PackageError(f"{reference['assetId']}: descriptor is not the content its reference names")
        return found

    def path(self, asset_id, name) -> Path:
        descriptor, folder = self.assets[asset_id]
        entry = next((f for f in descriptor["files"] if f["path"] == name), None)
        if entry is None:
            raise PackageError(f"{asset_id}/{name} is not declared")
        data = (folder / name).read_bytes()
        if len(data) != entry["bytes"] or hashlib.sha256(data).hexdigest() != entry["sha256"]:
            raise PackageError(f"{asset_id}/{name} has other bytes than its descriptor says")
        return folder / name

    def roles(self, role):
        return [(i, f["path"]) for i, (d, _) in self.assets.items() for f in d["files"] if f["role"] == role]


def blender_mesh(mesh, library, snowed):
    """One Blender mesh with the contract's masks as colour attributes. Structures get one slot per surface."""
    n, t = len(mesh.positions), len(mesh.indices)
    data = bpy.data.meshes.new(mesh.name)
    p = np.empty((n, 3), np.float32); p[:, 0], p[:, 1], p[:, 2] = mesh.positions[:, 0], -mesh.positions[:, 2], mesh.positions[:, 1]
    q = np.empty((n, 3), np.float32); q[:, 0], q[:, 1], q[:, 2] = mesh.normals[:, 0], -mesh.normals[:, 2], mesh.normals[:, 1]
    corners = mesh.indices.reshape(-1).astype(np.int32)
    data.vertices.add(n); data.vertices.foreach_set("co", p.ravel())
    data.loops.add(3 * t); data.loops.foreach_set("vertex_index", corners)
    data.polygons.add(t); data.polygons.foreach_set("loop_start", np.arange(0, 3 * t, 3, dtype=np.int32))
    uv = data.uv_layers.new(name="UVMap", do_init=False)
    flipped = mesh.uvs * np.float32((1, -1)) + np.float32((0, 1))      # glTF counts V downwards
    uv.uv.foreach_set("vector", flipped[corners].ravel())
    for name, values in (("AFMASK", mesh.colors), ("AFTINT", mesh.tints)):
        if values is not None:
            data.attributes.new(name, "FLOAT_COLOR", "POINT").data.foreach_set("color", (values.astype(np.float32) / 255).ravel())
    if mesh.material == "af-structure":
        # Decode the packed contract at vertices, before interpolating over faces.
        data.attributes.new("AFWET", "FLOAT", "POINT").data.foreach_set(
            "value", water_exposure(mesh.colors, mesh.normals))
        surface = mesh.colors[mesh.indices[:, 0], 3]
        used = np.unique(surface)
        for index in used:
            data.materials.append(library.structure(int(index)))
        data.polygons.foreach_set("material_index", np.searchsorted(used, surface).astype(np.int32))
    else:
        data.materials.append(library.landscape(mesh.material, placed=not snowed))
    # glTF carries explicit per-vertex shading normals, including duplicated vertices at creases.
    # Flat Blender polygons would discard the interpolated normals in Cycles. Smooth faces use
    # the supplied normals without welding vertices or changing the producer\'s hard edges.
    data.polygons.foreach_set("use_smooth", np.ones(t, dtype=np.bool_))
    data.update(calc_edges=True)
    data.normals_split_custom_set_from_vertices(q)
    return data


def build_scene(package: Package, library):
    """Every instance of the scene at its finest level; repeated parts share one mesh."""
    nodes = {}
    for asset_id, (descriptor, _) in package.assets.items():
        parts = (descriptor.get("geometry") or {}).get("parts", [])
        for part in parts:
            level = min(part["lods"], key=lambda item: item["level"])
            nodes[level["node"].rsplit("/lod", 1)[0]] = (asset_id, level["file"], level["node"])
    wanted, files = {i["node"] for i in package.scene["instances"]}, {}
    for node in wanted:
        if node not in nodes:
            raise PackageError(f"unknown node {node}")
        files.setdefault(nodes[node][:2], set()).add(nodes[node][2])
    meshes = {}
    for (asset_id, name), names in sorted(files.items()):
        for mesh in read_glb(str(package.path(asset_id, name))):
            if mesh.name in names:
                meshes[mesh.name.rsplit("/lod", 1)[0]] = blender_mesh(mesh, library, library.snow_map and library.snow_map[0] == asset_id)
    back = TURN.inverted()
    for item in package.scene["instances"]:
        o = bpy.data.objects.new(item["id"], meshes[item["node"]])
        m = item["matrix"]
        o.matrix_world = TURN @ Matrix([[m[c * 4 + r] for c in range(4)] for r in range(4)]) @ back
        bpy.context.scene.collection.objects.link(o)
    return len(meshes), sum(len(m.polygons) for m in meshes.values())


SEA_HALF_EXTENT_METRES = 40000
SEA_DEPTH_METRES = 4000


def add_sea(library):
    """Closed absorption medium with the existing sea-level surface and shaded waves.

    Cycles needs consistently oriented entry and exit boundaries for a volume.
    The distant sides and deep bottom are artificial closure, not seabed terrain.
    """
    half, depth = SEA_HALF_EXTENT_METRES, SEA_DEPTH_METRES
    top = [(-half, -half, 0), (half, -half, 0), (half, half, 0), (-half, half, 0)]
    vertices = top + [(x, y, -depth) for x, y, _ in top]
    faces = [(0, 1, 2, 3), (7, 6, 5, 4),
             (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
    mesh = bpy.data.meshes.new("sea")
    mesh.from_pydata(vertices, [], faces)
    mesh.update(calc_edges=True)
    mesh.materials.append(library.water())
    sea = bpy.data.objects.new("sea", mesh)
    bpy.context.scene.collection.objects.link(sea)
    return sea


def set_camera(spec):
    for o in [o for o in bpy.data.objects if o.type == "CAMERA"]:
        bpy.data.objects.remove(o)
    data = bpy.data.cameras.new(spec["id"])
    data.sensor_fit, data.angle = "VERTICAL", math.radians(spec["verticalFovDegrees"])
    data.clip_start, data.clip_end = spec["near"], max(spec["far"], 60000)
    camera = bpy.data.objects.new(spec["id"], data)
    eye, target = (TURN @ Vector(spec[k]) for k in ("position", "target"))
    camera.location, camera.rotation_euler = eye, (target - eye).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(camera)
    bpy.context.scene.camera = camera


def set_cycles(quality, a):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    c = scene.cycles
    c.device, c.seed, c.samples = "CPU", a.seed, a.samples or quality["samples"]
    c.use_adaptive_sampling, c.adaptive_threshold, c.adaptive_min_samples = True, quality["noise"], 16
    c.use_denoising, c.denoiser = True, "OPENIMAGEDENOISE"
    c.denoising_input_passes, c.denoising_prefilter = "RGB_ALBEDO_NORMAL", "ACCURATE"
    c.max_bounces = c.transmission_bounces = quality["bounces"]
    c.diffuse_bounces, c.glossy_bounces = min(4, quality["bounces"]), min(4, quality["bounces"])
    c.volume_bounces = min(WATER_VOLUME_BOUNCES, quality["bounces"]) if getattr(a, "water_scattering", 0) else 0
    c.transparent_max_bounces = 12
    c.caustics_reflective = c.caustics_refractive = False
    c.sample_clamp_indirect = 8
    scene.render.threads_mode = "FIXED" if a.threads else "AUTO"
    if a.threads:
        scene.render.threads = a.threads
    scene.render.use_persistent_data = True                      # the next case reuses the ray-tracing tree
    scene.render.resolution_x, scene.render.resolution_y = a.size or quality["size"]
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format, scene.render.image_settings.color_depth = "PNG", "8"
    scene.view_settings.view_transform, scene.view_settings.look = "AgX", "None"
    scene.view_settings.exposure, scene.view_settings.gamma = 0, 1


def metered():
    """Stops by which to brighten or darken this view: a small raw picture, weighed to its middle, moved part of the way to middle
    grey. Dusk stays darker than noon, and snow stays bright."""
    render, scene = bpy.context.scene.render, bpy.context.scene
    kept = render.resolution_x, render.resolution_y, render.filepath, render.image_settings.file_format, render.image_settings.color_depth, scene.cycles.samples
    with tempfile.TemporaryDirectory() as folder:
        render.resolution_x, render.resolution_y, scene.cycles.samples = 160, max(1, round(160 * kept[1] / kept[0])), 16
        render.image_settings.file_format, render.image_settings.color_depth = "OPEN_EXR", "32"
        render.filepath = str(Path(folder) / "meter.exr")
        try:
            bpy.ops.render.render(write_still=True)
            image = bpy.data.images.load(render.filepath)
            (width, height), values = image.size, np.empty(len(image.pixels), np.float32)
            image.pixels.foreach_get(values)
            bpy.data.images.remove(image)
        finally:
            render.resolution_x, render.resolution_y, render.filepath, render.image_settings.file_format, render.image_settings.color_depth, scene.cycles.samples = kept
    light = np.maximum(values.reshape(height, width, -1)[..., :3] @ np.float32((0.2126, 0.7152, 0.0722)), 1e-4)
    y, x = np.meshgrid(np.linspace(-1, 1, height), np.linspace(-1, 1, width), indexing="ij")
    return stops(float(np.average(np.log2(light), weights=np.exp(-2 * (x * x + y * y)))), float(np.log2(np.percentile(light, 97))))


def size_of(text):
    width, height = (int(v) for v in text.split("x"))
    return width, height


def main(argv):
    ap = argparse.ArgumentParser(prog="blender_scene.py", allow_abbrev=False)
    ap.add_argument("--package", type=Path, required=True); ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--quality", choices=QUALITY, default="preview")
    ap.add_argument("--cameras"); ap.add_argument("--profiles"); ap.add_argument("--cases")
    ap.add_argument("--size", type=size_of); ap.add_argument("--samples", type=int); ap.add_argument("--threads", type=int, default=0)
    ap.add_argument("--seed", type=int, default=1); ap.add_argument("--clay", action="store_true"); ap.add_argument("--save-blend", type=Path)
    ap.add_argument("--meter", action="store_true")
    ap.add_argument("--water-scattering", type=water_scattering_density, default=0.0, help="experimental homogeneous scattering coefficient per metre (0–1)")
    ap.add_argument("--glazing-condensation", type=float, default=0.0, help="artistic moisture film, 0 to 1")
    a = ap.parse_args(argv)
    if not math.isfinite(a.glazing_condensation) or not 0 <= a.glazing_condensation <= 1:
        ap.error('--glazing-condensation must be in [0, 1]')
    start = time.perf_counter()
    package = Package(a.package)
    cameras, profiles = ({item["id"]: item for item in package.scene[key]} for key in ("cameras", "lightingProfiles"))
    cases = [tuple(c.split(":")) for c in a.cases.split(",")] if a.cases else \
        [(c, p) for c in (a.cameras.split(",") if a.cameras else cameras) for p in (a.profiles.split(",") if a.profiles else profiles)]
    for camera, profile in cases:
        if camera not in cameras or profile not in profiles:
            ap.error(f"unknown case {camera}:{profile}; cameras {', '.join(cameras)}; profiles {', '.join(profiles)}")
    a.out.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    library = materials.Library(package, clay=a.clay, glazing_condensation=a.glazing_condensation, water_scattering=a.water_scattering)
    meshes, triangles = build_scene(package, library)
    add_sea(library)
    quality = QUALITY[a.quality]
    set_cycles(quality, a)
    load = time.perf_counter() - start
    scene = bpy.context.scene
    report = {
        "renderer": f"Blender {bpy.app.version_string} Cycles CPU", "sceneRevision": package.scene["revision"],
        "packageManifestSha256": package.manifest_sha256, "quality": a.quality,
        "engine": scene.render.engine, "device": scene.cycles.device,
        "sourceCommit": __import__('subprocess').check_output(['git', '-C', str(ROOT), 'rev-parse', 'HEAD'], text=True).strip(),
        "sceneId": package.scene['sceneId'], "metered": a.meter,
        "settings": {**quality, "samples": scene.cycles.samples, "size": [scene.render.resolution_x, scene.render.resolution_y], "seed": a.seed,
                     "denoiser": "OpenImageDenoise", "threads": a.threads or "all", "clay": a.clay, "glazingCondensation": a.glazing_condensation, "waterScattering": a.water_scattering,
                     "volumeBounces": scene.cycles.volume_bounces, "waterScatteringAnisotropy": WATER_SCATTERING_ANISOTROPY if a.water_scattering else None},
        "waterVolume": {"halfExtentMetres": SEA_HALF_EXTENT_METRES, "depthMetres": SEA_DEPTH_METRES, "seaLevelMetres": 0},
        "meshes": meshes, "uniqueTriangles": triangles, "instances": len(package.scene["instances"]), "loadSeconds": round(load, 2), "cases": [],
    }
    for camera, profile in cases:
        set_camera(cameras[camera])
        light = materials.set_light(profiles[profile], package.scene['instances'])
        path = a.out / f"{camera}--{profile}.png"
        scene.render.filepath = str(path)
        begin = time.perf_counter()
        scene.view_settings.exposure = 0
        if a.meter:
            light["meteredStops"] = scene.view_settings.exposure = metered()
        bpy.ops.render.render(write_still=True)
        seconds = round(time.perf_counter() - begin, 2)
        report["cases"].append({"caseId": f"{camera}--{profile}", "seconds": seconds, "light": light, "image": path.name,
                                "sha256": hashlib.sha256(path.read_bytes()).hexdigest()})
        report["peakRssMiB"] = round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024, 1)
        (a.out / "renders.json").write_text(json.dumps(report, indent=2) + "\n", "utf-8")
        print(f"AF-RENDER {camera}--{profile} {seconds} s", flush=True)
    if a.save_blend:
        bpy.ops.wm.save_as_mainfile(filepath=str(a.save_blend.resolve()), compress=True)


if __name__ == "__main__":
    try:
        main(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    except Exception as error:                                   # Blender would end with status 0
        import traceback
        traceback.print_exc()
        print(f"error: {error}", file=sys.stderr, flush=True)
        sys.exit(1)
