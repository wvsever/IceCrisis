"""Read-only, exact-registered bear locomotion evidence; not gameplay or acceptance."""
import argparse
import json
import math
from pathlib import Path
import sys

# Blender's --python launcher does not add the script directory to sys.path.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import pb12_static as static

PROFILE = "pb12-locomotion-neutral-v1"
FPS = 24
RESOLUTION = 512
PREVIEW_COUNT = 8
MAX_SAMPLES = 120
CLIPS = ("walk", "run")
JOINTS = ("root", "body", "pelvis", "chest", "neck1", "head",
          "scapula.L", "scapula.R", "paw.L", "paw.R",
          "fingers.L", "fingers.R", "foot.L", "foot.R", "toes.L", "toes.R")


def sample_times(duration):
    static.require(math.isfinite(duration) and duration > 0, "Invalid clip duration")
    count = math.ceil(duration * FPS - 1e-8) + 1
    static.require(2 <= count <= MAX_SAMPLES, "Motion sample budget exceeded")
    return [duration * i / (count - 1) for i in range(count)]


def trajectory(points):
    static.require(len(points) >= 2 and all(len(p) == 3 and all(math.isfinite(v) for v in p)
                                           for p in points), "Invalid joint trajectory")
    return {"minimumMetres": [min(p[i] for p in points) for i in range(3)],
            "maximumMetres": [max(p[i] for p in points) for i in range(3)],
            "pathLengthMetres": sum(math.dist(a, b) for a, b in zip(points, points[1:])),
            "maxSampleStepMetres": max(math.dist(a, b) for a, b in zip(points, points[1:])),
            "loopEndpointDeltaMetres": math.dist(points[0], points[-1])}


def clip_durations(doc):
    output = {}
    for clip in CLIPS:
        matching = [a for a in doc.get("animations", []) if a.get("name") == clip]
        static.require(len(matching) == 1, "Missing or ambiguous source clip: " + clip)
        accessors = [doc["accessors"][s["input"]] for s in matching[0]["samplers"]]
        static.require(accessors and all(a["type"] == "SCALAR" and a["min"] == [0]
                                         and len(a["max"]) == 1 and math.isfinite(a["max"][0])
                                         and a["max"][0] > 0 for a in accessors),
                       "Unsupported source clip time range")
        duration = max(a["max"][0] for a in accessors)
        sample_times(duration)
        output[clip] = duration
    return output


def capture(path, identity, out):
    import bpy
    import numpy as np
    from mathutils import Vector
    from bpy_extras.object_utils import world_to_camera_view

    # Reuse the Factory's existing imported animation/NLA handling, not a
    # competing implementation or the game's runtime animator.
    sys.path.insert(0, str(static.ROOT / "games/arctic-leap/factory"))
    from visual_render import animation_sources, activate_clip, mute_all, world_geometry
    from contact_metrics import read_contacts, measure_contacts
    from visual_qa import apng

    static.require(tuple(bpy.app.version) == (4, 5, 14), "Unqualified Blender version")
    durations = clip_durations(static.glb_json(path.read_bytes()))
    # Existing reader validates optional authored marker metadata. All source
    # clips are provided so markers on non-target clips are not misclassified.
    doc = static.glb_json(path.read_bytes())
    all_durations = {a["name"]: max(doc["accessors"][s["input"]]["max"][0] for s in a["samplers"])
                     for a in doc["animations"]}
    contacts = read_contacts(path, all_durations, "ground-center")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.render.fps_base = 1
    static.require(bpy.ops.import_scene.gltf(filepath=str(path)) == {"FINISHED"}, "GLB import failed")
    rigs = [o for o in scene.objects if o.type == "ARMATURE"]
    static.require(len(rigs) == 1 and 0 < len(rigs[0].pose.bones) <= static.MAX_RIG_BONES,
                   "Unexpected imported rig")
    rig = rigs[0]
    helpers = {b.custom_shape.as_pointer() for b in rig.pose.bones if b.custom_shape is not None}
    groups = {}
    for obj in list(scene.objects):
        if obj.as_pointer() in helpers:
            obj.hide_render = True
        elif obj.type in {"CAMERA", "LIGHT"}:
            bpy.data.objects.remove(obj, do_unlink=True)
        elif obj.type == "MESH":
            names = frozenset(s.material.name for s in obj.material_slots if s.material)
            static.require(names in static.MATERIAL_GROUPS, "Unknown imported material group")
            group = static.MATERIAL_GROUPS[names]
            static.require(group not in groups, "Ambiguous imported group")
            groups[group] = obj
    static.require(set(groups) == {"body", "fur", "details"}, "Incomplete model")
    static.require(sum(len(o.data.vertices) for o in groups.values()) <= 1_000_000,
                   "Mesh vertex budget exceeded")
    # Capture baseline transforms before activating any clip, as Factory does.
    sources = animation_sources()
    transforms = {o.name: o.matrix_basis.copy() for o in scene.objects}
    pose_transforms = [(b, b.matrix_basis.copy()) for b in rig.pose.bones]
    shape_values = [(k, k.value) for o in groups.values() if o.data.shape_keys
                    for k in o.data.shape_keys.key_blocks]
    rig.data.pose_position = "POSE"

    def reset():
        mute_all(sources)
        for obj in scene.objects:
            if obj.name in transforms:
                obj.matrix_basis = transforms[obj.name]
        for bone, transform in pose_transforms:
            bone.matrix_basis = transform
        for key, value in shape_values:
            key.value = value
        scene.frame_set(0)
        bpy.context.view_layer.update()

    static.require(all(rig.pose.bones.get(n) is not None for n in JOINTS), "Missing gait joint")
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = static.SAMPLES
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
    scene.world = bpy.data.worlds.new("PB12 locomotion neutral")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (.22, .22, .22, 1)
    bg.inputs[1].default_value = .7
    center = Vector(static.CENTER)
    lights = []
    for name, pos, energy, size in [
        ("key", (2,-3,3), 280, 2.5), ("fill", (-2,-1,2), 180, 2.5),
        ("rim", (1,3,3), 220, 2.5),
    ]:
        light = bpy.data.lights.new(name, "AREA")
        light.energy, light.size, light.color = energy, size, (1,1,1)
        obj = bpy.data.objects.new(name, light)
        scene.collection.objects.link(obj)
        obj.location = center + Vector(pos)
        obj.rotation_euler = (center - obj.location).to_track_quat("-Z","Y").to_euler()
        lights.append({"name":name,"location":list(obj.location),"energyWatts":energy,
                       "sizeMetres":size,"color":[1,1,1]})
    cam_data = bpy.data.cameras.new("PB12 motion side")
    cam_data.type, cam_data.ortho_scale = "ORTHO", static.SCALE
    cam_data.clip_start, cam_data.clip_end = .01, 20
    cam = bpy.data.objects.new("PB12 motion camera", cam_data)
    scene.collection.objects.link(cam)
    cam.location = center + Vector((1,0,0)) * 4
    cam.rotation_euler = (center - cam.location).to_track_quat("-Z","Y").to_euler()
    scene.camera = cam

    results = []
    images = []
    for clip in CLIPS:
        reset()
        start, end = activate_clip(sources, clip)
        actual = (end - start) / FPS
        expected = durations[clip]
        static.require(abs(actual - expected) <= .5 / FPS,
                       "Imported duration disagrees with source: " + clip)
        times = sample_times(actual)
        static.require(len(groups["body"].data.vertices) * len(times) <= 25_000_000,
                       "Body vertex-sample budget exceeded")
        markers = contacts.get(clip, [])
        joint_names = sorted(set(JOINTS) | {m["joint"] for m in markers})
        static.require(all(rig.pose.bones.get(n) is not None for n in joint_names),
                       "Missing authored contact joint")
        samples = []
        first = previous = None
        max_step = max_excursion = 0.0

        def evaluate(t):
            frame = start + t * FPS
            scene.frame_set(math.floor(frame), subframe=frame - math.floor(frame))
            bpy.context.view_layer.update()
            # Body surface only: exclude authored fur cards and display helpers.
            bounds, vertices = world_geometry([groups["body"]])
            static.require(len(vertices) > 0 and np.isfinite(vertices).all(),
                           "Invalid evaluated body surface")
            return bounds, vertices

        for t in times:
            bounds, vertices = evaluate(t)
            coords = {n: list(rig.matrix_world @ rig.pose.bones[n].head) for n in joint_names}
            static.require(all(math.isfinite(v) for p in coords.values() for v in p),
                           "Nonfinite joint head")
            if first is None:
                first = vertices.copy()
            static.require(vertices.shape == first.shape, "Body vertex inventory changed")
            max_excursion = max(max_excursion, float(np.linalg.norm(vertices-first, axis=1).max()))
            if previous is not None:
                max_step = max(max_step, float(np.linalg.norm(vertices-previous, axis=1).max()))
            previous = vertices.copy()
            samples.append({"timeSeconds": t, "bodyBoundsMetres": bounds, "jointHeadsMetres": coords})
        static.require(max_excursion > 1e-6, "No evaluated body motion: " + clip)
        loop = float(np.linalg.norm(previous-first, axis=1).max())
        frames = []
        for i in range(PREVIEW_COUNT):
            t = actual * i / (PREVIEW_COUNT - 1)
            bounds, _ = evaluate(t)
            for x in (bounds[0][0], bounds[1][0]):
                for y in (bounds[0][1], bounds[1][1]):
                    for z in (bounds[0][2], bounds[1][2]):
                        uv = world_to_camera_view(scene, cam, Vector((x,y,z)))
                        static.require(.025 < uv.x < .975 and .025 < uv.y < .975 and uv.z > 0,
                                       "Animated body outside fixed camera")
            target = out / f"{clip}-{i:02d}.png"
            scene.render.filepath = str(target)
            static.require(bpy.ops.render.render(write_still=True) == {"FINISHED"}, "Render failed")
            data = target.read_bytes()
            static.require(static.valid_render_png(data, RESOLUTION), "Invalid motion PNG")
            frames.append(target)
            images.append({"path":target.name,"sha256":static.digest(data),"bytes":len(data),
                           "clip":clip,"timeSeconds":t,"mode":"fur-on","view":"positive-x-side"})
        preview = out / f"{clip}-preview.png"
        apng(frames, preview, round(actual * 1000 / (PREVIEW_COUNT - 1)))
        data = preview.read_bytes()
        images.append({"path":preview.name,"sha256":static.digest(data),"bytes":len(data),
                       "clip":clip,"mode":"sampled-apng-preview"})
        contact_report = measure_contacts(markers, [(s["timeSeconds"], s["jointHeadsMetres"])
                                                    for s in samples])
        results.append({"clip":clip,"sourceDurationSeconds":expected,"importedDurationSeconds":actual,
                        "sampleRateHz":(len(times)-1)/actual,"samples":samples,
                        "jointTrajectories":{n:trajectory([s["jointHeadsMetres"][n] for s in samples])
                                             for n in joint_names},
                        "bodyMaxVertexStepMetres":max_step,"bodyMaxVertexExcursionMetres":max_excursion,
                        "bodyLoopVertexDeltaMetres":loop,"offlineAuthoredJointContact":contact_report,
                        "gameplayFloeContact":"NOT_MEASURED: no simulation or surface transforms",
                        "previewFrameCount":PREVIEW_COUNT})
    static.require(len(images) == 18, "Incomplete motion evidence")
    static.require(static.digest(path.read_bytes()) == identity["runtimeSHA256"], "Input changed")
    report = dict(identity, profile=PROFILE, blender=bpy.app.version_string,
                  renderer="Cycles CPU", cameraWorldMatrix=[list(row) for row in cam.matrix_world],
                  centerMetres=static.CENTER, orthoScaleMetres=static.SCALE, resolution=RESOLUTION,
                  samples=static.SAMPLES, seed=0, exposure=0, toneMapping="AgX",
                  lights=lights, worldColor=[.22,.22,.22], worldStrength=.7,
                  coverage={"M01":"PARTIAL_NOT_REVIEWED: walk/run only", "M04":"NOT_MEASURED: no gameplay contact"},
                  limitations="Sparse preview APNGs include both endpoints; not continuous playback. Joint heads are not paw soles. No inferred stance, force, balance, clipping or quality verdict. Imported body vertex correspondence assumes fixed evaluated vertex order; metrics are offline diagnostics.",
                  clips=results, images=images, artisticVerdict="UNASSESSED")
    (out / "motion-manifest.json").write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--head", required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else None)
    path, identity = static.preflight(args.head)
    out = args.out.resolve()
    static.require(not out.is_relative_to(static.ROOT) and out == args.out.absolute(),
                   "Output must be an unredirected directory outside repository")
    out.mkdir(parents=True, exist_ok=False)
    capture(path, identity, out)


if __name__ == "__main__":
    main()
