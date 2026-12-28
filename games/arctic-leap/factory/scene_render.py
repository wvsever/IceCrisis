"""Blender-only scene review. No submitted .blend is opened."""
import argparse
from array import array
import hashlib
import json
import math
import resource
from pathlib import Path
import sys
import time

import bpy
from mathutils import Vector, Matrix, Quaternion
from mathutils.bvhtree import BVHTree
from bpy_extras.object_utils import world_to_camera_view
sys.path.insert(0, str(Path(__file__).resolve().parent))  # trusted sibling worker modules
from scene_scale import require_scale
from scene_render_profile import profile
from scene_render_shards import owner, SHARD_COUNT
from scene_water import measure_water, validate_water, water_events
from scene_catch_motion import METHOD as CATCH_MOTION_METHOD, dense_plan, baseline_probe, validate_dense
from scene_visibility import (ASSETS as VISIBILITY_ASSETS, EPSILON_METRES, probe_indices, in_frustum,
                              first_blocker, validate_visibility)
from scene_blend import METHOD as BLEND_METHOD, TOLERANCE as BLEND_TOLERANCE, blend_plan, validate_blends
from scene_landmarks import BEAR, FISH, PAWS, relative, validate_mapping, validate_evidence
from scene_capture import scheduled as capture_scheduled, translation as capture_translation, validate_capture, TOLERANCE_METRES
from scene_contacts import (MAX_TRIANGLES, MAX_VERTICES, sample_indices, closest, support, validate_contacts)
from scene_sequence import plan, relation, transition, vertex_transition, MAX_TRANSITION_VERTICES
from scene_effects import CARDS, EFFECTS, CONTROL_SAMPLE, atlas, schedule as effect_schedule, uv_rect
from visual_render import (aim, world_bounds, activate_clip, mute_all,
                           collision_lines, lines, emission)

def require(ok, message):
    if not ok:
        raise RuntimeError(message)

def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def verified_path(root, entry):
    p = root / entry["path"]
    require(p.resolve().is_relative_to(root.resolve()) and p.is_file()
            and sha(p) == entry["sha256"], "Runtime evidence digest mismatch")
    return p

def import_model(root, row):
    prior = {o.as_pointer() for o in bpy.context.scene.objects}
    bpy.ops.import_scene.gltf(filepath=str(verified_path(root, row["runtime"][0])))
    objects = [o for o in bpy.context.scene.objects if o.as_pointer() not in prior]
    for o in list(objects):
        if o.type in {"CAMERA", "LIGHT"}:
            objects.remove(o)
            bpy.data.objects.remove(o, do_unlink=True)
    rigs = [o for o in objects if o.type == "ARMATURE"]
    # Blender's glTF importer may construct bone display meshes (e.g. an
    # icosphere) in the scene. These are editor helpers, not GLB primitives.
    # Exclude only objects explicitly referenced by imported pose bones.
    shape_pointers = {bone.custom_shape.as_pointer() for rig in rigs
                      for bone in rig.pose.bones if bone.custom_shape is not None}
    helper_objects = [o for o in objects if o.as_pointer() in shape_pointers]
    helpers = [{"name": o.name, "type": o.type,
                "vertices": len(o.data.vertices) if o.type == "MESH" else 0}
               for o in helper_objects]
    for obj in helper_objects:
        obj.hide_render = True
    objects = [o for o in objects if o.as_pointer() not in shape_pointers]
    meshes = [o for o in objects if o.type == "MESH"]
    imported_meshes = [{"name":o.name,"vertices":len(o.data.vertices)} for o in meshes]
    print("Scene model import " + json.dumps({"asset":row["id"],"runtimeSHA256":row["runtime"][0]["sha256"],
           "meshObjects":imported_meshes,"excludedBoneDisplayHelpers":helpers}),flush=True)
    require(meshes, "Model has no imported meshes")
    parent = bpy.data.objects.new("Review placement " + row["id"], None)
    bpy.context.scene.collection.objects.link(parent)
    for o in objects:
        if o.parent is None:
            world = o.matrix_world.copy()
            o.parent = parent
            o.matrix_world = world
    sources = []
    for obj in objects:
        for holder in (obj, getattr(obj.data, "shape_keys", None)):
            ad = getattr(holder, "animation_data", None)
            if ad and (ad.action or ad.nla_tracks):
                sources.append((holder, ad, ad.action, getattr(ad, "action_slot", None)))
    transforms = [(o, o.matrix_basis.copy()) for o in objects]
    bones = [(b, b.matrix_basis.copy()) for rig in rigs for b in rig.pose.bones]
    shape = [(k, k.value) for o in meshes if o.data.shape_keys for k in o.data.shape_keys.key_blocks]
    model = dict(row=row, parent=parent, meshes=meshes, rigs=rigs, sources=sources,
                 transforms=transforms, bones=bones, shape=shape, helpers=helpers, imported_meshes=imported_meshes)
    reset(model)
    # glTF structural bounds describe base geometry in world transforms.
    # Measure imported bind/rest geometry independently, not a sampled pose.
    previous = [(rig, rig.data.pose_position) for rig in rigs]
    try:
        for rig, _ in previous:
            rig.data.pose_position = "REST"
        bpy.context.view_layer.update()
        model["bounds"] = world_bounds(meshes)
    finally:
        for rig, value in previous:
            rig.data.pose_position = value
        bpy.context.view_layer.update()
    lo, hi = model["bounds"]
    require_scale(row["canonicalDimensionsMetres"], [hi[i]-lo[i] for i in range(3)])
    return model

def reset(model):
    mute_all(model["sources"])
    for o, transform in model["transforms"]:
        o.matrix_basis = transform
    for bone, transform in model["bones"]:
        bone.matrix_basis = transform
    for k, value in model["shape"]:
        k.value = value
    bpy.context.scene.frame_set(0)
    bpy.context.view_layer.update()

def size(model):
    lo, hi = model["bounds"]
    return Vector(hi) - Vector(lo)

def center_xy(model):
    lo, hi = model["bounds"]
    return ((lo[0]+hi[0])/2, (lo[1]+hi[1])/2)

def place(model, x, y, z, anchor="bottom"):
    lo, hi = model["bounds"]
    cx, cy = center_xy(model)
    base = {"bottom": lo[2], "top": hi[2], "center": (lo[2]+hi[2])/2}[anchor]
    model["parent"].location = (x-cx, y-cy, z-base)
    bpy.context.view_layer.update()

def sample_clip(model, clip, phase):
    reset(model)
    start, end = activate_clip(model["sources"], clip)
    frame = start + (end-start)*phase
    bpy.context.scene.frame_set(math.floor(frame), subframe=frame-math.floor(frame))
    bpy.context.view_layer.update()

def freeze(model, clip, phase):
    sample_clip(model,clip,phase)
    return freeze_current(model)

def freeze_current(model):
    deps = bpy.context.evaluated_depsgraph_get()
    copies = []
    for obj in model["meshes"]:
        evaluated = obj.evaluated_get(deps)
        mesh = bpy.data.meshes.new_from_object(evaluated, preserve_all_data_layers=True, depsgraph=deps)
        copy = bpy.data.objects.new("Sampled pose " + obj.name, mesh)
        bpy.context.scene.collection.objects.link(copy)
        copy.matrix_world = evaluated.matrix_world.copy()
        copy.hide_render = False
        obj.hide_render = True
        copies.append(copy)
    return copies

def matrix_residual(a,b):
    return max(abs(a[i][j]-b[i][j]) for i in range(4) for j in range(4))

def checked_trs(matrix):
    require(all(math.isfinite(x) for row in matrix for x in row),"Nonfinite blend matrix")
    loc,rot,scale=matrix.decompose()
    require(all(s>1e-8 for s in scale) and
            matrix_residual(matrix,Matrix.LocRotScale(loc,rot,scale))<=BLEND_TOLERANCE,
            "Unsupported sheared/reflected/degenerate blend transform")
    return loc,rot,scale

def mix_trs(a,b,w):
    la,qa,sa=checked_trs(a)
    lb,qb,sb=checked_trs(b)
    if qa.dot(qb)<0:
        qb.negate()
    angle=2*math.acos(min(1.,max(0.,qa.dot(qb))))
    return Matrix.LocRotScale(la.lerp(lb,w),qa.slerp(qb,w),sa.lerp(sb,w)),angle

def blend_state(model,clip,phase):
    sample_clip(model,clip,phase)
    return ([o.matrix_basis.copy() for o,_ in model["transforms"]+model["bones"]],
            [float(k.value) for k,_ in model["shape"]])

def freeze_blend(model,clips,sample):
    a,sa=blend_state(model,clips[0],sample["outgoingPhase"])
    b,sb=blend_state(model,clips[1],sample["incomingPhase"])
    reset(model)
    w=sample["weight"]
    mixed=[mix_trs(x,y,w) for x,y in zip(a,b)]
    expected_shapes=[(1-w)*x+w*y for x,y in zip(sa,sb)]
    holders=[o for o,_ in model["transforms"]+model["bones"]]
    require(len(holders)==len(a)==len(b) and len(sa)==len(sb)==len(model["shape"]),
            "Blend state correspondence changed")
    for holder,(matrix,_) in zip(holders,mixed):
        holder.matrix_basis=matrix
    for (key,_),value in zip(model["shape"],expected_shapes):
        key.value=value
    bpy.context.view_layer.update()
    # Read actual applied basis values before freezing the evaluated geometry.
    residual=max((matrix_residual(o.matrix_basis,m) for o,(m,_) in zip(holders,mixed)),default=0.)
    shape_residual=max((abs(k.value-v) for (k,_),v in zip(model["shape"],expected_shapes)),default=0.)
    require(residual<=BLEND_TOLERANCE and shape_residual<=BLEND_TOLERANCE,
            "Blend application changed requested local state")
    return freeze_current(model),{"transformCount":len(holders),"shapeCount":len(sa),
        "maxSourceRotationRadians":max((angle for _,angle in mixed),default=0.),
        "maxAppliedMatrixResidual":residual,"maxAppliedShapeResidual":shape_residual}

def blend_fixture():
    a=Matrix.Identity(4)
    b=Matrix.LocRotScale(Vector((2,0,0)),Quaternion((0,0,1),math.pi/2),Vector((1,1,1)))
    mid,angle=mix_trs(a,b,.5)
    require(abs(angle-math.pi/2)<1e-6 and
            (mid.translation-Vector((1,0,0))).length<1e-6 and
            (mid.to_quaternion() @ Vector((1,0,0))-Vector((math.sqrt(.5),math.sqrt(.5),0))).length<1e-6,
            "Blend fixture failed translation or rotation")
    for w,expected in ((0.,a),(1.,b)):
        require(matrix_residual(mix_trs(a,b,w)[0],expected)<1e-6,"Blend endpoint mismatch")
    shear=a.copy()
    shear[0][1]=.5
    try:
        checked_trs(shear)
    except RuntimeError:
        pass
    else:
        raise RuntimeError("Unsupported shear accepted")

def resolve_landmarks(model, mapping):
    if mapping is None:
        return {}
    specs=mapping[model["row"]["id"]]["points"]
    resolved={}
    for role,spec in specs.items():
        matches=[rig for rig in model["rigs"] if spec["bone"] in rig.pose.bones]
        require(len(matches)==1,"Missing or ambiguous mapped bone: "+role)
        resolved[role]=(matches[0],spec["bone"],Vector(spec["offsetMetres"]))
    return resolved

def posed_landmarks(resolved):
    deps=bpy.context.evaluated_depsgraph_get()
    result={}
    for role,(rig,name,offset) in resolved.items():
        evaluated=rig.evaluated_get(deps)
        result[role]=list(evaluated.matrix_world @ evaluated.pose.bones[name].matrix @ offset)
    return result

def landmark_evidence(mapping, synthetic, bear_points, fish_points, fish_tree, floe_surfaces, environment):
    if mapping is None:
        return {"status":"UNSUPPORTED_NO_MAPPING"}
    # Each point was sampled immediately after its own actor's clip activation.
    # Do not evaluate the bear after the fish changes Blender's global frame.
    row={"status":"SYNTHETIC_PROBES" if synthetic else "REVIEWER_MAPPED_UNVERIFIED",
         "positionsMetres":{BEAR:bear_points,FISH:fish_points},
         "pawFloeClearance":{role:{k:support([Vector(bear_points[role])],tree,
                            environment[k][1][2],environment[k][0][2])["minimum"]
                            for k,tree in floe_surfaces.items()} for role in PAWS},
         "mouthToFishSurface":closest([Vector(bear_points["mouth"])],fish_tree)["nearest"],
         "captureAnchorRelation":relative(bear_points["mouth"],fish_points["captureAnchor"])}
    validate_evidence(row,mapping,synthetic)
    return row

def transition_snapshot(copies):
    # The frozen meshes follow the same original imported mesh order for each
    # clip. Check evaluated topology before comparing vertex indices.
    points=array("d")
    topology=[]
    count=0
    for obj in copies:
        mesh=obj.data
        count+=len(mesh.vertices)
        require(count<=MAX_TRANSITION_VERTICES,"Transition vertex budget exceeded")
        # Blender glTF skin/morph evaluation preserves indices. Refuse changed
        # connectivity rather than comparing unrelated evaluated vertices.
        digest=hashlib.sha256()
        for polygon in mesh.polygons:
            digest.update(len(polygon.vertices).to_bytes(4,"little"))
            for index in polygon.vertices:
                digest.update(index.to_bytes(4,"little"))
        topology.append((len(mesh.vertices),digest.hexdigest()))
        for vertex in mesh.vertices:
            points.extend(obj.matrix_world @ vertex.co)
    require(count>0,"Empty transition geometry")
    return topology,points

def compare_snapshots(before,after):
    require(before[0]==after[0],"Changed evaluated transition topology")
    return vertex_transition(before[1],after[1])

def surface_geometry(objects, water=None, actor=None):
    """Build world-space triangle BVH; retain bounded deterministic vertex samples."""
    vertices=[]
    triangles=[]
    deps=bpy.context.evaluated_depsgraph_get()
    for obj in objects:
        evaluated=obj.evaluated_get(deps)
        mesh=evaluated.to_mesh()
        try:
            mesh.calc_loop_triangles()
            require(len(vertices)+len(mesh.vertices)<=MAX_VERTICES and
                    len(triangles)+len(mesh.loop_triangles)<=MAX_TRIANGLES,
                    "Surface diagnostic geometry budget exceeded")
            offset=len(vertices)
            vertices.extend(evaluated.matrix_world @ v.co for v in mesh.vertices)
            triangles.extend(tuple(offset+i for i in t.vertices) for t in mesh.loop_triangles)
        finally:
            evaluated.to_mesh_clear()
    require(vertices and triangles,"Missing surface geometry")
    require(all(math.isfinite(x) for v in vertices for x in v),"Nonfinite surface geometry")
    if water is not None:
        require(actor in (BEAR,FISH),"Missing water actor identity")
        water[actor]=measure_water(vertices,triangles)
    samples=[vertices[i] for i in sample_indices(len(vertices))]
    tree=BVHTree.FromPolygons(vertices,triangles,all_triangles=True)
    require(tree is not None,"Surface BVH construction failed")
    return tree,samples

def visibility_evidence(scene,camera,trees,subjects):
    started=time.monotonic()
    bpy.context.view_layer.update()
    origin=camera.matrix_world.translation.copy()
    near,far=camera.data.clip_start,camera.data.clip_end
    actors={}
    for actor,vertices in subjects.items():
        indices=probe_indices(len(vertices))
        m={"probeCount":len(indices),"outsideFrustum":0,"unobstructed":0,
           "blockedBy":{k:0 for k in VISIBILITY_ASSETS},"firstBlockedWitness":None}
        for i in indices:
            p=vertices[i]
            ndc=list(world_to_camera_view(scene,camera,p))
            if not in_frustum(ndc,near,far):
                m["outsideFrustum"]+=1
                continue
            ray=p-origin
            distance=ray.length
            require(distance>0,"Invalid visibility target distance")
            direction=ray.normalized()
            # The near clip is a plane, not a radial distance. Move the
            # ray origin to its intersection before searching for blockers.
            near_distance=distance*near/ndc[2]
            start=origin+direction*near_distance
            blocker=first_blocker(start,direction,max(0.,distance-near_distance-EPSILON_METRES),trees)
            if blocker is None:
                m["unobstructed"]+=1
                continue
            asset,local_depth=blocker
            depth=near_distance+local_depth
            m["blockedBy"][asset]+=1
            if m["firstBlockedWitness"] is None:
                m["firstBlockedWitness"]={"asset":asset,"targetMetres":list(p),"targetNDC":ndc,
                    "blockerMetres":list(origin+direction*depth),
                    "targetDistanceMetres":distance,"blockerDistanceMetres":depth}
        actors[actor]=m
    row={"method":"SAMPLED_OPAQUE_GEOMETRY_RAYS","cameraMetres":list(origin),
         "clipMetres":[near,far],"actors":actors,"elapsedSeconds":time.monotonic()-started}
    validate_visibility(row,{k:len(v) for k,v in subjects.items()})
    return row

def visibility_fixture():
    # A target is inside the camera footprint but a triangle lies in front.
    tri=[(-1,-1,1),(1,-1,1),(0,1,1)]
    tree=BVHTree.FromPolygons(tri,[(0,1,2)],all_triangles=True)
    hit=first_blocker(Vector((0,0,0)),Vector((0,0,1)),2.,{"iceberg":tree})
    require(hit is not None and hit[0]=="iceberg" and abs(hit[1]-1)<1e-6,
            "Visibility fixture missed blocker")
    require(first_blocker(Vector((0,0,0)),Vector((0,0,1)),.5,{"iceberg":tree}) is None,
            "Visibility fixture accepted geometry behind target")
    require(first_blocker(Vector((2,0,0)),Vector((0,0,1)),2.,{"iceberg":tree}) is None,
            "Visibility fixture accepted empty ray")
    require(first_blocker(Vector((0,0,1.1)),Vector((0,0,1)),2.,{"iceberg":tree}) is None,
            "Visibility fixture accepted geometry before clip plane")

def contact_fixture():
    # A triangle occupies only half its rectangular AABB. A point above the
    # empty half must miss, despite lying inside the AABB footprint.
    tree=BVHTree.FromPolygons([(0,0,0),(2,0,0),(0,2,0)],[(0,1,2)],all_triangles=True)
    hit=support([Vector((.25,.25,.5)),Vector((.25,.25,-.2)),Vector((1.8,1.8,.5))],tree,0.,0.)
    require(hit["hitCount"]==2,"Surface fixture footprint mismatch")
    require(abs(hit["minimum"]["verticalClearanceMetres"]+.2)<1e-6 and
            abs(hit["maximum"]["verticalClearanceMetres"]-.5)<1e-6,"Surface fixture clearance mismatch")
    miss=support([Vector((1.8,1.8,.5))],tree,0.,0.)
    require(miss["hitCount"]==0 and miss["minimum"] is None,"Surface fixture false hit")
    near=closest([Vector((.25,.25,.5))],tree)
    require(abs(near["nearest"]["distanceMetres"]-.5)<1e-6,"Surface fixture distance mismatch")
    touching=closest([Vector((.25,.25,0))],tree)
    require(touching["nearest"]["distanceMetres"]<1e-6,"Surface fixture missed contact")

def clear(copies):
    for o in copies:
        mesh = o.data
        bpy.data.objects.remove(o, do_unlink=True)
        bpy.data.meshes.remove(mesh)

def pbr(root, row):
    mat = bpy.data.materials.new("Review material " + row["id"])
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = nodes.get("Principled BSDF")
    for entry in row["runtime"]:
        role = entry["role"]
        image = bpy.data.images.load(str(verified_path(root, entry)), check_existing=False)
        image.colorspace_settings.name = "sRGB" if role == "base-color" else "Non-Color"
        node = nodes.new("ShaderNodeTexImage")
        node.image = image
        if role == "normal":
            normal = nodes.new("ShaderNodeNormalMap")
            links.new(node.outputs["Color"], normal.inputs["Color"])
            links.new(normal.outputs["Normal"], shader.inputs["Normal"])
        else:
            links.new(node.outputs["Color"], shader.inputs[{"base-color":"Base Color",
                      "roughness":"Roughness","metallic":"Metallic"}[role]])
    return mat

def plane(name, location, edge, material):
    bpy.ops.mesh.primitive_plane_add(size=edge, location=location)
    o = bpy.context.object
    o.name = name
    o.data.materials.append(material)
    return o

def effect_material(root,row):
    require(len(row["runtime"])==1 and row["runtime"][0]["role"]=="sheet","Invalid effect runtime")
    image=bpy.data.images.load(str(verified_path(root,row["runtime"][0])),check_existing=False)
    require(list(image.size)==row["atlasDimensions"],"Effect atlas dimensions changed")
    image.colorspace_settings.name="sRGB"
    image.alpha_mode="STRAIGHT"
    mat=bpy.data.materials.new("Review effect "+row["id"])
    mat.use_nodes=True
    nodes,links=mat.node_tree.nodes,mat.node_tree.links
    nodes.clear()
    tex=nodes.new("ShaderNodeTexImage")
    tex.image=image
    # Half-texel inset UVs keep linear filtering inside one atlas cell.
    tex.interpolation="Linear"
    tex.extension="CLIP"
    transparent=nodes.new("ShaderNodeBsdfTransparent")
    # Lit like the rest of the scene, so white effects do not glow.
    lit=nodes.new("ShaderNodeBsdfDiffuse")
    mix=nodes.new("ShaderNodeMixShader")
    output=nodes.new("ShaderNodeOutputMaterial")
    links.new(tex.outputs["Color"],lit.inputs["Color"])
    links.new(tex.outputs["Alpha"],mix.inputs[0])
    links.new(transparent.outputs[0],mix.inputs[1])
    links.new(lit.outputs[0],mix.inputs[2])
    links.new(mix.outputs[0],output.inputs["Surface"])
    return mat

def effect_cards(root,rows):
    materials={k:effect_material(root,r) for k,r in rows.items()}
    objects={}
    for k in EFFECTS:
        objects[k]=[]
        for i in range(CARDS[k]):
            obj=plane("Review effect "+k+" "+str(i),(0,0,0),1,materials[k])
            obj.hide_render=True
            objects[k].append(obj)
    return objects

def apply_effects(sample,rows,objects,camera):
    layouts={k:r["layout"] for k,r in rows.items()}
    for group in objects.values():
        for obj in group:
            obj.hide_render=True
    counts={k:0 for k in objects}
    evidence=[]
    for e in effect_schedule(sample,layouts):
        k=e["asset"]
        row=rows[k]
        obj=objects[k][counts[k]]
        counts[k]+=1
        rect=uv_rect(row["layout"],*row["atlasDimensions"],e["frame"])
        cw,ch=atlas(row["layout"],*row["atlasDimensions"])
        obj.location=e["positionMetres"]
        width=e["widthMetres"]
        obj.scale=(width,width*ch/cw,1)
        obj.rotation_mode="QUATERNION"
        obj.rotation_quaternion=(camera.rotation_euler.to_quaternion() if e["orientation"]=="camera-facing"
                                 else (1,0,0,0))
        u0,v0,u1,v1=rect
        # Derive UVs from actual plane corner coordinates, not loop ordering.
        for loop in obj.data.loops:
            co=obj.data.vertices[loop.vertex_index].co
            obj.data.uv_layers.active.data[loop.index].uv=(u0 if co.x<0 else u1,v0 if co.y<0 else v1)
        obj.hide_render=False
        evidence.append(dict(e,revision=row["revision"],runtimeSHA256=row["runtime"][0]["sha256"],uvRect=rect))
    bpy.context.view_layer.update()
    return evidence

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--render-shard", type=int, choices=range(SHARD_COUNT))
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    started = time.monotonic()
    config = json.loads(args.input.read_text())
    require(args.render_shard is None or (not config["synthetic"] and config["landmarkMapping"] is None),
            "Render sharding is limited to unmapped producer evidence")
    root = args.input.parent
    args.out.mkdir(exist_ok=False)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 24
    model_rows = [r for r in config["assets"] if r["kind"] == "model"]
    material_rows = [r for r in config["assets"] if r["kind"] == "material"]
    models = {r["id"]: import_model(root, r) for r in model_rows}
    materials = {r["id"]: pbr(root, r) for r in material_rows}
    require(sum(len(o.data.vertices) for m in models.values() for o in m["meshes"]) <= 1000000,
            "Integrated vertex budget exceeded")
    require(sum(len(r.pose.bones) for m in models.values() for r in m["rigs"]) <= 256,
            "Integrated bone budget exceeded")
    bear, fish, a, b, iceberg = (models[k] for k in
        ("polar-bear-cub","arctic-fish","ice-floe-a","ice-floe-b","iceberg"))
    mapping=config["landmarkMapping"]
    validate_mapping(mapping,config["assets"])
    bear_landmarks=resolve_landmarks(bear,mapping)
    fish_landmarks=resolve_landmarks(fish,mapping)
    freeboard = .25
    gap = .8
    distance = size(a).x/2 + size(b).x/2 + gap
    place(a, 0, 0, freeboard, "top")
    place(b, distance, 0, freeboard, "top")
    depth = max(size(a).y, size(b).y)
    place(iceberg, distance/2, depth/2 + size(iceberg).y/2 + 5, -.5)
    extent = max(distance + max(size(a).x,size(b).x), depth, 3)
    ocean_extent = max(extent*8, size(iceberg).length*3)
    plane("Water review surface", (distance/2, 0, 0), ocean_extent, materials["water"])
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    render_profile = profile(config["renderProfile"], config["synthetic"])
    scene.cycles.samples = render_profile["samples"]
    scene.cycles.use_denoising = True
    scene.cycles.seed = 0
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 4
    scene.render.resolution_x = render_profile["width"]
    scene.render.resolution_y = render_profile["height"]
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.view_settings.view_transform = "AgX"
    scene.world = bpy.data.worlds.new("Review Arctic sky")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (.32,.45,.60,1)
    bg.inputs[1].default_value = .6
    target = Vector((distance/2,0,freeboard+.5))
    sun_data = bpy.data.lights.new("Polar daylight", "SUN")
    sun_data.energy = 2.0
    sun_data.angle = math.radians(8)
    sun = bpy.data.objects.new("Polar daylight",sun_data)
    scene.collection.objects.link(sun)
    sun.location = target + Vector((3,-4,6))
    aim(sun,target)
    camera_data = bpy.data.cameras.new("Review camera")
    camera = bpy.data.objects.new("Review camera",camera_data)
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera_data.lens = 35
    camera_data.clip_start = .01
    camera_data.clip_end = max(ocean_extent*3,100)
    effect_rows={r["id"]:r for r in config["assets"] if r["kind"]=="effect"}
    require(set(effect_rows)==set(EFFECTS),"Missing scene effects")
    cards=effect_cards(root,effect_rows)
    frames = []
    def render(name, direction, focus=target, scale=extent):
        camera.location = focus + Vector(direction).normalized()*scale*1.6
        aim(camera, focus)
        p = args.out / (name+".png")
        scene.render.filepath = str(p)
        if args.render_shard is not None and owner(name) != args.render_shard:
            return {"file":p.name,"sha256":None,"renderSeconds":0}
        start_render = time.monotonic()
        bpy.ops.render.render(write_still=True)
        require(p.is_file() and p.stat().st_size>100, "Missing scene render")
        return {"file":p.name,"sha256":sha(p),"renderSeconds":time.monotonic()-start_render}
    # Review clock deliberately preserves both sides of each clip boundary.
    environment={m["row"]["id"]:world_bounds(m["meshes"]) for m in (a,b,iceberg)}
    if config["synthetic"]:
        contact_fixture()
        visibility_fixture()
    surface_started=time.monotonic()
    floe_surfaces={m["row"]["id"]:surface_geometry(m["meshes"])[0] for m in (a,b)}
    environment_surfaces=dict(floe_surfaces,iceberg=surface_geometry(iceberg["meshes"])[0])
    surface_setup_seconds=time.monotonic()-surface_started
    def framing(bb):
        projected=[world_to_camera_view(scene,camera,Vector((x,y,z)))
                   for x in (bb[0][0],bb[1][0]) for y in (bb[0][1],bb[1][1])
                   for z in (bb[0][2],bb[1][2])]
        return {"ndcBounds":[[min(p[i] for p in projected) for i in range(3)],
                             [max(p[i] for p in projected) for i in range(3)]],
                "aabbFullyInFrustum":all(0<=p.x<=1 and 0<=p.y<=1 and
                    camera_data.clip_start<=p.z<=camera_data.clip_end for p in projected)}
    def proxy_bounds(model):
        collider=model["row"].get("collision")
        require(collider is not None,"Required collision proxy missing")
        offset=model["parent"].location.copy()
        pts=[Vector(p)+offset for segment in collision_lines(collider) for p in segment]
        require(pts,"Empty collision proxy")
        return [[min(p[i] for p in pts) for i in range(3)],
                [max(p[i] for p in pts) for i in range(3)]]
    schedule=plan(distance,size(b).x,size(bear).x,freeboard)
    boundaries=[]
    previous_endpoint=None
    transition_seconds=0.
    for sample in schedule:
        place(bear,*sample["bearPlacement"])
        place(fish,*sample["fishPlacement"],anchor="center")
        bear_pose=freeze(bear,sample["bearClip"],sample["bearPhase"])
        bear_points=posed_landmarks(bear_landmarks)
        fish_pose=freeze(fish,sample["fishClip"],sample["fishPhase"])
        fish_points=posed_landmarks(fish_landmarks)
        try:
            bear_bounds,fish_bounds=world_bounds(bear_pose),world_bounds(fish_pose)
            focus=Vector((sample["bearPlacement"][0],0,freeboard+.5))
            camera.location=focus+Vector((.45,-1,.75)).normalized()*extent*1.6
            aim(camera,focus)
            effect_evidence=apply_effects(sample,effect_rows,cards,camera)
            row=dict(sample,**render(sample["name"],(.45,-1,.75),focus),effects=effect_evidence,
                     bearBounds=bear_bounds,fishBounds=fish_bounds,
                     bearBoundsClearanceAboveFloeTop=bear_bounds[0][2]-freeboard,
                     placementOnly=True)
            row["interactions"]={"bearFish":relation(bear_bounds,fish_bounds),
                "bearEnvironment":{k:relation(bear_bounds,v) for k,v in environment.items()},
                "fishEnvironment":{k:relation(fish_bounds,v) for k,v in environment.items()},
                "bearWaterVerticalExtentMetres":[bear_bounds[0][2],bear_bounds[1][2]],
                "fishWaterVerticalExtentMetres":[fish_bounds[0][2],fish_bounds[1][2]],
                "bearCollisionProxy":relation(bear_bounds,proxy_bounds(bear))}
            contact_started=time.monotonic()
            water={}
            bear_tree,bear_samples=surface_geometry(bear_pose,water,BEAR)
            fish_tree,fish_samples=surface_geometry(fish_pose,water,FISH)
            contact={"bearToFish":closest(bear_samples,fish_tree),
                     "fishToBear":closest(fish_samples,bear_tree),
                     "bearFloeSupport":{k:support(bear_samples,tree,environment[k][1][2],environment[k][0][2])
                                        for k,tree in floe_surfaces.items()},
                     "elapsedSeconds":time.monotonic()-contact_started}
            validate_contacts(contact)
            row["sampledSurfaceDiagnostics"]=contact
            row["landmarkDiagnostics"]=landmark_evidence(mapping,config["synthetic"],bear_points,fish_points,
                                                         fish_tree,floe_surfaces,environment)
            row["waterDiagnostics"]=water
            validate_water(water,row)
            row["visibilityDiagnostics"]=visibility_evidence(scene,camera,
                dict(environment_surfaces,**{BEAR:bear_tree,FISH:fish_tree}),
                {BEAR:bear_samples,FISH:fish_samples})
            del bear_tree,fish_tree,bear_samples,fish_samples
            row["framing"]={"bear":framing(bear_bounds),"fish":framing(fish_bounds),
                            "cameraLocationMetres":list(camera.location)}
            if frames and frames[-1]["reviewTimeSeconds"]==sample["reviewTimeSeconds"]:
                start_transition=time.monotonic()
                require(previous_endpoint is not None,"Missing prior transition endpoint")
                bear_delta=compare_snapshots(previous_endpoint[0],transition_snapshot(bear_pose))
                fish_delta=compare_snapshots(previous_endpoint[1],transition_snapshot(fish_pose))
                previous_endpoint=None
                transition_seconds+=time.monotonic()-start_transition
                prev=frames[-1]
                boundaries.append({"from":prev["name"],"to":sample["name"],
                    "reviewTimeSeconds":sample["reviewTimeSeconds"],
                    "bearMaxAABBEndpointDeltaMetres":transition(prev["bearBounds"],bear_bounds),
                    "fishMaxAABBEndpointDeltaMetres":transition(prev["fishBounds"],fish_bounds),
                    "bearVertexDisplacement":bear_delta,"fishVertexDisplacement":fish_delta})
            if sample["bearPhase"]==1. and sample["bearClip"]!="climb":
                start_transition=time.monotonic()
                previous_endpoint=(transition_snapshot(bear_pose),transition_snapshot(fish_pose))
                transition_seconds+=time.monotonic()-start_transition
            if sample["bearClip"]=="catch" and sample["bearPhase"]==.5:
                overlays=[]
                mat=emission("Collision review proxy",(1,.25,.04))
                for model in (a,b,bear):
                    collider=model["row"].get("collision")
                    if collider:
                        offset=model["parent"].location.copy()
                        segments=[[Vector(p)+offset for p in s] for s in collision_lines(collider)]
                        overlays.append(lines("Declared collision proxy",segments,mat,extent*.003))
                row["collisionOverlay"]=render("catch-collision",(.45,-1,.75),focus)
                for obj in overlays:
                    bpy.data.objects.remove(obj,do_unlink=True)
            if sample["name"]==CONTROL_SAMPLE:
                controls={}
                for k in EFFECTS:
                    for obj in cards[k]:
                        obj.hide_render=True
                    controls[k]=render(sample["name"]+"-without-"+k,(.45,-1,.75),focus)
                    apply_effects(sample,effect_rows,cards,camera)
                row["effectControls"]=controls
            if capture_scheduled(sample,mapping is not None):
                # Render a matched alternative, leaving the free-flight sequence,
                # original fish animation and canonical runtime bytes untouched.
                mouth=Vector(bear_points["mouth"])
                anchor=Vector(fish_points["captureAnchor"])
                delta=Vector(capture_translation(list(mouth),list(anchor)))
                originals=[(o,o.matrix_world.copy()) for o in fish_pose]
                try:
                    applied=[]
                    for obj,original in originals:
                        matrix=original.copy()
                        matrix.translation=original.translation+delta
                        obj.matrix_world=matrix
                    bpy.context.view_layer.update()
                    for obj,original in originals:
                        actual=obj.matrix_world
                        require(all(abs(actual[i][j]-original[i][j])<1e-6
                                    for i in range(3) for j in range(3)),
                                "Capture changed fish orientation or scale")
                        applied.append(actual.translation-original.translation)
                    require(applied and all((v-delta).length<=TOLERANCE_METRES for v in applied),
                            "Capture mesh translation mismatch")
                    attached=anchor+applied[0]
                    row["captureReview"]=dict(
                        render(sample["name"]+"-attached",(.45,-1,.75),focus),
                        status="PRESCRIBED_TRANSLATION_ONLY",
                        appliedTranslationMetres=list(applied[0]),
                        attachedAnchorMetres=list(attached),
                        attachedFishBounds=world_bounds(fish_pose),
                        freeAnchorDistanceMetres=math.dist(mouth,anchor),
                        attachmentResidualMetres=math.dist(mouth,attached))
                    validate_capture(row,True)
                finally:
                    for obj,original in originals:
                        obj.matrix_world=original
                    bpy.context.view_layer.update()
            frames.append(row)
        finally:
            clear(bear_pose+fish_pose)
    if config["synthetic"]:
        # Crouch uses a fixed placement; a nonzero offset from the animated tip
        # must move at mid-clip. Reject static or wrongly timed probe evidence.
        first,middle=(frames[i]["landmarkDiagnostics"]["positionsMetres"][BEAR]["mouth"] for i in (0,1))
        require(math.dist(first,middle)>1e-4,"Synthetic animated landmark did not move")
        captures=[f["captureReview"] for f in frames if "captureReview" in f]
        require(len(captures)==5 and any(c["freeAnchorDistanceMetres"]>.01 for c in captures),
                "Synthetic capture fixture did not exercise attachment translation")
    blends=[]
    if config["synthetic"]:
        blend_fixture()
    frame_by_name={f["name"]:f for f in frames}
    for sample in blend_plan(frames):
        blend_started=time.monotonic()
        place(bear,*sample["bearPlacement"])
        place(fish,*sample["fishPlacement"],anchor="center")
        bear_pose,bear_metrics=freeze_blend(bear,sample["bearClips"],sample)
        fish_pose=[]
        try:
            fish_pose,fish_metrics=freeze_blend(fish,sample["fishClips"],sample)
            bear_bounds,fish_bounds=world_bounds(bear_pose),world_bounds(fish_pose)
            focus=Vector((sample["bearPlacement"][0],0,freeboard+.5))
            camera.location=focus+Vector((.45,-1,.75)).normalized()*extent*1.6
            aim(camera,focus)
            # Fixed boundary environment/effect state, not a simulated trajectory.
            apply_effects(frame_by_name[sample["to"]],effect_rows,cards,camera)
            blend_seconds=time.monotonic()-blend_started
            image=render(sample["name"],(.45,-1,.75),focus)
            water={}
            bear_tree,bear_samples=surface_geometry(bear_pose,water,BEAR)
            fish_tree,fish_samples=surface_geometry(fish_pose,water,FISH)
            visibility=visibility_evidence(scene,camera,
                dict(environment_surfaces,**{BEAR:bear_tree,FISH:fish_tree}),
                {BEAR:bear_samples,FISH:fish_samples})
            del bear_tree,fish_tree,bear_samples,fish_samples
            blends.append(dict(sample,**image,method=BLEND_METHOD,bearBounds=bear_bounds,
                          fishBounds=fish_bounds,bearBlend=bear_metrics,fishBlend=fish_metrics,
                          blendSeconds=blend_seconds,visibilityDiagnostics=visibility,
                          cameraLocationMetres=list(camera.location),waterDiagnostics=water))
            validate_water(water,blends[-1])
        finally:
            clear(bear_pose+fish_pose)
    validate_blends(blends,frames)
    if config["synthetic"]:
        require(any(row["bearBlend"]["maxSourceRotationRadians"]>1e-4 for row in blends),
                "Synthetic blend did not exercise differing imported poses")
    # Reuse the three baseline catch witnesses, evaluate fourteen additional
    # actual authored clip poses without rendering or changing the baseline.
    catch_started=time.monotonic()
    dense=[]
    if mapping is not None:
        for sample in dense_plan(frames):
            if sample["baselineSample"]:
                probe=baseline_probe(frame_by_name[sample["baselineSample"]])
            else:
                place(bear,*sample["bearPlacement"])
                sample_clip(bear,sample["bearClip"],sample["bearPhase"])
                mouth=posed_landmarks(bear_landmarks)["mouth"]
                place(fish,*sample["fishPlacement"],anchor="center")
                sample_clip(fish,sample["fishClip"],sample["fishPhase"])
                anchor=posed_landmarks(fish_landmarks)["captureAnchor"]
                tree,_=surface_geometry(fish["meshes"])
                probe={"mouthMetres":mouth,"anchorMetres":anchor,
                       "mouthToFishSurface":closest([Vector(mouth)],tree)["nearest"],
                       "anchorRelation":relative(mouth,anchor)}
                del tree
            dense.append(dict(sample,**probe))
    catch_motion={"method":CATCH_MOTION_METHOD,
                  "status":"EVALUATED_POSE_SAMPLES" if mapping is not None else "UNSUPPORTED_NO_MAPPING",
                  "samples":dense,"elapsedSeconds":time.monotonic()-catch_started}
    validate_dense(catch_motion,frames,mapping is not None)
    # Separate material swatches; do not override the supplied model materials.
    for obj in list(scene.objects):
        if obj.type=="MESH":
            obj.hide_render=True
    plane("Snow review swatch",(-.6,0,0),1,materials["snow"])
    plane("Ice review swatch",(.6,0,0),1,materials["ice"])
    plane("Water review swatch",(0,-1.2,0),1,materials["water"])
    swatches = render("material-swatches",(0,-.8,1.5),Vector((0,-.4,0)),2.6)
    result = {"synthetic":config["synthetic"],"blender":bpy.app.version_string,
              "frames":frames,"materialSwatches":swatches,"renderProfile":render_profile,
              "sequenceBoundaryDiagnostics":boundaries,"transitionDiagnosticSeconds":transition_seconds,
              "blendReviews":blends,"waterPlaneMetres":0.,"waterTransitions":water_events(frames),
              "catchMotion":catch_motion,
              "environmentBounds":environment,"surfaceSetupSeconds":surface_setup_seconds,
              "floeSeparation":relation(environment["ice-floe-a"],environment["ice-floe-b"]),
              "sceneInputSHA256":sha(args.input),
              "peakProcessRSSBytes":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss*(1 if sys.platform=="darwin" else 1024),
              "restDimensionsMetres":{k:list(size(v)) for k,v in models.items()},
              "importedMeshObjects":{k:v["imported_meshes"] for k,v in models.items()},
              "excludedBoneDisplayHelpers":{k:v["helpers"] for k,v in models.items()},
              "scaleVerification":"canonical versus imported bind/rest dimensions passed",
              "placement":{"floeTopMetres":freeboard,"gapMetres":gap,"floeCenterDistanceMetres":distance,
                           "scaling":"none","physics":"not-simulated"},
              "elapsedSeconds":time.monotonic()-started,"artisticAcceptance":False,"runtimeAcceptance":False,
              "limitations":["AABB clearance is not contact or collision detection",
                "Baseline review clock is not blended or collision-resolved animation; separate crossfade views use fixed boundary placement",
                "Crossfade samples interpolate local TRS and shape values, not a complete time-continuous gameplay trajectory or validated contact constraint",
                "Corresponding endpoint vertex displacement measures geometric change, not perceptual quality or continuous motion",
                "AABB intersections, frustum bounds and water heights do not establish mesh contact, visibility or fluid simulation",
                "Visibility probes treat actor/floe/iceberg triangles as opaque, exclude water and effects, and are not pixel coverage or rendered optical visibility",
                "Water diagnostics clip sampled triangles against an infinite horizontal plane; no floe masking, displaced volume, waves, buoyancy or continuous entry time",
                "Sampled vertex-to-triangle distances are upper bounds on minimum surface distance; vertical clearance is not penetration depth or paw contact",
                "Explicit bone-local landmarks are unverified reviewer mappings or synthetic probes, not anatomical or attachment acceptance",
                "Dense catch poses sample authored clips and nearest surface witnesses at fixed review times; no continuous contact or gameplay capture",
                "Matched capture views force translation at prescribed samples, preserve fish orientation, and do not establish catch eligibility, release continuity or physics",
                "Atlas cards use prescribed placement, alpha and diffuse review shading; no particle or fluid simulation",
                "Effect control differences can include rendering noise; no audio or private engine performance measurement"]}
    if args.render_shard is not None:
        result["renderShard"] = args.render_shard
    (args.out/"render.json").write_text(json.dumps(result,indent=2,allow_nan=False))

if __name__=="__main__":
    main()
