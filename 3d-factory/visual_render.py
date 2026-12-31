"""Blender-only, read-only GLB visual evidence worker; never opens submitted .blend."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Vector
sys.path.insert(0,str(Path(__file__).resolve().parent))
from contact_metrics import measure_contacts
from joint_metrics import JointMotion, new_joint_budget
from dense_surface_motion import DenseSurfaceMotion, budget as dense_surface_budget_factory, verify_dense_fixtures
from animated_surface_metrics import (SurfaceMotion, evaluated_surface, budget as surface_budget_factory,
                                      verify_surface_fixtures)
from crossing_metrics import diagnose, new_budget, MAX_TRIANGLES_POSE
from evaluated_crossing_stress import verify_stress
from anatomical_regions import RegionExtraction
from containment_boundary import concave_fixture_geometry
import time
import resource

FPS = 24
from surface_strain import MAX_TRIANGLES as MAX_STRAIN_TRIANGLES
from deformation_metrics import (Deformation, new_deformation_budget,
                                 verify_deformation_fixtures, MAX_EDGES, MAX_VERTICES)


def arguments():
    parser = argparse.ArgumentParser()
    parser.add_argument("--glb", type=Path, required=True)
    parser.add_argument("--sha256", required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--descriptor", type=Path, required=True)
    parser.add_argument("--fixture", action="store_true")
    return parser.parse_args(sys.argv[sys.argv.index("--") + 1:])


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def aim(obj, point):
    obj.rotation_euler = (Vector(point) - obj.location).to_track_quat("-Z", "Y").to_euler()


def world_geometry(meshes, topology=None):
    # Evaluated object.bound_box can remain stale across armature deformation.
    # Measure actual evaluated vertices, including modifier output, in world space.
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    lo = np.full(3, np.inf)
    hi = np.full(3, -np.inf)
    count = 0
    points = []
    if topology is not None:
        topology.update(status="captured", objects=[], triangles={})
    total_edges = total_triangles = 0
    for obj in sorted(meshes, key=lambda x: x.name):
        evaluated = obj.evaluated_get(deps)
        mesh = evaluated.to_mesh()
        try:
            n = len(mesh.vertices)
            count += n
            require(count <= 1000000, "Evaluated vertex cap exceeded")
            if topology is not None and topology["status"] == "captured":
                total_edges += len(mesh.edges)
                if total_edges > MAX_EDGES or count > MAX_VERTICES:
                    topology.update(status="evaluated-topology-budget", objects=[], triangles=None)
                else:
                    indices = np.empty(len(mesh.edges)*2,dtype=np.int32)
                    mesh.edges.foreach_get("vertices",indices)
                    topology["objects"].append((obj.name,n,indices.reshape(-1,2)))
                    if topology["triangles"] is not None:
                        mesh.calc_loop_triangles()
                        total_triangles += len(mesh.loop_triangles)
                        if total_triangles > MAX_STRAIN_TRIANGLES:
                            topology["triangles"] = None
                        else:
                            tris = np.empty(len(mesh.loop_triangles)*3, dtype=np.int32)
                            mesh.loop_triangles.foreach_get("vertices", tris)
                            topology["triangles"][obj.name] = tris.reshape(-1,3)
            if not n:
                continue
            coordinates = np.empty(n * 3, dtype=np.float32)
            mesh.vertices.foreach_get("co", coordinates)
            transform = np.asarray(evaluated.matrix_world, dtype=np.float64)
            world = coordinates.reshape(n, 3) @ transform[:3, :3].T + transform[:3, 3]
            require(np.isfinite(world).all(), "Nonfinite evaluated vertex")
            lo = np.minimum(lo, world.min(axis=0))
            hi = np.maximum(hi, world.max(axis=0))
            points.append(world)
        finally:
            evaluated.to_mesh_clear()
    require(count > 0, "Imported GLB has no mesh vertices")
    return [lo.tolist(), hi.tolist()], np.concatenate(points, axis=0)


def evaluated_crossings(meshes, budget, extent, anatomy=None, *, broadphase_mode=None):
    started = time.perf_counter()
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    triangles = []
    regions = RegionExtraction(anatomy,budget)
    cap = min(MAX_TRIANGLES_POSE, budget["trianglesRemaining"])
    if budget["sweepStepsRemaining"] <= 0:
        return {"status": "unmeasured-sweep-budget", "elapsedSeconds": 0.0,
                "processPeakRssKiB": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss}
    count = 0
    for obj in sorted(meshes, key=lambda x: x.name):
        evaluated = obj.evaluated_get(deps)
        mesh = evaluated.to_mesh(preserve_all_data_layers=anatomy is not None,depsgraph=deps)
        try:
            # Polygon n-2 predicts loop triangulation count before allocation.
            count += sum(max(0, p.loop_total-2) for p in mesh.polygons)
            if count > cap or len(mesh.vertices) > 1000000:
                return {"status": "unmeasured-extraction-budget",
                        "triangleCountLowerBound": count,
                        "elapsedSeconds": time.perf_counter()-started,
                        "processPeakRssKiB": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss}
            mesh.calc_loop_triangles()
            require(len(triangles)+len(mesh.loop_triangles) <= cap,
                    "Unexpected evaluated triangulation count")
            regions.add(obj,evaluated,mesh)
            coordinates = np.empty(len(mesh.vertices)*3, dtype=np.float32)
            mesh.vertices.foreach_get("co", coordinates)
            transform = np.asarray(evaluated.matrix_world, dtype=np.float64)
            world = coordinates.reshape(-1,3) @ transform[:3,:3].T + transform[:3,3]
            require(np.isfinite(world).all(), "Nonfinite evaluated triangle vertices")
            for t in mesh.loop_triangles:
                ids = tuple(t.vertices)
                triangles.append((obj.name, t.index, ids,
                                  tuple(tuple(world[i]) for i in ids)))
        finally:
            evaluated.to_mesh_clear()
    result = diagnose(triangles, budget, extent,
                      regions.labels if anatomy is not None and not regions.reason else None,
                      anatomy['declaredOverlapPairs'] if anatomy is not None else (),
                      broadphase_mode=broadphase_mode)
    result['anatomicalRegionExtraction']=regions.report()
    result["elapsedSecondsIncludingExtraction"] = time.perf_counter()-started
    return result


def crossing_fixture(scene):
    # Actual evaluated Blender objects; removed before production rendering.
    fixtures = []
    try:
        for name, points in (
            ("QA transverse A", [(-1,-1,0),(1,-1,0),(0,1,0)]),
            ("QA transverse B", [(0,-.5,-1),(0,-.5,1),(0,.5,0)])):
            mesh = bpy.data.meshes.new(name)
            mesh.from_pydata(points, [], [(0,1,2)])
            mesh.update()
            obj = bpy.data.objects.new(name, mesh)
            scene.collection.objects.link(obj)
            fixtures.append(obj)
        budget = new_budget()
        crossing = evaluated_crossings(fixtures,budget,2)
        require(crossing["status"] == "measured-scope-only" and
                crossing["differentObjectPairs"] == 1 and
                abs(crossing["witnesses"][0]["intersectionLengthMetres"]-1) < 1e-6,
                "Evaluated crossing fixture missed known transverse intersection")
        fixtures[1].location.x = 3
        separated = evaluated_crossings(fixtures,budget,2)
        require(separated["status"] == "measured-scope-only" and
                separated["crossingPairs"] == 0,
                "Evaluated crossing fixture falsely detected separated geometry")
        # Reposition the second face into the first face's plane. Its
        # exact triangular area lies within the first face.
        fixtures[1].location.x = 0
        for vertex,co in zip(fixtures[1].data.vertices,[(-.25,-.5,0),(.25,-.5,0),(0,0,0)]):
            vertex.co=co
        fixtures[1].data.update()
        coplanar=evaluated_crossings(fixtures,budget,2)
        require(coplanar["coplanarDifferentObjectPairs"]==1 and
                abs(coplanar["maxCoplanarOverlapSquareMetres"]-.125)<1e-6,
                "Evaluated coplanar fixture missed known overlap area")
        # Closed oriented tetrahedron and three interior probe vertices.
        shell_mesh=bpy.data.meshes.new("QA closed shell")
        shell_mesh.from_pydata([(0,0,0),(4,0,0),(0,4,0),(0,0,4)],[],
                               [(0,2,1),(0,1,3),(1,2,3),(2,0,3)])
        shell_mesh.update()
        shell=bpy.data.objects.new("QA closed shell",shell_mesh)
        scene.collection.objects.link(shell)
        fixtures.append(shell)
        for vertex,co in zip(fixtures[1].data.vertices,[(.5,.5,.5),(.7,.5,.5),(.5,.7,.5)]):
            vertex.co=co
        fixtures[1].data.update()
        interior=evaluated_crossings([shell,fixtures[1]],budget,4)
        require(interior["solidOccupancy"]["insideProbes"]==3,
                "Evaluated solid occupancy fixture missed interior probes")
        vertices,faces,bridge=concave_fixture_geometry()
        concave_mesh=bpy.data.meshes.new("QA concave shell")
        concave_mesh.from_pydata(vertices,[],faces)
        concave_mesh.update()
        concave=bpy.data.objects.new("QA concave shell",concave_mesh)
        scene.collection.objects.link(concave)
        fixtures.append(concave)
        for vertex,co in zip(fixtures[1].data.vertices,bridge):
            vertex.co=co
        fixtures[1].data.update()
        concave_report=evaluated_crossings([concave,fixtures[1]],new_budget(),4)
        occupancy=concave_report["componentOccupancy"]
        require(occupancy["allVerticesInsidePairs"]==1 and
                occupancy["boundaryReview"]["possibleBoundaryContactPairs"]==1 and
                occupancy["boundaryReview"]["exteriorWitnessPairs"]==1,
                "Evaluated concave fixture missed an exterior edge with interior vertices")
        require(interior["componentOccupancy"]["boundaryReview"]["separatedSurfacePairs"]==1,
                "Evaluated interior fixture failed surface separation")
        return {"syntheticNotArtwork": True, "crossing": crossing, "separated": separated,
                "coplanar":coplanar,"interior":interior,"concaveBridge":concave_report}
    finally:
        for obj in fixtures:
            data = obj.data
            bpy.data.objects.remove(obj, do_unlink=True)
            bpy.data.meshes.remove(data)


def world_bounds(meshes):
    return world_geometry(meshes)[0]


def emission(name, color):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes = material.node_tree.nodes
    nodes.clear()
    output = nodes.new("ShaderNodeOutputMaterial")
    shader = nodes.new("ShaderNodeEmission")
    shader.inputs["Color"].default_value = (*color, 1)
    shader.inputs["Strength"].default_value = 1.5
    material.node_tree.links.new(shader.outputs[0], output.inputs["Surface"])
    return material


def lines(name, segments, material, thickness):
    data = bpy.data.curves.new(name, "CURVE")
    data.dimensions = "3D"
    data.bevel_depth = thickness
    data.bevel_resolution = 0
    for segment in segments:
        spline = data.splines.new("POLY")
        spline.points.add(len(segment) - 1)
        for point, coordinate in zip(spline.points, segment):
            point.co = (*coordinate, 1)
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    data.materials.append(material)
    return obj


def collision_lines(collision):
    # glTF coordinates -> Blender coordinates. The collider is metadata, not
    # a simulation or a claim that Rapier uses these dimensions.
    x, y, z = collision["center"]
    center = Vector((x, -z, y))
    sx, sy, sz = collision["size"]
    rx, ry, rz = sx / 2, sz / 2, sy / 2
    if collision["type"] == "box":
        vertices = [center + Vector((a * rx, b * ry, c * rz))
                    for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]
        return [[a, b] for i, a in enumerate(vertices)
                for b in vertices[i + 1:]
                if sum(abs(a[k] - b[k]) > 1e-8 for k in range(3)) == 1]
    # Elliptical envelope when the declared diameters differ; only a proxy.
    cap = min(rz, max(rx, ry))
    shaft = rz - cap
    segments = []
    for theta in [i * math.pi / 12 for i in range(24)]:
        curve = []
        for j in range(13):
            angle = -math.pi / 2 + j * math.pi / 12
            height = cap * math.sin(angle)
            if j == 6:
                curve.append(center + Vector((rx * math.cos(theta), ry * math.sin(theta), -shaft)))
                curve.append(center + Vector((rx * math.cos(theta), ry * math.sin(theta), shaft)))
            else:
                curve.append(center + Vector((rx * math.cos(angle) * math.cos(theta),
                                               ry * math.cos(angle) * math.sin(theta),
                                               height + math.copysign(shaft, height))))
        segments.append(curve)
    return segments


def animation_sources():
    result = []
    for obj in bpy.context.scene.objects:
        for holder in (obj, getattr(obj.data, "shape_keys", None)):
            ad = getattr(holder, "animation_data", None)
            if ad and (ad.action or ad.nla_tracks):
                result.append((holder, ad, ad.action, getattr(ad, "action_slot", None)))
    return result


def mute_all(sources):
    for _, ad, _, _ in sources:
        ad.action = None
        ad.use_nla = True
        for track in ad.nla_tracks:
            track.is_solo = False
            track.mute = True


def match_name(name, clip):
    return name == clip or name.startswith(clip + "_") or name.startswith(clip + ".")


def activate_clip(sources, clip):
    mute_all(sources)
    ranges = []
    for _, ad, original, slot in sources:
        tracks = [t for t in ad.nla_tracks if t.name == clip]
        if not tracks:
            tracks = [t for t in ad.nla_tracks if any(
                s.action and match_name(s.action.name, clip) for s in t.strips)]
        require(len(tracks) <= 1, "Ambiguous NLA mapping for " + clip)
        if tracks:
            tracks[0].mute = False
            ranges.extend((s.frame_start, s.frame_end) for s in tracks[0].strips)
        elif original and match_name(original.name, clip):
            ad.action = original
            if slot is not None:
                ad.action_slot = slot
            ranges.append(tuple(original.frame_range))
    require(ranges, "Imported animation unavailable: " + clip)
    start, end = min(v[0] for v in ranges), max(v[1] for v in ranges)
    require(math.isfinite(start) and math.isfinite(end) and end > start,
            "Invalid imported animation range: " + clip)
    return start, end


def evaluated_joint_rotation(bone):
    # Pose matrices are in armature space. Remove the evaluated parent transform
    # rather than reading authored Euler channels or inferring twist from endpoints.
    try:
        matrix = (bone.parent.matrix.inverted() @ bone.matrix if bone.parent else bone.matrix).to_3x3()
        columns = [matrix.col[i].copy() for i in range(3)]
        if any(not math.isfinite(c.length) or c.length <= 1e-10 for c in columns):
            return None
        axes = [c.normalized() for c in columns]
        if (any(abs(axes[i].dot(axes[j])) > 1e-5 for i in range(3) for j in range(i))
                or axes[0].cross(axes[1]).dot(axes[2]) < 1-1e-5):
            return None  # shear/reflection: no unique supported rotation
        return tuple(matrix.normalized().to_quaternion())
    except (ValueError, ZeroDivisionError):
        return None


def main():
    args = arguments()
    descriptor = json.loads(args.descriptor.read_text())
    require(hashlib.sha256(args.glb.read_bytes()).hexdigest() == args.sha256,
            "Runtime file checksum changed before render")
    args.out.mkdir(parents=True, exist_ok=False)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = FPS
    bpy.ops.import_scene.gltf(filepath=str(args.glb))
    for obj in list(scene.objects):
        if obj.type in {"CAMERA", "LIGHT"}:
            bpy.data.objects.remove(obj, do_unlink=True)
    rigs = [o for o in scene.objects if o.type == "ARMATURE"]
    # Blender may create display geometry for imported bones. It is not
    # authored GLB mesh geometry and must not enter deformation measurements.
    helper_ids = {b.custom_shape.as_pointer() for rig in rigs
                  for b in rig.pose.bones if b.custom_shape is not None}
    # A fixture must exercise the exclusion even if a future importer no
    # longer creates display objects by default.
    if args.fixture and rigs and not any(o.as_pointer() in helper_ids for o in scene.objects):
        bone = rigs[0].pose.bones[0]
        bpy.ops.mesh.primitive_ico_sphere_add(radius=3)
        helper = bpy.context.object
        helper.name = "Synthetic bone display helper (not model geometry)"
        bone.custom_shape = helper
        helper_ids.add(helper.as_pointer())
    helpers = [o for o in scene.objects if o.as_pointer() in helper_ids]
    excluded = [{"name":o.name,"type":o.type,"vertices":len(o.data.vertices) if o.type=="MESH" else 0}
                for o in helpers]
    for obj in helpers:
        obj.hide_render = True
    meshes = [o for o in scene.objects if o.type == "MESH" and o.as_pointer() not in helper_ids]
    require(meshes, "No authored model geometry")
    imported_meshes = [{"name":o.name,"vertices":len(o.data.vertices)} for o in meshes]
    print("Visual geometry import "+json.dumps({"meshObjects":imported_meshes,"excludedBoneDisplayHelpers":excluded}),flush=True)
    crossing_fixture_result = crossing_fixture(scene) if args.fixture else None
    if args.fixture:
        crossing_fixture_result['evaluatedStress']=verify_stress(scene,evaluated_crossings,require)
    crossing_budget = new_budget()
    sources = animation_sources()
    vertex_count = sum(len(mesh.data.vertices) for mesh in meshes)
    pose_samples = sum(math.ceil(d * FPS) + 2 for d in descriptor["clips"].values())
    require(vertex_count * pose_samples <= 150000000, "Evaluated vertex-sample budget exceeded")
    # Capture initial imported transforms; reset before each independent clip.
    transforms = {o.name: o.matrix_basis.copy() for o in scene.objects}
    pose_transforms = [(b, b.matrix_basis.copy()) for rig in rigs for b in rig.pose.bones]
    shape_values = [(k, k.value) for o in meshes if o.data.shape_keys
                    for k in o.data.shape_keys.key_blocks]
    require(sum(len(rig.pose.bones) for rig in rigs) <= 256, "Visual QA bone cap exceeded")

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

    reset()
    previous = [(rig,rig.data.pose_position) for rig in rigs]
    try:
        for rig,_ in previous:
            rig.data.pose_position="REST"
        bind_topology = {}
        bind_bounds, bind_vertices = world_geometry(meshes, bind_topology)
    finally:
        for rig,value in previous:
            rig.data.pose_position=value
        bpy.context.view_layer.update()
    reset()
    bounds = world_bounds(meshes)
    extent = descriptor["frameExtent"]
    require(isinstance(extent, (float, int)) and math.isfinite(extent) and extent > 0,
            "Invalid framing extent")
    anatomy = descriptor.get('anatomy')
    if anatomy is not None:
        require(all(sum(b.name==name for rig in rigs for b in rig.data.bones)==1
                    for name in anatomy['jointRegions']),
                'Authored anatomical joint missing or ambiguous after import')
    initial_crossings = evaluated_crossings(meshes, crossing_budget, extent, anatomy)
    center = Vector((0, 0, descriptor["dimensions"][1] / 2
                     if descriptor["origin"] == "ground-center" else 0))
    if args.fixture:
        center = Vector([(a + b) / 2 for a, b in zip(*bounds)])
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 4 if args.fixture else 8
    scene.cycles.use_denoising = True
    scene.cycles.seed = 0
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 4
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "AgX"
    scene.world = bpy.data.worlds.new("QA Arctic daylight")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (0.32, 0.45, 0.60, 1)
    bg.inputs[1].default_value = 0.6
    qa_lights = {}
    qa_light_objects = {}
    for name, direction, energy, size, color in [
        ("key", (3, -4, 6), 450, 3, (0.93, 0.97, 1.0)),
        ("fill", (-4, -1, 3), 220, 4, (0.70, 0.82, 1.0)),
        ("rim", (1, 4, 5), 500, 3, (1.0, 0.92, 0.80)),
    ]:
        light = bpy.data.lights.new(name, "AREA")
        qa_lights[name] = light
        light.energy = energy * extent * extent
        light.shape = "DISK"
        light.size = size * extent
        light.color = color
        obj = bpy.data.objects.new(name, light)
        qa_light_objects[name] = obj
        scene.collection.objects.link(obj)
        obj.location = center + Vector(direction) * extent / 2
        aim(obj, center)
    camera_data = bpy.data.cameras.new("QA camera")
    camera = bpy.data.objects.new("QA camera", camera_data)
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera_data.clip_start = max(0.0001, extent / 1000)
    camera_data.clip_end = extent * 30
    rendered = []

    def render(relative, direction, size, ortho=False):
        target = args.out / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        camera.location = center + Vector(direction).normalized() * extent * (3.0 if ortho else 3.2)
        aim(camera, center)
        camera_data.type = "ORTHO" if ortho else "PERSP"
        camera_data.ortho_scale = extent * 1.55
        camera_data.lens = 45
        scene.render.resolution_x, scene.render.resolution_y = size
        scene.render.filepath = str(target)
        bpy.ops.render.render(write_still=True)
        require(target.is_file() and target.stat().st_size > 100, "Missing rendered PNG")
        rendered.append(relative)

    # Export actual imported texture previews, not material thumbnails from filenames.
    imported_images = [i for i in bpy.data.images if i.source == "FILE" and i.size[0] and i.size[1]]
    require(len(imported_images) <= 32, "Visual QA texture count cap exceeded")
    texture_info = []
    for index, image in enumerate(imported_images):
        copy = image.copy()
        width, height = image.size
        scale = min(1, 512 / max(width, height))
        copy.scale(max(1, round(width * scale)), max(1, round(height * scale)))
        target = args.out / "textures" / ("%03d.png" % index)
        target.parent.mkdir(exist_ok=True)
        copy.filepath_raw = str(target)
        copy.file_format = "PNG"
        copy.save()
        require(target.is_file(), "Missing texture preview")
        texture_info.append({"name": image.name, "size": [width, height],
                             "colorSpace": image.colorspace_settings.name,
                             "path": str(target.relative_to(args.out))})
        bpy.data.images.remove(copy)

    still_size = (256, 256) if args.fixture else (1024, 1024)
    for name, direction, ortho in [
        ("front", (0, -1, 0), True), ("rear", (0, 1, 0), True),
        ("left", (-1, 0, 0), True), ("right", (1, 0, 0), True),
        ("perspective", (3, -4, 2), False), ("gameplay", (0, 4, 2.8), False),
    ]:
        render(name + ".png", direction, still_size, ortho)
    # Same evaluated rest/imported pose, framing, camera and environment.
    # Only the three area-light energies/colors change; restore original values.
    original_lights = {name:(light.energy,tuple(light.color)) for name,light in qa_lights.items()}
    lighting_size = 256 if args.fixture else 512
    lighting = {"protocol":"arctic-lighting-v1","views":{}}
    light_profiles = {
        "daylight":original_lights,
        "neutral-left":{"key":(0,(1,1,1)),"fill":(600*extent*extent,(1,1,1)),"rim":(0,(1,1,1))},
        "neutral-right":{"key":(600*extent*extent,(1,1,1)),"fill":(0,(1,1,1)),"rim":(0,(1,1,1))}
    }
    try:
        for name, profile in light_profiles.items():
            for light_name, (energy,color) in profile.items():
                qa_lights[light_name].energy = energy
                qa_lights[light_name].color = color
            relative = "lighting/"+name+".png"
            started = time.perf_counter()
            render(relative, (3,-4,2), (lighting_size,lighting_size))
            lighting["views"][name] = {"image":relative,"lights":[
                {"name":light_name,"energyWatts":light.energy,"color":list(light.color),
                 "sizeMetres":light.size,"shape":light.shape,
                 "matrixWorld":[list(row) for row in qa_light_objects[light_name].matrix_world]}
                for light_name,light in sorted(qa_lights.items())]}
            lighting.setdefault("renderElapsedSeconds",{})[name] = time.perf_counter()-started
        lighting["settings"] = {"width":lighting_size,"height":lighting_size,
            "cameraWorldMatrix":[list(row) for row in camera.matrix_world],
            "cameraType":camera_data.type,"lensMillimetres":camera_data.lens,
            "clipStart":camera_data.clip_start,"clipEnd":camera_data.clip_end,
            "sensorWidth":camera_data.sensor_width,"sensorHeight":camera_data.sensor_height,
            "sensorFit":camera_data.sensor_fit,"frameExtent":extent,
            "center":list(center),"worldColor":list(bg.inputs[0].default_value),
            "worldStrength":bg.inputs[1].default_value,"engine":scene.render.engine,
            "device":scene.cycles.device,"samples":scene.cycles.samples,"seed":scene.cycles.seed,
            "denoising":scene.cycles.use_denoising,"threads":scene.render.threads,
            "viewTransform":scene.view_settings.view_transform,"look":scene.view_settings.look,
            "exposure":scene.view_settings.exposure,"gamma":scene.view_settings.gamma,
            "displayDevice":scene.display_settings.display_device,
            "fileFormat":scene.render.image_settings.file_format,
            "colorMode":scene.render.image_settings.color_mode,"colorDepth":scene.render.image_settings.color_depth,
            "filmTransparent":scene.render.film_transparent,"pose":"initial-reset"}
    finally:
        for light_name,(energy,color) in original_lights.items():
            qa_lights[light_name].energy = energy
            qa_lights[light_name].color = color
    lighting["processPeakRssKiB"] = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    turn_count = 3 if args.fixture else 8
    for frame in range(turn_count):
        angle = 2 * math.pi * frame / turn_count
        render("turntable/%03d.png" % frame, (math.sin(angle), -math.cos(angle), .35), still_size)

    def wire_on():
        result = []
        for mesh in meshes:
            modifier = mesh.modifiers.new("QA topology only", "WIREFRAME")
            modifier.thickness = extent * (.012 if args.fixture else .004)
            modifier.use_even_offset = False
            modifier.use_replace = True
            result.append((mesh, modifier))
        return result

    wires = wire_on()
    # Use a contrasting emission override: the original material could make
    # a thin pale wire practically invisible against the Arctic background.
    wire_material = emission("QA high contrast wire", (1.0, .28, .04))
    bpy.context.view_layer.material_override = wire_material
    render("topology.png", (3, -4, 2), still_size)
    bpy.context.view_layer.material_override = None
    if descriptor.get("collision"):
        overlay = lines("QA declared collider", collision_lines(descriptor["collision"]),
                        emission("QA collider", (1.0, 0.25, 0.04)), extent * .008)
        render("collision.png", (3, -4, 2), still_size)
        bpy.data.objects.remove(overlay, do_unlink=True)
    for mesh, modifier in wires:
        mesh.modifiers.remove(modifier)
    if rigs:
        for mesh in meshes:
            mesh.hide_render = True
        segments = [[rig.matrix_world @ bone.head, rig.matrix_world @ bone.tail]
                    for rig in rigs for bone in rig.pose.bones]
        skeleton = lines("QA skeleton", segments, emission("QA bone", (1.0, .25, .04)), extent * .012)
        render("skeleton.png", (3, -4, 2), still_size)
        bpy.data.objects.remove(skeleton, do_unlink=True)
        for mesh in meshes:
            mesh.hide_render = False

    deformation_budget = new_deformation_budget()
    joint_budget = new_joint_budget()
    surface_budget = surface_budget_factory()
    dense_surface_budget = dense_surface_budget_factory()
    dense_surface_fixture = verify_dense_fixtures() if args.fixture else None
    surface_fixture = verify_surface_fixtures() if args.fixture else None
    joint_bones = [(rig, bone) for rig in rigs for bone in rig.pose.bones]
    deformation_fixture = verify_deformation_fixtures() if args.fixture else None
    clips = []
    for index, (clip, expected_duration) in enumerate(sorted(descriptor["clips"].items())):
        reset()
        start, end = activate_clip(sources, clip)
        duration = (end - start) / FPS
        require(abs(duration - expected_duration) <= max(.15, expected_duration * .05),
                "Imported duration disagrees with structural duration: " + clip)
        # Sample evaluated poses at native frame cadence independently of
        # sparse rendered review frames. Report measurements, not acceptance.
        sample_count = math.ceil(end - start) + 1
        require(2 <= sample_count <= 3000, "Motion sampling cap exceeded")
        markers=descriptor.get("contacts",{}).get(clip,[])
        marker_bones={}
        for marker in markers:
            matches=[(rig,bone) for rig in rigs for bone in rig.pose.bones if bone.name==marker["joint"]]
            require(len(matches)==1,"Authored contact joint missing or ambiguous after import")
            marker_bones[marker["joint"]]=matches[0]
        contact_samples=[]
        first = previous = None
        first_vertices = previous_vertices = None
        deformation = Deformation(bind_vertices, bind_topology, sample_count,
                                  duration, extent, deformation_budget)
        joint_motion = JointMotion([(rig.name,bone.name) for rig,bone in joint_bones],
                                   sample_count,duration,joint_budget)
        dense_surface = DenseSurfaceMotion(sample_count,duration)
        max_bounds_step = max_bone_step = max_vertex_step = max_vertex_excursion = 0.0
        for i in range(sample_count):
            f = start + (end - start) * i / (sample_count - 1)
            scene.frame_set(math.floor(f), subframe=f - math.floor(f))
            bpy.context.view_layer.update()
            sample_topology = {} if deformation.enabled else None
            bounds_sample, vertices = world_geometry(meshes, sample_topology)
            deformation.observe(vertices, sample_topology, (f-start)/FPS)
            if dense_surface.enabled:
                dense_snapshot=[]
                dense_report, captured = evaluated_surface(meshes,dense_surface_budget,dense_snapshot)
                dense_surface.observe(dense_snapshot if captured is not None else None,(f-start)/FPS,dense_report)
            if joint_motion.enabled:
                joint_motion.observe([evaluated_joint_rotation(bone) for _,bone in joint_bones], (f-start)/FPS)
            endpoints = [list(rig.matrix_world @ endpoint) for rig in rigs
                         for bone in rig.pose.bones for endpoint in (bone.head, bone.tail)]
            if markers:
                contact_samples.append(((f-start)/FPS,{name:list(rig.matrix_world @ bone.head)
                                      for name,(rig,bone) in marker_bones.items()}))
            current = (bounds_sample, endpoints)
            require(all(math.isfinite(x) for group in current for point in group for x in point),
                    "Non-finite animated pose")
            if first is None:
                first = current
                first_vertices = vertices
            require(vertices.shape == first_vertices.shape, "Animated vertex topology changed")
            max_vertex_excursion = max(max_vertex_excursion, float(np.linalg.norm(vertices-first_vertices, axis=1).max()))
            if previous_vertices is not None:
                max_vertex_step = max(max_vertex_step, float(np.linalg.norm(vertices-previous_vertices, axis=1).max()))
            previous_vertices = vertices
            if previous is not None:
                max_bounds_step = max(max_bounds_step, *(math.dist(a, b) for a, b in zip(previous[0], current[0])))
                max_bone_step = max([max_bone_step] + [math.dist(a, b) for a, b in zip(previous[1], current[1])])
            previous = current
        sample_metrics = {"sampleCount": sample_count, "sampleRateHz": (sample_count - 1) / duration,
                          "maxBoundsStepMetres": max_bounds_step, "maxBoneEndpointStepMetres": max_bone_step,
                          "maxVertexStepMetres": max_vertex_step, "maxVertexExcursionMetres": max_vertex_excursion,
                          "loopVertexDeltaMetres": float(np.linalg.norm(previous_vertices-first_vertices, axis=1).max()),
                          "loopBoundsDeltaMetres": max(math.dist(a, b) for a, b in zip(first[0], previous[0])),
                          "loopBoneEndpointDeltaMetres": max([0.0] + [math.dist(a, b) for a, b in zip(first[1], previous[1])]),
                          **measure_contacts(markers,contact_samples),
                          "clippingStatus": "transverse-coplanar-and-sampled-occupancy-at-preview-poses-only",
                          "interpretation": "Motion indicators only; no automatic discontinuity or artistic acceptance."}
        sample_metrics["evaluatedDeformation"] = deformation.finish()
        sample_metrics["evaluatedJointMotion"] = joint_motion.finish()
        sample_metrics["denseEvaluatedSurfaceMotion"] = dense_surface.finish()
        if args.fixture:
            measured = sample_metrics["evaluatedDeformation"]
            require(measured["edgeStatus"] == "measured" and
                    measured["maxRestEdgeStretchRatio"] > 1.01 and
                    measured["maxVertexAccelerationMetresPerSecondSquared"] > 0,
                    "Actual imported skin fixture did not exercise strain/kinematics")
            surface_strain = measured["surfaceStrain"]
            require(surface_strain["status"] == "measured-scope-only" and
                    any(row.get("maxTriangleAreaRatio", 0) > 1.01 or
                        row.get("minTriangleAreaRatio", 1) < .99 for row in surface_strain["objects"]),
                    "Actual imported skin fixture did not exercise surface area strain")
        count = 13 if args.fixture else 8
        frames = []
        surface_motion = SurfaceMotion(count)
        for i in range(count):
            frame = start + (end - start) * i / (count - 1)
            scene.frame_set(math.floor(frame), subframe=frame - math.floor(frame))
            bpy.context.view_layer.update()
            relative = "animations/%03d/%03d.png" % (index, i)
            render(relative, (3, -4, 1.6), (256, 256) if args.fixture else (640, 480))
            surface, surface_snapshot = evaluated_surface(meshes, surface_budget)
            surface_motion.observe(surface_snapshot, (frame-start)/FPS)
            frames.append({"timeSeconds": (frame - start) / FPS, "image": relative,
                           "evaluatedSurface": surface,
                           "bounds": world_bounds(meshes),
                           "geometricCrossings": evaluated_crossings(meshes, crossing_budget, extent, anatomy),
                           "bones": [{"rig": rig.name, "bone": b.name,
                                      "head": list(rig.matrix_world @ b.head),
                                      "tail": list(rig.matrix_world @ b.tail)}
                                     for rig in rigs for b in rig.pose.bones]})
        sample_metrics["evaluatedSurfaceMotion"] = surface_motion.finish()
        clips.append({"name": clip, "duration": duration, "frames": frames, "sampleMetrics": sample_metrics})
    result = {"runtimeSHA256": args.sha256, "blenderVersion": bpy.app.version_string,
              "fixture": args.fixture, "boundsBlenderCoordinates": bounds,
              "bindBoundsBlenderCoordinates": bind_bounds,
              "importedMeshObjects": imported_meshes, "excludedBoneDisplayHelpers": excluded,
              "frameExtent": extent, "images": rendered, "textures": texture_info,
              "initialGeometricCrossings": initial_crossings,
              "authoredAnatomy": anatomy,
              "crossingBudgetRemaining": crossing_budget,
              "crossingFixture": crossing_fixture_result,
              "deformationFixture": deformation_fixture,
              "deformationBudgetRemaining": deformation_budget,
              "jointBudgetRemaining": joint_budget,
              "surfaceBudgetRemaining": surface_budget,
              "surfaceFixture": surface_fixture,
              "denseSurfaceFixture": dense_surface_fixture,
              "denseSurfaceBudgetRemaining": dense_surface_budget,
              "lighting": lighting,
              "rigs": len(rigs), "clips": clips, "artisticAcceptance": False,
              "runtimeAcceptance": False}
    (args.out / "render.json").write_text(json.dumps(result, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
