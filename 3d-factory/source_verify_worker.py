"""Run only inside the bounded source-verification sandbox."""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import sys
import struct
import time
import bpy
import numpy as np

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

def moving_pose_curves(rig, action, slot, influencing_bones):
    # A directly weighted bone or its ancestor can affect the skin through
    # the hierarchy. A disconnected/unweighted leaf cannot establish coverage.
    paths = {}
    for bone in rig.pose.bones:
        if bone.name not in influencing_bones:
            continue
        rotation = ("rotation_quaternion" if bone.rotation_mode == "QUATERNION"
                    else "rotation_axis_angle" if bone.rotation_mode == "AXIS_ANGLE"
                    else "rotation_euler")
        for prop, size in (("location", 3), ("scale", 3),
                           (rotation, 3 if rotation == "rotation_euler" else 4)):
            paths[bone.path_from_id(prop)] = size
    moving = 0
    for curve in slot_curves(action, slot):
        if (curve.mute or curve.data_path not in paths or
                not 0 <= curve.array_index < paths[curve.data_path]):
            continue
        points = [tuple(p.co) for p in curve.keyframe_points]
        points.extend(tuple(p.co) for p in curve.sampled_points)
        require(all(math.isfinite(x) for point in points for x in point),
                "Nonfinite skeletal animation sample")
        if (len({p[0] for p in points}) >= 2 and
                max(p[1] for p in points) - min(p[1] for p in points) > 1e-6):
            moving += 1
    return moving

def canonical_bytes(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=True,
                      separators=(",", ":"), allow_nan=False).encode()


def exact_float(value):
    value = float(value)
    require(math.isfinite(value), "Nonfinite skin binding value")
    return float(0 if value == 0 else value).hex()


def binding_transform(obj, rig):
    # This is an evaluated object-space relationship at the saved scene
    # frame, not an assertion about exported glTF inverse bind matrices.
    matrices = [rig.matrix_world.copy(), obj.matrix_world.copy()]
    for matrix in matrices:
        require(all(math.isfinite(v) for row in matrix for v in row),
                "Nonfinite skin binding transform")
        determinant = float(matrix.to_3x3().determinant())
        require(math.isfinite(determinant) and abs(determinant) > 1e-12,
                "Singular skin binding transform")
    relative = matrices[0].inverted() @ matrices[1]
    require(abs(float(relative.to_3x3().determinant())) > 1e-12,
            "Singular relative skin binding transform")
    return [exact_float(v) for row in relative for v in row]


def skeletal_contract(bound_rigs):
    """Exact armature-local rest and named hierarchy evidence, not retargeting."""
    def hash_rows(rows):
        return hashlib.sha256(json.dumps(rows, sort_keys=True, ensure_ascii=True,
                                         separators=(",", ":"), allow_nan=False).encode()).hexdigest()

    def exact_values(values):
        values = [float(v) for v in values]
        require(all(math.isfinite(v) for v in values), "Nonfinite skeletal rest transform")
        # Canonicalize signed zero only; do not hide actual rest-pose drift.
        return [float(0 if v == 0 else v).hex() for v in values]

    result = {}
    for rig, influencing in sorted(bound_rigs.items(), key=lambda row: row[0].name):
        hierarchy, rest = [], []
        names = {b.name for b in rig.data.bones}
        for bone in sorted(rig.data.bones, key=lambda b: b.name):
            parent = bone.parent
            require(parent is None or parent.name in names, "Invalid skeletal parent")
            visited = {bone.name}
            ancestor = parent
            while ancestor is not None:
                require(ancestor.name not in visited, "Cyclic skeletal hierarchy")
                visited.add(ancestor.name)
                ancestor = ancestor.parent
            require(math.isfinite(bone.length) and bone.length > 1e-8,
                    "Degenerate skeletal rest length")
            matrix = bone.matrix_local
            require(abs(float(matrix.to_3x3().determinant()) - 1) <= 1e-4,
                    "Invalid skeletal rest basis")
            if bone.use_connect and parent is not None:
                require((bone.head_local - parent.tail_local).length <= 1e-5,
                        "Disconnected connected skeletal joint")
            hierarchy.append({"bone": bone.name, "parent": parent.name if parent else None,
                              "deform": bool(bone.use_deform), "connected": bool(bone.use_connect),
                              "inheritScale": bone.inherit_scale,
                              "inheritRotation": bool(bone.use_inherit_rotation),
                              "localLocation": bool(bone.use_local_location),
                              "rotationMode": rig.pose.bones[bone.name].rotation_mode})
            rest.append({"bone": bone.name, "matrix": exact_values(v for row in matrix for v in row),
                         "head": exact_values(bone.head_local), "tail": exact_values(bone.tail_local)})
        require(any(row["parent"] is None for row in hierarchy), "Skeletal root missing")
        result[rig.name] = {"hierarchy": hierarchy, "rest": rest,
                            "hierarchySHA256": hash_rows(hierarchy),
                            "restSHA256": hash_rows(rest),
                            "influencingBones": sorted(influencing)}
    return result

def evaluated_motion(scene, expected, mesh_bindings, animation_witness, bone_witness):
    """Bounded isolated clip sampling, in mesh-local units (not object motion).

    Called on a freshly reopened master after export. Changes to animation
    selection are process-local and never saved or used for the re-export.
    """
    rigs = {rig for _, rig in mesh_bindings}
    selections = {}
    for rig in rigs:
        ad = rig.animation_data
        if not ad:
            continue
        tracks = list(ad.nla_tracks)
        solo = any(t.is_solo for t in tracks)
        eligible = [t for t in tracks if ad.use_nla and not t.mute
                    and (not solo or t.is_solo)]
        for t in tracks:
            t.is_solo = False
        selections[rig] = (ad, tracks, eligible, ad.action, ad.action_slot,
                           {b.name: b.matrix_basis.copy() for b in rig.pose.bones})

    # Tag the reopened, process-local authored meshes only. Never introduce
    # diagnostic attributes into the exported GLB or the immutable master.
    identity = {}
    seen = set()
    for obj, _ in mesh_bindings:
        mesh = obj.data
        key = mesh.as_pointer()
        if key not in seen:
            name = "arctic_qa_vertex_identity"
            while mesh.attributes.get(name) is not None:
                name += "_"
                require(len(name) < 60, "Vertex identity attribute namespace exhausted")
            attr = mesh.attributes.new(name=name, type="INT", domain="POINT")
            # Nonzero IDs also expose attributes default-initialized to zero.
            attr.data.foreach_set("value", np.arange(1, len(mesh.vertices) + 1, dtype=np.int32))
            mesh.update()
            identity[key] = (attr.name, len(mesh.vertices))
            seen.add(key)
    bpy.context.view_layer.update()

    def coordinates(obj):
        depsgraph = bpy.context.evaluated_depsgraph_get()
        evaluated = obj.evaluated_get(depsgraph)
        mesh = evaluated.to_mesh(preserve_all_data_layers=True, depsgraph=depsgraph)
        try:
            require(0 < len(mesh.vertices) <= 1000000, "Evaluated vertex budget exceeded")
            name, count = identity[obj.data.as_pointer()]
            attr = mesh.attributes.get(name)
            require(attr is not None and attr.domain == "POINT" and attr.data_type == "INT",
                    "Evaluated authored vertex identity unavailable")
            require(len(mesh.vertices) == count and len(attr.data) == count,
                    "Evaluated authored vertex identity count mismatch")
            ids = np.empty(count, dtype=np.int32)
            attr.data.foreach_get("value", ids)
            require(bool(np.array_equal(ids, np.arange(1, count + 1, dtype=np.int32))),
                    "Evaluated authored vertex identity order mismatch")
            values = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
            mesh.vertices.foreach_get("co", values)
            require(bool(np.isfinite(values).all()), "Nonfinite evaluated mesh coordinates")
            return values.reshape(-1, 3)
        finally:
            evaluated.to_mesh_clear()

    def distance(a, b):
        require(a.shape == b.shape, "Evaluated mesh vertex count changed within clip")
        delta = a.astype(np.float64) - b
        return float(np.sqrt(np.max(np.sum(delta * delta, axis=1))))

    # Count both sides of paired evaluations across the entire asset.
    remaining_vertex_samples = 150000000
    # Extra native-frame comparisons do not consume the existing paired-motion
    # budget. Divide the extra budget among clips to avoid starving later clips.
    remaining_extra_samples = 12000000
    extra_per_clip = remaining_extra_samples // max(1, len(expected))
    results = {}
    # Shared rig, bounded mesh-qualified sampling. Every participating
    # mesh must satisfy the same conservative linear deformation contract.
    sample_objects = []
    candidate_objects = sorted(mesh_bindings, key=lambda pair: pair[0].name)
    if 1 <= len(candidate_objects) <= 8 and len({rig for _,rig in candidate_objects}) == 1:
        for obj,rig in candidate_objects:
            if len(obj.modifiers) != 1 or obj.data.shape_keys is not None:
                break
            mod = obj.modifiers[0]
            if (mod.type != "ARMATURE" or mod.use_deform_preserve_volume
                    or mod.use_bone_envelopes or mod.vertex_group or mod.use_multi_modifier):
                break
            sample_objects.append(obj)
        if len(sample_objects) != len(candidate_objects):
            sample_objects = []
    if not sample_objects:
        animation_witness.update(status="unsupported", reason="Requires one to eight meshes with only linear armature deformation on one shared rig")
    else:
        # Allocate at least one probe per mesh, then round-robin the remaining
        # budget, bounded by the actual vertex count in each mesh.
        allocations = {obj.name: 0 for obj in sample_objects}
        for _ in range(32):
            eligible = [obj for obj in sample_objects if allocations[obj.name] < len(obj.data.vertices)]
            if not eligible:
                break
            obj = min(eligible, key=lambda obj: (allocations[obj.name], obj.name))
            allocations[obj.name] += 1
        mesh_indices = {}
        for obj in sample_objects:
            n, count = len(obj.data.vertices), allocations[obj.name]
            mesh_indices[obj.name] = sorted({i*(n-1)//max(1,count-1) for i in range(count)})
        animation_witness.update(status="sampled", mesh=sample_objects[0].name,
                                 meshIndices=mesh_indices, clips={})
        sample_rig = candidate_objects[0][1]
        roots = sorted(b.name for b in sample_rig.data.bones if b.parent is None)
        animation_witness["rootBone"] = roots[0] if len(roots) == 1 else None
        animation_witness["boneNames"] = sorted(b.name for b in sample_rig.data.bones)
    for name in sorted(expected):
        participating = set()
        intervals = []
        for rig, (ad, tracks, eligible, action, slot, basis) in selections.items():
            ad.action = None
            for track in tracks:
                track.mute = True
            for bone in rig.pose.bones:
                bone.matrix_basis = basis[bone.name]
            if tracks:
                for track in eligible:
                    if track.name != name:
                        continue
                    strips = [strip for strip in track.strips if strip.action and not strip.mute]
                    if strips:
                        track.mute = False
                        participating.add(rig)
                        intervals.extend((float(strip.frame_start), float(strip.frame_end))
                                         for strip in strips)
            elif action and action.name == name:
                ad.action = action
                if slot is not None:
                    ad.action_slot = slot
                participating.add(rig)
                intervals.append(tuple(float(v) for v in action.frame_range))
        require(intervals and all(math.isfinite(a) and math.isfinite(b) and a < b
                                  for a, b in intervals),
                "Missing or invalid evaluated clip interval: " + name)
        require(len(intervals) <= 16, "Evaluated clip interval budget exceeded")
        start = min(a for a, _ in intervals)
        end = max(b for _, b in intervals)
        # Uniform coverage plus the midpoint and endpoints of each strip.
        frames = sorted({start + (end - start) * i / 16 for i in range(17)}
                        | {v for a, b in intervals for v in (a, (a + b) / 2, b)})
        objects = [obj for obj, rig in mesh_bindings if rig in participating]
        require(objects, "No bound mesh for evaluated clip: " + name)
        modifiers = [next(m for m in obj.modifiers if m.type == "ARMATURE"
                          and m.object in participating) for obj in objects]
        first = previous = first_contribution = None
        maximum = step = endpoint = contribution_change = contribution_peak = 0.0
        paired_vertex_samples = 0
        paired_frames = set(frames)
        sample_frames = set()
        if sample_objects:
            if len(intervals) == 1 and start.is_integer() and end.is_integer() and end-start >= 2:
                first_frame, last_frame = int(start), int(end)
                native_count = last_frame-first_frame+1
                desired_count = min(native_count, 25)
                desired = {first_frame+i*(native_count-1)//(desired_count-1) for i in range(desired_count)}
                native_paired = {int(f) for f in paired_frames if float(f).is_integer()}
                # Prefer the desired evenly spaced frames; reuse already
                # evaluated integer frames when the extra sample cap binds.
                extras = sorted(desired-native_paired)
                vertex_cost = sum(len(obj.data.vertices) for obj in objects)
                allowance = min(len(extras), extra_per_clip//vertex_cost,
                                remaining_extra_samples//vertex_cost)
                if allowance == len(extras):
                    sample_frames = desired
                else:
                    chosen = ({extras[0]} if allowance == 1 else
                              {extras[i*(len(extras)-1)//(allowance-1)] for i in range(allowance)}
                              if allowance > 1 else set())
                    available = sorted(native_paired | chosen)
                    count = min(len(available), 25)
                    sample_frames = {available[i*(len(available)-1)//(count-1)] for i in range(count)} if count > 1 else set(available)
                if len(sample_frames) >= 3:
                    animation_witness["clips"][name] = {
                        "duration": (end-start)*scene.render.fps_base/scene.render.fps,
                        "firstFrame": first_frame, "lastFrame": last_frame,
                        "secondsPerFrame": scene.render.fps_base/scene.render.fps,
                        "extraVertexSamples": len(sample_frames-paired_frames)*vertex_cost,
                        "budgetLimited": allowance < len(extras), "samples": []}
                    remaining_extra_samples -= len(sample_frames-paired_frames)*vertex_cost
                else:
                    sample_frames = set()
                    animation_witness["clips"][name] = {"unsupported": "Native frame coverage limited by sample budget"}
            else:
                animation_witness["clips"][name] = {"unsupported": "Requires single integral interval with at least three native frames"}
        for frame in sorted(paired_frames | sample_frames):
            whole = math.floor(frame)
            scene.frame_set(whole, subframe=frame - whole)
            current = [coordinates(obj) for obj in objects]
            if sample_objects and frame in sample_frames:
                positions = []
                for obj in sample_objects:
                    evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
                    matrix = np.array(evaluated.matrix_world, dtype=np.float64)
                    points = current[objects.index(obj)][mesh_indices[obj.name]].astype(np.float64)
                    world_points = points @ matrix[:3,:3].T + matrix[:3,3]
                    yup = world_points[:, [0,2,1]]
                    yup[:,2] *= -1
                    require(bool(np.isfinite(yup).all()), "Nonfinite source animation witness")
                    positions.extend(yup.tolist())
                row = {"frame": int(frame),
                       "seconds": (frame-start)*scene.render.fps_base/scene.render.fps,
                       "positions": positions}
                evaluated_rig = sample_rig.evaluated_get(bpy.context.evaluated_depsgraph_get())
                row["boneOffset"] = bone_witness.tell()
                for bone_name in animation_witness["boneNames"]:
                    world = np.array(evaluated_rig.matrix_world @ evaluated_rig.pose.bones[bone_name].matrix,
                                     dtype=np.float64)
                    world = world[[0,2,1,3], :]
                    world[2,:] *= -1
                    require(bool(np.isfinite(world).all()), "Nonfinite evaluated bone transform")
                    bone_witness.write(struct.pack("<12f", *world[:3,:].ravel()))
                    if bone_name == animation_witness["rootBone"]:
                        row["rootWorld"] = world.ravel().tolist()
                animation_witness["clips"][name]["samples"].append(row)
            # Additional native frames compare actual evaluated positions
            # only; preserve the original paired-motion sampling schedule.
            if frame not in paired_frames:
                continue
            vertex_count = sum(len(v) for v in current)
            require(vertex_count <= 1000000, "Evaluated clip vertex budget exceeded")
            require(2 * vertex_count <= remaining_vertex_samples,
                    "Paired evaluated vertex-sample budget exceeded")
            remaining_vertex_samples -= 2 * vertex_count
            paired_vertex_samples += 2 * vertex_count
            # Disable only the bound armature modifiers, not shape keys or
            # other animation. Compare the same frame and full modifier stack.
            try:
                for modifier in modifiers:
                    modifier.show_viewport = False
                bpy.context.view_layer.update()
                baseline = [coordinates(obj) for obj in objects]
            finally:
                for modifier in modifiers:
                    modifier.show_viewport = True
                bpy.context.view_layer.update()
            require(all(a.shape == b.shape for a, b in zip(current, baseline)),
                    "Armature counterfactual vertex count mismatch")
            contribution = [a.astype(np.float64) - b for a, b in zip(current, baseline)]
            contribution_peak = max(contribution_peak, max(
                float(np.sqrt(np.max(np.sum(v * v, axis=1)))) for v in contribution))
            if first is None:
                first = current
                first_contribution = contribution
            else:
                contribution_change = max(contribution_change, max(
                    distance(a, b) for a, b in zip(first_contribution, contribution)))
                endpoint = max(distance(a, b) for a, b in zip(first, current))
                maximum = max(maximum, endpoint)
                step = max(step, max(distance(a, b) for a, b in zip(previous, current)))
            previous = current
        require(maximum > 1e-6, "Required clip lacks evaluated mesh movement: " + name)
        require(contribution_change > 1e-6,
                "Required clip lacks changing armature contribution: " + name)
        results[name] = {"samples": len(frames), "frameStart": start, "frameEnd": end,
                         "maxDisplacement": maximum, "maxSampleStep": step,
                         "endpointDisplacement": endpoint,
                         "maxArmatureContribution": contribution_peak,
                         "maxArmatureContributionChange": contribution_change,
                         "pairedVertexSamples": paired_vertex_samples,
                         "authoredVertexIdentityVerified": True}
    return results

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
    bound_rigs = {}
    skin_bindings = {}
    remaining_weight_entries = 8000000
    mesh_world = {}
    witness = Path("/output/skin-vertices.jsonl").open("wb")
    witness.write(b'["source-skin-vertices-v1"]\n')
    bpy.context.view_layer.update()
    for obj in meshes:
        mesh = obj.data
        require(len(mesh.polygons) > 0 and len(mesh.uv_layers) > 0 and
                any(m is not None for m in mesh.materials), "Mesh lacks editable faces, UV or material")
        require(all(math.isfinite(x) for v in mesh.vertices for x in v.co), "Nonfinite editable coordinates")
        modifiers = [m for m in obj.modifiers if m.type == "ARMATURE" and m.object in rigs]
        weighted = 0
        blended = 0
        used_bones = set()
        if args.rig == "yes":
            require(len(modifiers) == 1, "Expected exactly one scene armature modifier per mesh")
            modifier = modifiers[0]
            rig = modifier.object
            require(modifier.show_viewport and modifier.show_render and modifier.use_vertex_groups
                    and rig.data.pose_position == "POSE",
                    "Inactive vertex-group armature deformation")
            relative = binding_transform(obj, rig)
            mesh_world[obj.name] = [exact_float(v) for row in obj.matrix_world for v in row]
            names = {b.name for b in rig.data.bones if b.use_deform}
            groups = {g.index: g.name for g in obj.vertex_groups if g.name in names}
            mask = obj.vertex_groups.get(modifier.vertex_group) if modifier.vertex_group else None
            require(not modifier.vertex_group or mask is not None, "Missing armature mask group")
            weight_hash, coordinate_hash, mask_hash = (hashlib.sha256() for _ in range(3))
            entry_count = 0
            for v in mesh.vertices:
                remaining_weight_entries -= len(v.groups)
                require(remaining_weight_entries >= 0, "Skin weight entry budget exceeded")
                entries = [g for g in v.groups if g.group in groups]
                weights = [g.weight for g in entries]
                require(weights and all(math.isfinite(w) and w >= 0 for w in weights)
                        and abs(sum(weights) - 1) <= 0.001, "Missing or non-normalized deform weights")
                positive = [groups[g.group] for g in entries if g.weight > 0]
                # Resolve names, not Blender's mutable vertex-group indices.
                # Stream one canonical record per authored vertex.
                row = sorted((groups[g.group], exact_float(g.weight))
                             for g in entries if g.weight > 0)
                weight_hash.update(canonical_bytes([v.index, row]) + b"\n")
                position = [exact_float(x) for x in v.co]
                coordinate_hash.update(canonical_bytes([v.index, position]) + b"\n")
                witness.write(canonical_bytes([obj.name, v.index, position, row]) + b"\n")
                if mask is not None:
                    value = next((g.weight for g in v.groups if g.group == mask.index), 0.0)
                    require(0 <= value <= 1, "Invalid armature mask weight")
                    mask_hash.update(canonical_bytes([v.index, exact_float(value)]) + b"\n")
                entry_count += len(row)
                used_bones.update(positive)
                blended += int(len(positive) > 1)
                weighted += 1
            binding = {"rig": rig.name, "vertexCount": len(mesh.vertices),
                       "positiveWeightEntries": entry_count,
                       "deformWeightsSHA256": weight_hash.hexdigest(),
                       "authoredPositionsSHA256": coordinate_hash.hexdigest(),
                       "maskWeightsSHA256": mask_hash.hexdigest() if mask is not None else None,
                       "options": {"vertexGroups": bool(modifier.use_vertex_groups),
                                   "boneEnvelopes": bool(modifier.use_bone_envelopes),
                                   "preserveVolume": bool(modifier.use_deform_preserve_volume),
                                   "multiModifier": bool(modifier.use_multi_modifier),
                                   "maskGroup": modifier.vertex_group,
                                   "invertMask": bool(modifier.invert_vertex_group)},
                       "savedFrame": scene.frame_current,
                       "savedSubframe": exact_float(scene.frame_subframe),
                       "meshToRigMatrix": relative}
            skin_bindings[obj.name] = {"binding": binding,
                                       "bindingSHA256": hashlib.sha256(canonical_bytes(binding)).hexdigest()}
            influencing = bound_rigs.setdefault(rig, set())
            for name in used_bones:
                bone = rig.data.bones[name]
                while bone is not None:
                    influencing.add(bone.name)
                    bone = bone.parent
        mesh_rows.append({"name": obj.name, "vertices": len(mesh.vertices),
                          "polygons": len(mesh.polygons), "uvLayers": len(mesh.uv_layers),
                          "materialSlots": len(mesh.materials), "weightedVertices": weighted,
                          "blendedWeightVertices": blended, "positiveWeightBones": sorted(used_bones)})
    witness.close()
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
        for rig, influencing_bones in bound_rigs.items():
            ad = rig.animation_data
            if not ad:
                continue
            if ad.action and not ad.nla_tracks:
                skeletal[ad.action.name] = skeletal.get(ad.action.name, 0) + moving_pose_curves(
                    rig, ad.action, ad.action_slot, influencing_bones)
            solo = any(t.is_solo for t in ad.nla_tracks)
            for track in ad.nla_tracks:
                if track.mute or (solo and not track.is_solo):
                    continue
                for strip in track.strips:
                    if strip.action and not strip.mute:
                        skeletal[track.name] = skeletal.get(track.name, 0) + moving_pose_curves(
                            rig, strip.action, strip.action_slot, influencing_bones)
        missing = sorted(name for name in expected if skeletal.get(name, 0) == 0)
        require(not missing, "Required clip lacks varying bound skeletal channel: " + str(missing))
    contracts = skeletal_contract(bound_rigs)
    # Capture the armature world transform before the exporter changes scene
    # state. The parent compares this independent source witness to GLB bytes.
    armature_world = {rig.name: [exact_float(v) for row in rig.matrix_world for v in row]
                      for rig in bound_rigs}
    verify_seconds = time.monotonic() - started - open_seconds
    started = time.monotonic()
    output = Path("/output/reexport.glb")
    # Canonical normal-mapped models need TANGENT; other masters keep the original
    # export settings. Same rule: producer/blender_io.py.
    optional = {}
    if any(n.type == "NORMAL_MAP" for m in bpy.data.materials if m.use_nodes for n in m.node_tree.nodes):
        optional["export_tangents"] = True
    bpy.ops.export_scene.gltf(filepath=str(output), export_format="GLB",
        export_animations=True, export_animation_mode="NLA_TRACKS",
        export_force_sampling=True, export_frame_range=False, export_yup=True, **optional)
    require(output.is_file() and 0 < output.stat().st_size <= 50 * 1024 * 1024, "Export size outside profile")
    export_seconds = time.monotonic() - started
    motion_started = time.monotonic()
    motion = {}
    animation_witness = {"status": "unsupported", "reason": "Not a rigged model"}
    # Reopen the unchanged source rather than risk measuring exporter-mutated
    # state; retain plain evidence from the original inspection before reopening.
    bone_count = sum(len(r.data.bones) for r in rigs)
    influence_rows = {rig.name: sorted(bones) for rig, bones in bound_rigs.items()}
    bone_witness = Path("/output/bone-transforms.bin").open("wb")
    bone_witness.write(b"ARCBONE1")
    if args.rig == "yes":
        binding_names = [(obj.name, next(m.object.name for m in obj.modifiers
                          if m.type == "ARMATURE" and m.object in rigs)) for obj in meshes]
        bpy.ops.wm.open_mainfile(filepath=str(master), load_ui=False, use_scripts=False)
        require(not bpy.app.autoexec_fail, "Embedded automatic script requested")
        scene = bpy.context.scene
        motion = evaluated_motion(scene, expected,
                                  [(scene.objects[obj], scene.objects[rig])
                                   for obj, rig in binding_names], animation_witness, bone_witness)
    bone_witness.close()
    require(hashlib.sha256(master.read_bytes()).hexdigest() == source_hash, "Source changed")
    result = {"sourceSHA256": source_hash, "reexportSHA256": hashlib.sha256(output.read_bytes()).hexdigest(),
              "asset": args.asset, "blenderVersion": bpy.app.version_string,
              "blenderVersionTuple": list(bpy.app.version),
              "meshObjects": mesh_rows, "bones": bone_count,
              "editableClipNames": sorted(actual), "editableKeyOrSamplePointsByClip": actual,
              "movingBoundPoseCurvesByClip": skeletal,
              "skinInfluencingBonesByRig": influence_rows,
              "skeletalContractByRig": contracts,
              "armatureWorldMatrixByRig": armature_world,
              "skinBindingByMesh": skin_bindings,
              "meshWorldMatrixByMesh": mesh_world,
              "evaluatedMeshMotionByClip": motion,
              "sourceAnimationWitness": animation_witness,
              "images": images,
              "timingSeconds": {"open": open_seconds, "inspect": verify_seconds, "export": export_seconds,
                                "evaluatedMotion": time.monotonic() - motion_started}}
    Path("/output/source-evidence.json").write_text(json.dumps(result, separators=(",", ":"), allow_nan=False))

if __name__ == "__main__":
    inspect()
