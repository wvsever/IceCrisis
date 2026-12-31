"""PERF-02: opt-in offline matched-render experiment; no asset generation."""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import resource
import struct
import sys
import time

sys.dont_write_bytecode = True
import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pb11_assemble as assembly

sys.path.insert(0, str(assembly.GROOM_REVIEW))
sys.path.insert(0, str(assembly.HERE / "producer"))
import build_review as review
from build_review import bear_rig, blender_io, point_at, require

# Candidate setup intentionally mirrors the pinned PB-08 renderer.
# The unmodified PB-11 / PB-08 path remains the control.
# Preserve camera, lighting, seed, denoising and PNG settings.
# Reduced samples are explicit diagnostic experiments, never qualification.
def render_candidate(out, rig, fur, review, threads, persistent, timings, samples,
                     denoise="standard", adaptive="standard"):
    scene = bpy.context.scene
    rig.data.pose_position = "REST"
    scene.frame_set(0)
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.seed = 0
    scene.cycles.use_denoising = denoise != "off"
    if denoise == "fast-prefilter":
        scene.cycles.denoising_prefilter = "FAST"
    if adaptive == "relaxed":
        scene.cycles.use_adaptive_sampling = True
        scene.cycles.adaptive_threshold = 0.1
        scene.cycles.adaptive_min_samples = 2
    scene.render.threads_mode = "FIXED"
    scene.render.threads = threads
    scene.render.use_persistent_data = persistent
    scene.render.resolution_x = scene.render.resolution_y = review.RESOLUTION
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
    # Keep visibility and material overrides stable across all six cameras.
    for mode in review.MODES:
        fur.hide_render = mode != "cards-on"
        bpy.context.view_layer.material_override = clay if mode == "clay" else None
        for name, (center, direction, scale) in review.VIEWS.items():
            target = Vector(blender_io.AXES @ bear_rig.reach(np.asarray(center) + bear_rig.SHIFT))
            camera.location = target + Vector(direction).normalized() * 3
            point_at(camera, target)
            camera.data.ortho_scale = scale
            bpy.context.view_layer.update()
            views[name] = {"target": list(target), "location": list(camera.location),
                           "rotation": list(camera.rotation_euler), "orthoScale": scale}
            filename = f"{name}-{mode}.png"
            scene.render.filepath = str(out / filename)
            started = time.perf_counter()
            require(bpy.ops.render.render(write_still=True) == {"FINISHED"}, "Render failed")
            timings[filename] = time.perf_counter() - started
    return views, light_records

def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def read_pixels(path):
    with path.open("rb") as stream:
        header = stream.read(29)
    require(len(header) == 29 and header[:8] == b"\x89PNG\r\n\x1a\n"
            and header[12:16] == b"IHDR", f"Not PNG: {path}")
    require(struct.unpack(">II", header[16:24]) ==
            (review.RESOLUTION, review.RESOLUTION), f"Wrong dimensions: {path}")
    require(header[24:26] == bytes((8, 2)), f"Not 8-bit RGB PNG: {path}")
    image = bpy.data.images.load(str(path), check_existing=False)
    try:
        pixels = np.empty(len(image.pixels), dtype=np.float32)
        image.pixels.foreach_get(pixels)
        require(np.isfinite(pixels).all(), f"Nonfinite pixels: {path}")
        return pixels
    finally:
        bpy.data.images.remove(image)


def compare(control, candidate):
    a, b = read_pixels(control), read_pixels(candidate)
    require(a.shape == b.shape, "Different decoded image shapes")
    delta = np.abs(a - b)
    return {"controlSHA256": digest(control), "candidateSHA256": digest(candidate),
            "decodedPixelsIdentical": bool(np.array_equal(a, b)),
            "maxAbsDecodedChannelDifference": float(delta.max()),
            "meanAbsDecodedChannelDifference": float(delta.mean()),
            "rmsDecodedChannelDifference": float(np.sqrt(np.mean(delta ** 2))),
            "fractionChangedDecodedChannels": float(np.count_nonzero(delta) / delta.size),
            "changedDecodedChannels": int(np.count_nonzero(delta))}


def capture(master, output, candidate, threads, persistent, samples,
            denoise="standard", adaptive="standard"):
    # Reopen the identical saved master before EACH profile. Scene changes
    # never reach disk and no producer/build/mesh generation is called.
    started = time.perf_counter()
    require(bpy.ops.wm.open_mainfile(filepath=str(master), load_ui=False,
                                    use_scripts=False) == {"FINISHED"}, "Open failed")
    load_seconds = time.perf_counter() - started
    output.mkdir()
    original = review.render
    timings = {}
    if candidate:
        review.render = lambda out, rig, fur: render_candidate(
            out, rig, fur, review, threads, persistent, timings, samples, denoise, adaptive)
    try:
        started = time.perf_counter()
        facts = assembly.render_matched(output)
        elapsed = time.perf_counter() - started
    finally:
        review.render = original
    scene = bpy.context.scene
    return {"loadSeconds": load_seconds, "inspectionSeconds": elapsed,
            "renderSecondsByImage": timings,
            "sceneThreads": scene.render.threads,
            "engine": scene.render.engine,
            "device": scene.cycles.device,
            "samples": scene.cycles.samples,
            "seed": scene.cycles.seed,
            "adaptiveSampling": scene.cycles.use_adaptive_sampling,
            "adaptiveThreshold": scene.cycles.adaptive_threshold,
            "adaptiveMinSamples": scene.cycles.adaptive_min_samples,
            "denoising": scene.cycles.use_denoising,
            "denoisingPrefilter": scene.cycles.denoising_prefilter,
            "threadsMode": scene.render.threads_mode,
            "persistentData": scene.render.use_persistent_data,
            "processLifetimePeakRssKiB": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
            "facts": facts}


def resolve_masters(root, source_head):
    inputs = {}
    for variant in ("integrated", "frost"):
        variant_root = root / variant
        report = json.loads((variant_root / "assembly.json").read_text())
        require(report["head"] == source_head and report["variant"] == variant,
                "Wrong source revision or variant")
        # PB-11 validates the producer output and moves the candidate into
        # its immutable revision directory before uploading the artifact.
        # Accept the original staging layout too, but never ambiguous masters.
        candidates = sorted(variant_root.glob("*/master.blend"))
        require(len(candidates) == 1, f"Missing or ambiguous saved master: {variant}")
        master = candidates[0]
        require(not master.is_symlink() and not master.parent.is_symlink(),
                "Symlinked saved master")
        expected = report["files"]["master.blend"]
        if master.parent.name != "candidate":
            revision = master.parent.name
            require(len(revision) == 64 and all(c in "0123456789abcdef" for c in revision),
                    "Invalid published revision directory")
            descriptor = json.loads((master.parent / "candidate.json").read_text())
            require(descriptor["revision"] == revision and descriptor["id"] == "polar-bear-cub"
                    and descriptor["source"]["path"] == "master.blend"
                    and descriptor["source"]["sha256"] == expected["sha256"],
                    "Published descriptor does not bind saved master")
        require(master.is_file() and master.stat().st_size == expected["bytes"]
                and digest(master) == expected["sha256"], "Saved master identity mismatch")
        inputs[variant] = (master, expected["sha256"])
    return inputs


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expected-head", required=True)
    parser.add_argument("--source-head", required=True)
    parser.add_argument("--assembly-root", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--threads", type=int, required=True)
    parser.add_argument("--candidate-samples", type=int, choices=(2, 4, 8), default=8,
                        help="2/4 are explicitly nonqualification diagnostic previews")
    parser.add_argument("--candidate-denoise", choices=("standard", "off", "fast-prefilter"),
                        default="standard", help="Nonstandard denoising is diagnostic only")
    parser.add_argument("--candidate-adaptive", choices=("standard", "relaxed"),
                        default="standard", help="Relaxed adaptive sampling is diagnostic only")
    parser.add_argument("--worker-variant", choices=("integrated", "frost"))
    parser.add_argument("--worker-profile", choices=("control", "candidate"))
    parser.add_argument("--disable-persistent", action="store_true")
    parser.add_argument("--candidate-first", action="store_true",
                        help="Reverse order on repeat trials to identify warm-cache bias")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    require(bpy.app.version == (4, 5, 14), "Use pinned Blender 4.5.14")
    require(assembly.git("rev-parse", "HEAD") == args.expected_head
            and not assembly.git("status", "--porcelain"), "Exact clean checkout required")
    require(sys.platform.startswith("linux"), "Linux RSS units and runner contract required")
    available = len(os.sched_getaffinity(0))
    require(1 <= args.threads <= available, "Thread count exceeds CPU affinity")
    root, out = args.assembly_root.resolve(), args.out.resolve()
    require(not out.exists() and not out.is_relative_to(assembly.REPO),
            "Use a new directory outside the checkout")
    require(not root.is_relative_to(assembly.REPO), "Assembly inputs must be external")
    inputs = resolve_masters(root, args.source_head)
    if args.worker_variant or args.worker_profile:
        require(args.worker_variant and args.worker_profile, "Both worker arguments required")
        require(args.candidate_samples == 8 and args.candidate_denoise == "standard"
                and args.candidate_adaptive == "standard",
                "Parallel workers require unchanged qualification settings")
        master, master_sha = inputs[args.worker_variant]
        out.parent.mkdir(parents=True, exist_ok=True)
        record = capture(master, out, args.worker_profile == "candidate",
                         args.threads, not args.disable_persistent, 8)
        require(digest(master) == master_sha, "Input master changed")
        record.update({"head": args.expected_head, "sourceHead": args.source_head,
                       "variant": args.worker_variant, "profile": args.worker_profile,
                       "masterSHA256": master_sha,
                       "cpuAffinity": sorted(os.sched_getaffinity(0))})
        (out / "capture.json").write_text(json.dumps(record, indent=2, allow_nan=False) + "\n")
        return
    out.mkdir(parents=True)
    result = {"schemaVersion": 1, "head": args.expected_head, "sourceHead": args.source_head,
              "blender": bpy.app.version_string, "cpuAffinityCount": available,
              "requestedCandidateThreads": args.threads,
              "requestedCandidateSamples": args.candidate_samples,
              "requestedCandidateDenoise": args.candidate_denoise,
              "requestedCandidateAdaptive": args.candidate_adaptive,
              "candidateProfile": ("matched-eight-sample" if args.candidate_samples == 8
                                   and args.candidate_denoise == "standard"
                                   and args.candidate_adaptive == "standard"
                                   else "experimental-fast-inspection-only"),
              "commandLine": sys.argv,
              "candidatePersistentData": not args.disable_persistent,
              "qualification": False, "artisticAcceptance": False,
              "variants": {}}
    expected_files = {f"{view}-{mode}.png" for view in assembly.RENDER_FILES
                      for mode in assembly.RENDER_MODES}
    order = ("candidate", "control") if args.candidate_first else ("control", "candidate")
    result["profileOrder"] = list(order)
    for variant, (master, sha) in inputs.items():
        dest = out / variant
        dest.mkdir()
        record = {"masterSHA256": sha}
        for profile in order:
            record[profile] = capture(master, dest / profile, profile == "candidate",
                                      args.threads, not args.disable_persistent, args.candidate_samples,
                                      args.candidate_denoise, args.candidate_adaptive)
        control, candidate = record["control"], record["candidate"]
        require(control["samples"] == 8 and candidate["samples"] == args.candidate_samples,
                "Unexpected sampling configuration")
        keys = ["engine", "device", "seed"]
        if args.candidate_adaptive == "standard":
            keys.extend(("adaptiveSampling", "adaptiveThreshold", "adaptiveMinSamples"))
        else:
            require(candidate["adaptiveSampling"] and candidate["adaptiveMinSamples"] == 2
                    and math.isclose(candidate["adaptiveThreshold"], 0.1, rel_tol=1e-6),
                    "Unexpected adaptive sampling configuration")
        require(control["denoising"] and
                candidate["denoising"] == (args.candidate_denoise != "off"),
                "Unexpected denoising configuration")
        if args.candidate_denoise == "fast-prefilter":
            require(candidate["denoisingPrefilter"] == "FAST", "Unexpected denoising prefilter")
        else:
            keys.append("denoisingPrefilter")
        for key in keys:
            require(control[key] == candidate[key], f"Unexpected configuration change: {key}")
        for key in ("views", "lights", "resolution"):
            require(control["facts"][key] == candidate["facts"][key], f"Changed {key}")
        for profile in ("control", "candidate"):
            require({p.name for p in (dest / profile / "renders").iterdir()} ==
                    expected_files, "Incomplete or unexpected PNG evidence")
        record["comparison"] = {
            name: compare(dest / "control/renders" / name, dest / "candidate/renders" / name)
            for name in sorted(expected_files)}
        record["speedup"] = control["inspectionSeconds"] / candidate["inspectionSeconds"]
        require(digest(master) == sha, "Input master changed")
        result["variants"][variant] = record
    result["allDecodedPixelsIdentical"] = all(
        item["decodedPixelsIdentical"] for v in result["variants"].values()
        for item in v["comparison"].values())
    result["controlInspectionSeconds"] = sum(
        v["control"]["inspectionSeconds"] for v in result["variants"].values())
    result["candidateInspectionSeconds"] = sum(
        v["candidate"]["inspectionSeconds"] for v in result["variants"].values())
    (out / "performance.json").write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")
    print("PERF-02 experiment complete; visual review and qualification remain outstanding.")


if __name__ == "__main__":
    main()
