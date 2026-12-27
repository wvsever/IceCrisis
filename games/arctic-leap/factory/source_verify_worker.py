"""Run only inside the bounded source-verification sandbox."""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import sys
import time
import bpy

def require(ok, message):
    if not ok:
        raise RuntimeError(message)

def key_count(action):
    curves = []
    for layer in action.layers:
        for strip in layer.strips:
            for bag in getattr(strip, "channelbags", ()):
                curves.extend(bag.fcurves)
    if not curves:
        curves = list(getattr(action, "fcurves", ()))
    return sum(len(f.keyframe_points) + len(f.sampled_points) for f in curves)

def slot_curves(action, slot):
    """Only curves assigned to the actual bound Blender action slot."""
    if slot is None:
        return []
    return [curve for layer in action.layers for strip in layer.strips
            for bag in getattr(strip, "channelbags", ())
            if bag.slot_handle == slot.handle for curve in bag.fcurves]

def moving_pose_curves(rig, action, slot):
    paths = {bone.path_from_id(prop) for bone in rig.pose.bones
             for prop in ("location", "rotation_euler", "rotation_quaternion",
                          "rotation_axis_angle", "scale")}
    moving = 0
    for curve in slot_curves(action, slot):
        if curve.mute or curve.data_path not in paths:
            continue
        points = [tuple(p.co) for p in curve.keyframe_points]
        points.extend(tuple(p.co) for p in curve.sampled_points)
        require(all(math.isfinite(x) for point in points for x in point),
                "Nonfinite skeletal animation sample")
        if (len({p[0] for p in points}) >= 2 and
                max(p[1] for p in points) - min(p[1] for p in points) > 1e-6):
            moving += 1
    return moving

def inspect():
    parser = argparse.ArgumentParser()
    parser.add_argument("--asset", required=True)
    parser.add_argument("--clips", required=True)
    parser.add_argument("--rig", choices=["yes", "no"], required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    require(os.getuid() != 0, "Source worker must be unprivileged")
    require(not bpy.app.autoexec_fail, "Unexpected automatic script execution")
    master = Path("/input/master.blend")
    source_hash = hashlib.sha256(master.read_bytes()).hexdigest()
    started = time.monotonic()
    bpy.ops.wm.open_mainfile(filepath=str(master), load_ui=False, use_scripts=False)
    open_seconds = time.monotonic() - started
    require(not bpy.app.autoexec_fail, "Embedded automatic script requested")
    require(not bpy.data.libraries, "Linked external Blender libraries forbidden")
    require(not bpy.data.texts, "Embedded text/script datablocks forbidden by verification profile")
    for group in (bpy.data.objects, bpy.data.materials, bpy.data.meshes,
                  bpy.data.armatures, bpy.data.shape_keys, bpy.data.node_groups,
                  bpy.data.scenes, bpy.data.worlds, bpy.data.cameras, bpy.data.lights):
        for datablock in group:
            animation = getattr(datablock, "animation_data", None)
            if animation:
                require(not any(f.driver.type == "SCRIPTED" for f in animation.drivers),
                        "Scripted driver forbidden")
    images = []
    for image in bpy.data.images:
        if image.source == "FILE":
            require(image.packed_file is not None, "Unpacked external image: " + image.name)
            require(image.size[0] > 0 and image.size[1] > 0, "Unreadable packed image")
        elif image.source not in {"GENERATED", "VIEWER"}:
            raise RuntimeError("Unsupported image source: " + image.source)
        images.append({"name": image.name, "source": image.source,
                       "packed": image.packed_file is not None, "size": list(image.size)})
    scene = bpy.context.scene
    meshes = [o for o in scene.objects if o.type == "MESH"]
    rigs = [o for o in scene.objects if o.type == "ARMATURE"]
    require(0 < len(meshes) <= 256, "Editable mesh count outside profile")
    vertices = sum(len(o.data.vertices) for o in meshes)
    require(0 < vertices <= 1000000, "Editable vertex count outside profile")
    require(sum(len(o.data.bones) for o in rigs) <= 256, "Editable bone budget exceeded")
    mesh_rows = []
    bound_rigs = set()
    for obj in meshes:
        mesh = obj.data
        require(len(mesh.polygons) > 0 and len(mesh.uv_layers) > 0 and
                any(m is not None for m in mesh.materials), "Mesh lacks editable faces, UV or material")
        require(all(math.isfinite(x) for v in mesh.vertices for x in v.co), "Nonfinite editable coordinates")
        modifiers = [m for m in obj.modifiers if m.type == "ARMATURE" and m.object in rigs]
        weighted = 0
        if args.rig == "yes":
            require(len(modifiers) == 1, "Expected exactly one scene armature modifier per mesh")
            bound_rigs.add(modifiers[0].object)
            names = {b.name for b in modifiers[0].object.data.bones if b.use_deform}
            groups = {g.index for g in obj.vertex_groups if g.name in names}
            for v in mesh.vertices:
                weights = [g.weight for g in v.groups if g.group in groups]
                require(weights and all(math.isfinite(w) and w >= 0 for w in weights)
                        and abs(sum(weights) - 1) <= 0.001, "Missing or non-normalized deform weights")
                weighted += 1
        mesh_rows.append({"name": obj.name, "vertices": len(mesh.vertices),
                          "polygons": len(mesh.polygons), "uvLayers": len(mesh.uv_layers),
                          "materialSlots": len(mesh.materials), "weightedVertices": weighted})
    expected = set(json.loads(args.clips))
    actual = {}
    def record(name, action):
        actual[name] = actual.get(name, 0) + key_count(action)
    for obj in scene.objects:
        ad = obj.animation_data
        if not ad:
            continue
        if ad.action:
            record(ad.action.name, ad.action)
        for track in ad.nla_tracks:
            for strip in track.strips:
                if strip.action:
                    record(track.name, strip.action)
    require(expected <= set(actual), "Required editable named action/track missing: " + str(sorted(expected - set(actual))))
    require(all(actual[name] >= 2 for name in expected), "Required editable action has fewer than two key/sample points")
    skeletal = {}
    if args.rig == "yes":
        require(rigs and all(len(r.data.bones) > 0 for r in rigs), "Editable armature missing")
        for rig in bound_rigs:
            ad = rig.animation_data
            if not ad:
                continue
            if ad.action and not ad.nla_tracks:
                skeletal[ad.action.name] = skeletal.get(ad.action.name, 0) + moving_pose_curves(
                    rig, ad.action, ad.action_slot)
            solo = any(t.is_solo for t in ad.nla_tracks)
            for track in ad.nla_tracks:
                if track.mute or (solo and not track.is_solo):
                    continue
                for strip in track.strips:
                    if strip.action and not strip.mute:
                        skeletal[track.name] = skeletal.get(track.name, 0) + moving_pose_curves(
                            rig, strip.action, strip.action_slot)
        missing = sorted(name for name in expected if skeletal.get(name, 0) == 0)
        require(not missing, "Required clip lacks varying bound skeletal channel: " + str(missing))
    verify_seconds = time.monotonic() - started - open_seconds
    started = time.monotonic()
    output = Path("/output/reexport.glb")
    # Canonical normal-mapped models need TANGENT, and authored contacts live in extras.
    # Masters using neither keep the original export settings. Same rules: producer/blender_io.py.
    optional = {}
    if any(n.type == "NORMAL_MAP" for m in bpy.data.materials if m.use_nodes for n in m.node_tree.nodes):
        optional["export_tangents"] = True
    if any("arcticLeapContacts" in a for a in bpy.data.actions):
        optional["export_extras"] = True
    bpy.ops.export_scene.gltf(filepath=str(output), export_format="GLB",
        export_animations=True, export_animation_mode="NLA_TRACKS",
        export_force_sampling=True, export_frame_range=False, export_yup=True, **optional)
    require(output.is_file() and 0 < output.stat().st_size <= 50 * 1024 * 1024, "Export size outside profile")
    require(hashlib.sha256(master.read_bytes()).hexdigest() == source_hash, "Source changed")
    result = {"sourceSHA256": source_hash, "reexportSHA256": hashlib.sha256(output.read_bytes()).hexdigest(),
              "asset": args.asset, "blenderVersion": bpy.app.version_string,
              "blenderVersionTuple": list(bpy.app.version),
              "meshObjects": mesh_rows, "bones": sum(len(r.data.bones) for r in rigs),
              "editableClipNames": sorted(actual), "editableKeyOrSamplePointsByClip": actual,
              "movingBoundPoseCurvesByClip": skeletal, "images": images,
              "timingSeconds": {"open": open_seconds, "inspect": verify_seconds, "export": time.monotonic() - started}}
    Path("/output/source-evidence.json").write_text(json.dumps(result, indent=2, allow_nan=False))

if __name__ == "__main__":
    inspect()
