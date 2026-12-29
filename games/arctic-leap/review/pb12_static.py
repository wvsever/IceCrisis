"""Read-only PB-12 review of the exact owner-registered GLB, not acceptance.

Blender 4.5.14 CPU only; use --preflight with ordinary Python for identity checks.
Never writes to the repository or reads external reference photographs.
"""
import argparse
import hashlib
import html
import itertools
import json
import math
from pathlib import Path
import re
import struct
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[3]
MODEL = "games/arctic-leap/game/public/models/polar-bear-cub.glb"
REGISTER = "games/arctic-leap/docs/owner-approved-models.md"
PROFILE = "pb12-static-bind-neutral-v1"
CENTER = (0.0, -0.045, 0.4)
SCALE = 1.6
RESOLUTION = 768
SAMPLES = 8
DETAIL_PROFILE = "pb12-region-bind-neutral-v1"
TOPOLOGY_PROFILE = "pb12-topology-rig-bind-v1"
MAX_TOPOLOGY_EDGES = 1_500_000
MAX_RIG_BONES = 256
DETAIL_RESOLUTION = 640
HEAD_CENTER = (0.0, -0.445, 0.69)
HEAD_SCALE = .55
# Blender world axes, not unverified anatomical left/right labels.
PAW_CENTERS = {
    "front-positive-x": (.10, -.13, .07),
    "front-negative-x": (-.10, -.13, .07),
    "rear-positive-x": (.142, .28, .07),
    "rear-negative-x": (-.142, .28, .07),
}
PAW_SCALE = .30
VIEWS = {
    "front": (0, -1, 0), "rear": (0, 1, 0),
    "left": (-1, 0, 0), "right": (1, 0, 0),
    "front-left": (-1, -1, 0), "front-right": (1, -1, 0),
}
MATERIAL_GROUPS = {
    frozenset({"bear-coat"}): "body",
    frozenset({"bear-fur"}): "fur",
    frozenset({"bear-eye", "bear-claw", "bear-mouth"}): "details",
}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def paw_region(point):
    """Classify actual claw landmarks, not a guessed ground-contact interval."""
    x, y, z = point
    require(all(math.isfinite(v) for v in point), "Nonfinite claw landmark")
    require(abs(x) > .02 and abs(y) > .05 and -.02 < z < .12,
            "Claw landmark incompatible with fixed paw profile")
    return ("front" if y < 0 else "rear") + ("-positive-x" if x > 0 else "-negative-x")


def paw_landmarks(points):
    groups = {name: [] for name in PAW_CENTERS}
    for point in points:
        groups[paw_region(point)].append(point)
    require(all(groups.values()), "Missing one or more paw landmark regions")
    return groups


def edge_incidence(edges, polygons):
    """Indexed topology only; UV/normal splits are not welded or inferred."""
    counts = {}
    for a, b in edges:
        key = tuple(sorted((a, b)))
        require(a != b and key not in counts, "Invalid or duplicate indexed edge")
        require(len(counts) < MAX_TOPOLOGY_EDGES, "Topology edge budget exceeded")
        counts[key] = 0
    face_count = 0
    for polygon in polygons:
        face_count += 1
        require(face_count <= MAX_TOPOLOGY_EDGES, "Topology face budget exceeded")
        require(len(polygon) >= 3, "Invalid polygon")
        for a, b in zip(polygon, polygon[1:] + polygon[:1]):
            key = tuple(sorted((a, b)))
            require(key in counts, "Polygon references missing indexed edge")
            counts[key] += 1
    return {"edges": len(counts), "polygons": face_count,
            "looseEdges": sum(n == 0 for n in counts.values()),
            "boundaryEdges": sum(n == 1 for n in counts.values()),
            "twoFaceEdges": sum(n == 2 for n in counts.values()),
            "multiFaceEdges": sum(n > 2 for n in counts.values())}


def rig_svg(projected):
    """Standalone matched-camera x-ray diagram, never a photorealism render."""
    require(0 < len(projected) <= MAX_RIG_BONES, "Invalid rig inventory")
    parts = ['<svg xmlns="http://www.w3.org/2000/svg" width="768" height="768" viewBox="0 0 768 768">',
             '<rect width="768" height="768" fill="#17212b"/>',
             '<g stroke="#bce3f6" stroke-width="2" fill="#f3ae5a">']
    for bone in projected:
        head, tail = bone["head"], bone["tail"]
        require(all(math.isfinite(v) and 0 <= v <= 1 for p in (head, tail) for v in p),
                "Projected joint outside fixed camera")
        x1, y1 = head[0]*768, (1-head[1])*768
        x2, y2 = tail[0]*768, (1-tail[1])*768
        name = html.escape(bone["name"], quote=True)
        parts.append(f'<g><title>{name}</title><line x1="{x1:.4f}" y1="{y1:.4f}" x2="{x2:.4f}" y2="{y2:.4f}"/>'
                     f'<circle cx="{x1:.4f}" cy="{y1:.4f}" r="3"/></g>')
    parts += ['</g>', '<text x="16" y="28" fill="#ffffff" font-size="15">Imported bind rig / x-ray diagram</text>', '</svg>']
    return "\n".join(parts) + "\n"


def digest(data):
    return hashlib.sha256(data).hexdigest()


def git(*args):
    return subprocess.check_output(["git", "-C", str(ROOT), *args])


def glb_json(data):
    require(20 <= len(data) <= 64 * 1024 * 1024, "GLB size outside review budget")
    magic, version, length, chunk, tag = struct.unpack_from("<4sIII4s", data)
    require(magic == b"glTF" and version == 2 and length == len(data), "Invalid GLB header")
    require(tag == b"JSON" and 0 < chunk <= min(len(data) - 20, 4 * 1024 * 1024)
            and chunk % 4 == 0, "Invalid GLB JSON chunk")
    doc = json.loads(data[20:20 + chunk])
    require(doc.get("asset", {}).get("version") == "2.0", "Not glTF 2.0")
    for item in doc.get("buffers", []) + doc.get("images", []):
        require("uri" not in item, "External/data URI not allowed in review input")
    return doc


def registered_identity(register):
    rows = re.findall(r"^\| `polar-bear-cub\.glb` \| `([a-f0-9]{64})` \| `([a-f0-9]{64})` \|$", register, re.M)
    require(len(rows) == 1, "Missing or ambiguous owner registration")
    return rows[0]


def preflight(head):
    require(re.fullmatch(r"[a-f0-9]{40}", head), "Require full Git head")
    require(git("rev-parse", "HEAD").decode().strip() == head, "Wrong checkout")
    expected, revision = registered_identity(git("show", head + ":" + REGISTER).decode())
    path = ROOT / MODEL
    require(path.is_file() and not path.is_symlink() and path.resolve() == path,
            "Missing or redirected model")
    require(path.stat().st_size <= 64 * 1024 * 1024, "GLB exceeds review budget")
    data = path.read_bytes()
    require(digest(data) == expected, "Model differs from owner-registered SHA-256")
    blob = hashlib.sha1(("blob %d\0" % len(data)).encode() + data).hexdigest()
    require(blob == git("rev-parse", head + ":" + MODEL).decode().strip(),
            "Model bytes differ from exact Git head")
    doc = glb_json(data)
    # This profile is explicitly bound to the current authored material partition.
    groups = []
    for mesh in doc.get("meshes", []):
        names = frozenset(doc["materials"][p["material"]]["name"] for p in mesh["primitives"])
        require(names in MATERIAL_GROUPS, "Unknown mesh partition; update reviewed mapping")
        groups.append(MATERIAL_GROUPS[names])
    require(sorted(groups) == ["body", "details", "fur"], "Unexpected material partitions")
    return path, {"head": head, "assetPath": MODEL, "runtimeSHA256": expected,
                  "gitBlob": blob, "factoryRevision": revision, "bytes": len(data),
                  "profile": PROFILE, "ownerRegistered": True,
                  "sourceMasterVerified": False, "artisticAcceptance": False,
                  "runtimeAcceptance": False, "productionApproval": False}


def render(path, identity, out):
    import bpy
    from mathutils import Vector
    from bpy_extras.object_utils import world_to_camera_view

    require(tuple(bpy.app.version) == (4, 5, 14), "Unqualified Blender version")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    require(bpy.ops.import_scene.gltf(filepath=str(path)) == {"FINISHED"}, "GLB import failed")
    scene = bpy.context.scene
    rigs = [o for o in scene.objects if o.type == "ARMATURE"]
    require(len(rigs) == 1, "Expected one imported rig")
    helpers = {b.custom_shape.as_pointer() for rig in rigs
               for b in rig.pose.bones if b.custom_shape is not None}
    groups = {}
    for obj in list(scene.objects):
        if obj.as_pointer() in helpers:
            obj.hide_render = True
        elif obj.type in {"CAMERA", "LIGHT"}:
            bpy.data.objects.remove(obj, do_unlink=True)
        elif obj.type == "MESH":
            names = frozenset(s.material.name for s in obj.material_slots if s.material)
            require(names in MATERIAL_GROUPS, "Unexpected imported mesh/material group")
            group = MATERIAL_GROUPS[names]
            require(group not in groups, "Ambiguous imported group")
            groups[group] = obj
    require(set(groups) == {"body", "details", "fur"}, "Incomplete imported mesh partition")
    require(sum(len(o.data.vertices) for o in groups.values()) <= 1_000_000,
            "Mesh vertex budget exceeded")
    for obj in list(scene.objects):
        if obj.animation_data:
            obj.animation_data_clear()
        if obj.type == "MESH" and obj.data.shape_keys:
            obj.data.shape_keys.animation_data_clear()
    rigs[0].data.pose_position = "REST"
    scene.frame_set(0)
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    bounds = {}
    for group, obj in groups.items():
        evaluated = obj.evaluated_get(deps)
        mesh = evaluated.to_mesh()
        try:
            require(0 < len(mesh.vertices) <= 1_000_000, "Invalid evaluated vertex count")
            lo, hi = [math.inf] * 3, [-math.inf] * 3
            for vertex in mesh.vertices:
                p = evaluated.matrix_world @ vertex.co
                require(all(math.isfinite(x) for x in p), "Nonfinite geometry")
                for i in range(3):
                    lo[i], hi[i] = min(lo[i], p[i]), max(hi[i], p[i])
            bounds[group] = [lo, hi]
        finally:
            evaluated.to_mesh_clear()
    # Source glTF +Z is the muzzle/eye end (Blender -Y after glTF import).
    # Fail closed if the independently identifiable facial material no longer
    # occupies the expected end, instead of guessing view labels.
    details = groups["details"].evaluated_get(deps)
    mesh = details.to_mesh()
    try:
        def material_points(name):
            slots = {i for i, slot in enumerate(groups["details"].material_slots)
                     if slot.material and slot.material.name == name}
            vertices = {v for p in mesh.polygons if p.material_index in slots for v in p.vertices}
            require(vertices, "Missing material landmarks: " + name)
            points = [tuple(details.matrix_world @ mesh.vertices[i].co) for i in sorted(vertices)]
            require(all(math.isfinite(v) for point in points for v in point),
                    "Nonfinite material landmark")
            return points

        eyes = material_points("bear-eye")
        mouth = material_points("bear-mouth")
        claws = paw_landmarks(material_points("bear-claw"))
        eye_y = sum(p[1] for p in eyes) / len(eyes)
        require(eye_y < CENTER[1] - .15, "Face orientation incompatible with fixed profile")
        head_landmarks = eyes + mouth
        for name in ("head", "ear.L", "ear.R"):
            bone = rigs[0].data.bones.get(name)
            require(bone is not None, "Missing head-region bone: " + name)
            head_landmarks.append(tuple(rigs[0].matrix_world @ bone.head_local))
    finally:
        details.to_mesh_clear()
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = SAMPLES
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
    scene.world = bpy.data.worlds.new("PB12 neutral world")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (.22, .22, .22, 1)
    bg.inputs[1].default_value = .7
    center = Vector(CENTER)
    lights = []
    for name, pos, energy, size in [
        ("key", (2, -3, 3), 280, 2.5), ("fill", (-2, -1, 2), 180, 2.5),
        ("rim", (1, 3, 3), 220, 2.5),
    ]:
        light = bpy.data.lights.new(name, "AREA")
        light.energy, light.size, light.color = energy, size, (1, 1, 1)
        obj = bpy.data.objects.new(name, light)
        scene.collection.objects.link(obj)
        obj.location = center + Vector(pos)
        obj.rotation_euler = (center - obj.location).to_track_quat("-Z", "Y").to_euler()
        lights.append({"name": name, "location": list(obj.location), "energyWatts": energy,
                       "sizeMetres": size, "color": [1, 1, 1]})
    cam_data = bpy.data.cameras.new("PB12 orthographic")
    cam_data.type, cam_data.ortho_scale = "ORTHO", SCALE
    cam_data.clip_start, cam_data.clip_end = .01, 20
    cam = bpy.data.objects.new("PB12 camera", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    clay = bpy.data.materials.new("PB12 neutral clay")
    clay.use_nodes = True
    shader = clay.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (.48, .48, .48, 1)
    shader.inputs["Roughness"].default_value = .8
    results = []
    for mode in ("fur-on", "fur-off", "clay"):
        groups["fur"].hide_render = mode != "fur-on"
        bpy.context.view_layer.material_override = clay if mode == "clay" else None
        for name, direction in VIEWS.items():
            cam.location = center + Vector(direction).normalized() * 4
            cam.rotation_euler = (center - cam.location).to_track_quat("-Z", "Y").to_euler()
            bpy.context.view_layer.update()
            # Common framing; test even hidden fur so all compared views match.
            for lo, hi in bounds.values():
                for point in itertools.product(*zip(lo, hi)):
                    uv = world_to_camera_view(scene, cam, Vector(point))
                    require(.025 < uv.x < .975 and .025 < uv.y < .975 and uv.z > 0,
                            "Model exceeds fixed framing; explicit new profile required")
            target = out / (mode + "-" + name + ".png")
            scene.render.filepath = str(target)
            require(bpy.ops.render.render(write_still=True) == {"FINISHED"}, "Render failed")
            data = target.read_bytes()
            require(len(data) > 100 and data[:8] == b"\x89PNG\r\n\x1a\n"
                    and struct.unpack_from(">II", data, 16) == (RESOLUTION, RESOLUTION),
                    "Missing or invalid render")
            results.append({"path": target.name, "sha256": digest(data), "bytes": len(data),
                            "case": "S01" if mode == "fur-on" else "S02",
                            "mode": mode, "view": name,
                            "cameraWorldMatrix": [list(row) for row in cam.matrix_world]})
    require(len(results) == 18, "Incomplete static render inventory")

    # Retain exactly the v1 full-body profile; detailed views use their own
    # fixed framing and independent evidence labels. No automatic recentering.
    scene.render.resolution_x = scene.render.resolution_y = DETAIL_RESOLUTION

    def capture_detail(case, region, mode, view, target_center, scale, direction, landmarks):
        groups["fur"].hide_render = mode == "fur-off"
        bpy.context.view_layer.material_override = None
        target_center = Vector(target_center)
        cam_data.ortho_scale = scale
        cam.location = target_center + Vector(direction).normalized() * 4
        cam.rotation_euler = (target_center - cam.location).to_track_quat("-Z", "Y").to_euler()
        bpy.context.view_layer.update()
        for point in landmarks:
            uv = world_to_camera_view(scene, cam, Vector(point))
            require(.025 < uv.x < .975 and .025 < uv.y < .975 and uv.z > 0,
                    "Region landmark outside fixed detail profile: " + region + "/" + view)
        target = out / (region + "-" + mode + "-" + view + ".png")
        scene.render.filepath = str(target)
        require(bpy.ops.render.render(write_still=True) == {"FINISHED"}, "Detail render failed")
        data = target.read_bytes()
        require(len(data) > 100 and data[:8] == b"\x89PNG\r\n\x1a\n"
                and struct.unpack_from(">II", data, 16) == (DETAIL_RESOLUTION, DETAIL_RESOLUTION),
                "Missing or invalid detail render")
        results.append({"path": target.name, "sha256": digest(data), "bytes": len(data),
                        "case": case, "region": region, "mode": mode, "view": view,
                        "profile": DETAIL_PROFILE, "resolution": DETAIL_RESOLUTION,
                        "centerMetres": list(target_center), "orthoScaleMetres": scale,
                        "landmarkCount": len(landmarks),
                        "cameraWorldMatrix": [list(row) for row in cam.matrix_world]})

    for mode in ("fur-on", "fur-off"):
        for view, direction in (("front", (0, -1, 0)),
                                ("side", (1, 0, 0)),
                                ("three-quarter", (1, -1, 0))):
            capture_detail("S03", "head", mode, view, HEAD_CENTER, HEAD_SCALE,
                           direction, head_landmarks)
    for region, target_center in PAW_CENTERS.items():
        side = 1 if target_center[0] > 0 else -1
        # Slight off-axis tilt gives a stable up-vector for vertical cameras.
        # The intact model may occlude pads or toes; do not hide other limbs
        # or claim that a camera-frustum witness proves surface visibility.
        for view, direction in (("outer-side", (side, 0, 0)),
                                ("dorsal", (0, -.001, 1)),
                                ("underside", (0, -.001, -1))):
            capture_detail("S04", region, "fur-on", view, target_center, PAW_SCALE,
                           direction, claws[region])
    require(len(results) == 36 and len({item["path"] for item in results}) == 36,
            "Incomplete or duplicate diagnostic render inventory")

    # Same body camera and bind pose. Shader shows actual imported triangulated
    # surface, not editable Blender quad topology. No mesh/rig modification.
    groups["fur"].hide_render = True
    wire = bpy.data.materials.new("PB12 imported triangle edges")
    wire.use_nodes = True
    nodes = wire.node_tree.nodes
    links = wire.node_tree.links
    bsdf = nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = .85
    edge = nodes.new("ShaderNodeWireframe")
    edge.use_pixel_size = True
    edge.inputs["Size"].default_value = 1.0
    mix = nodes.new("ShaderNodeMixRGB")
    mix.inputs[1].default_value = (.58, .58, .58, 1)
    mix.inputs[2].default_value = (.025, .025, .025, 1)
    links.new(edge.outputs["Fac"], mix.inputs[0])
    links.new(mix.outputs[0], bsdf.inputs["Base Color"])
    bpy.context.view_layer.material_override = wire
    cam_data.ortho_scale = SCALE
    scene.render.resolution_x = scene.render.resolution_y = RESOLUTION

    deps = bpy.context.evaluated_depsgraph_get()
    topology = {}
    for group in ("body", "details"):
        evaluated = groups[group].evaluated_get(deps)
        mesh = evaluated.to_mesh()
        try:
            require(len(mesh.edges) <= MAX_TOPOLOGY_EDGES and len(mesh.polygons) <= MAX_TOPOLOGY_EDGES,
                    "Topology budget exceeded")
            report = edge_incidence((tuple(e.vertices) for e in mesh.edges),
                                    (tuple(p.vertices) for p in mesh.polygons))
            areas = [p.area for p in mesh.polygons]
            require(all(math.isfinite(a) and a >= 0 for a in areas), "Invalid polygon area")
            report.update(vertices=len(mesh.vertices), zeroLocalAreaFaces=sum(a == 0 for a in areas),
                          triangles=sum(len(p.vertices)-2 for p in mesh.polygons))
            topology[group] = report
        finally:
            evaluated.to_mesh_clear()
    rig = rigs[0]
    require(0 < len(rig.data.bones) <= MAX_RIG_BONES, "Invalid bone count")
    bones = []
    for bone in sorted(rig.data.bones, key=lambda b: b.name):
        head = tuple(rig.matrix_world @ bone.head_local)
        tail = tuple(rig.matrix_world @ bone.tail_local)
        require(all(math.isfinite(v) for p in (head, tail) for v in p), "Nonfinite bone endpoint")
        bones.append({"name": bone.name, "parent": bone.parent.name if bone.parent else None,
                      "headMetres": head, "tailMetres": tail,
                      "lengthMetres": math.dist(head, tail), "deform": bool(bone.use_deform)})

    for name, direction in VIEWS.items():
        cam.location = center + Vector(direction).normalized() * 4
        cam.rotation_euler = (center - cam.location).to_track_quat("-Z", "Y").to_euler()
        bpy.context.view_layer.update()
        matrix = [list(row) for row in cam.matrix_world]
        target = out / ("wireframe-" + name + ".png")
        scene.render.filepath = str(target)
        require(bpy.ops.render.render(write_still=True) == {"FINISHED"}, "Wireframe render failed")
        data = target.read_bytes()
        require(len(data) > 100 and data[:8] == b"\\x89PNG\\r\\n\\x1a\\n"
                and struct.unpack_from(">II", data, 16) == (RESOLUTION, RESOLUTION),
                "Missing or invalid wireframe render")
        results.append({"path": target.name, "sha256": digest(data), "bytes": len(data),
                        "case": "S02", "mode": "wireframe", "view": name,
                        "profile": TOPOLOGY_PROFILE, "resolution": RESOLUTION,
                        "cameraWorldMatrix": matrix})
        projected = []
        for bone in bones:
            points = [world_to_camera_view(scene, cam, Vector(bone[k]))
                      for k in ("headMetres", "tailMetres")]
            require(all(p.z > 0 for p in points), "Bone behind camera")
            projected.append({"name": bone["name"], "head": tuple(points[0])[:2],
                              "tail": tuple(points[1])[:2]})
        svg = rig_svg(projected).encode()
        target = out / ("skeleton-" + name + ".svg")
        target.write_bytes(svg)
        results.append({"path": target.name, "sha256": digest(svg), "bytes": len(svg),
                        "case": "S02", "mode": "skeleton-xray", "view": name,
                        "profile": TOPOLOGY_PROFILE, "resolution": RESOLUTION,
                        "cameraWorldMatrix": matrix, "projectedBones": len(projected),
                        "matchedClay": "clay-" + name + ".png"})
    require(len(results) == 48 and len({item["path"] for item in results}) == 48,
            "Incomplete or duplicate topology evidence")
    require(digest(path.read_bytes()) == identity["runtimeSHA256"], "Input changed during render")
    manifest = dict(identity, blender=bpy.app.version_string, renderer="Cycles CPU",
                    pose="imported bind/rest; no animation; no floor; not gameplay",
                    centerMetres=CENTER, orthoScaleMetres=SCALE, resolution=RESOLUTION,
                    samples=SAMPLES, seed=0, exposure=0, toneMapping="AgX",
                    lights=lights, worldColor=[.22,.22,.22], worldStrength=.7,
                    boundsBlenderMetres=bounds, eyeMeanYMetres=eye_y, images=results,
                    detailProfile=DETAIL_PROFILE, detailResolution=DETAIL_RESOLUTION,
                    topologyProfile=TOPOLOGY_PROFILE, indexedTopology=topology, importedBindBones=bones,
                    topologyLimitations="Imported indexed triangulation only; split seams not welded. Bone tails are Blender import display endpoints, not authoritative anatomical landmarks. No deformation, weighting quality or artistic acceptance established.",
                    detailLimitations="Bind-pose region framing verified using landmarks; no occlusion, toe count, pad visibility, weight-bearing or artistic judgement established.",
                    coverage={"S01":"CAPTURED_NOT_REVIEWED",
                              "S02":"CAPTURED_NOT_REVIEWED: imported topology and bind rig, not editable source or deformation",
                              "S03":"CAPTURED_NOT_REVIEWED",
                              "S04":"PARTIAL_NOT_REVIEWED: actual weight-bearing and visibility review outstanding"},
                    artisticVerdict="UNASSESSED")
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2, allow_nan=False) + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--head", required=True)
    parser.add_argument("--out", type=Path)
    parser.add_argument("--preflight", action="store_true")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else None)
    path, identity = preflight(args.head)
    print(json.dumps(identity, indent=2), flush=True)
    if args.preflight:
        return
    require(args.out is not None, "Render requires --out")
    out = args.out.resolve()
    require(not out.is_relative_to(ROOT), "Evidence must be outside repository")
    require(out == args.out.absolute(), "Output must not be redirected")
    out.mkdir(parents=True, exist_ok=False)
    render(path, identity, out)


if __name__ == "__main__":
    main()
