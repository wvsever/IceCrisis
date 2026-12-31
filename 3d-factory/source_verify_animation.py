"""Bounded independent glTF TRS sampling and world-space linear blend skinning."""
import bisect
import hashlib
import json
import math
import struct
import time

from source_verify_glb import (parse, lookup, product, matrix_rows, attribute_reader,
                               values_at, require, IDENTITY, MAX_NODES)

MAX_CHANNELS = 4096
MAX_KEYS = 500000
MAX_SAMPLES = 300
MAX_SAMPLES_PER_CLIP = 25
MAX_EXTRA_VERTEX_SAMPLES = 12000000
MAX_VERTICES = 32
TIME_TOLERANCE = 1e-5
POSITION_TOLERANCE = 2e-4
ROOT_ANGLE_TOLERANCE = 1e-3
ROOT_BASIS_TOLERANCE = 1e-4
BONE_LINEAR_TOLERANCE = 2e-4
MAX_BONES = 256
BONE_WITNESS_LIMIT = 8 + MAX_SAMPLES*MAX_BONES*48


def validate_bone_witness(result):
    witness = result["sourceAnimationWitness"]
    data = result["sourceBoneWitnessBytes"]
    require(data[:8]==b"ARCBONE1" and len(data)<=BONE_WITNESS_LIMIT,
            "Invalid bone transform witness header or size")
    offset = 8
    if witness["status"]=="sampled":
        rig = result["skinBindingByMesh"][witness["mesh"]]["binding"]["rig"]
        names = [row["bone"] for row in result["skeletalContractByRig"][rig]["hierarchy"]]
        require(witness["boneNames"]==names and 0<len(names)<=MAX_BONES,
                "Invalid bone transform witness identity")
        for _,clip in sorted(witness["clips"].items()):
            for row in clip.get("samples",[]):
                require(type(row["boneOffset"]) is int and row["boneOffset"]==offset,
                        "Noncontiguous bone transform witness")
                offset += len(names)*48
                require(offset<=len(data), "Truncated bone transform witness")
    require(offset==len(data), "Unexpected trailing bone transform witness")


def bone_stats(stats,source,runtime):
    require(len(source)==12 and len(runtime)==16 and
            all(math.isfinite(v) for v in tuple(source)+tuple(runtime)),
            "Nonfinite bone transformation")
    translation = norm(vector_delta([source[i] for i in (3,7,11)],
                                    [runtime[i] for i in (3,7,11)]))
    linear = max(abs(source[i]-runtime[i]) for i in (0,1,2,4,5,6,8,9,10))
    stats[0] = max(stats[0],translation)
    stats[1] = max(stats[1],linear)
    stats[2] += 1


def bone_report(errors):
    bones = {name:{"status":"matched" if row[0]<=POSITION_TOLERANCE and row[1]<=BONE_LINEAR_TOLERANCE else "mismatch",
                   "samples":row[2],"maxTranslationResidualMetres":row[0],"maxLinearMatrixResidual":row[1]}
             for name,row in sorted(errors.items())}
    return {"status":"matched" if all(b["status"]=="matched" for b in bones.values()) else "mismatch",
            "boneCount":len(bones),"comparisons":sum(row[2] for row in errors.values()),
            "translationToleranceMetres":POSITION_TOLERANCE,"linearMatrixTolerance":BONE_LINEAR_TOLERANCE,
            "bones":bones}


def quaternion(value):
    require(len(value) == 4 and all(math.isfinite(x) for x in value),
            "Invalid animation quaternion")
    length = math.sqrt(sum(x*x for x in value))
    require(abs(length-1) <= 1e-3, "Nonunit animation quaternion")
    return tuple(x/length for x in value)


def slerp(a,b,t):
    a,b = quaternion(a),quaternion(b)
    dot = sum(x*y for x,y in zip(a,b))
    if dot < 0:
        b,dot = tuple(-x for x in b),-dot
    dot = min(1.,dot)
    if dot > .9995:
        q = tuple(x+(y-x)*t for x,y in zip(a,b))
        length = math.sqrt(sum(x*x for x in q))
        return tuple(x/length for x in q)
    angle = math.acos(dot)
    denominator = math.sin(angle)
    return tuple((math.sin((1-t)*angle)*x+math.sin(t*angle)*y)/denominator for x,y in zip(a,b))


def local_matrix(node, updates):
    if "matrix" in node:
        require(not updates and len(node["matrix"]) == 16, "Animated matrix node unsupported")
        values = node["matrix"]
        return tuple(values[c*4+r] for r in range(4) for c in range(4))
    x,y,z,w = quaternion(updates.get("rotation",node.get("rotation",[0,0,0,1])))
    sx,sy,sz = updates.get("scale",node.get("scale",[1,1,1]))
    tx,ty,tz = updates.get("translation",node.get("translation",[0,0,0]))
    return ((1-2*y*y-2*z*z)*sx, (2*x*y-2*z*w)*sy, (2*x*z+2*y*w)*sz, tx,
            (2*x*y+2*z*w)*sx, (1-2*x*x-2*z*z)*sy, (2*y*z-2*x*w)*sz, ty,
            (2*x*z-2*y*w)*sx, (2*y*z+2*x*w)*sy, (1-2*x*x-2*y*y)*sz, tz,
            0.,0.,0.,1.)


def ancestors(document, joints):
    nodes = document["nodes"]
    require(len(nodes) <= MAX_NODES, "Animation node budget exceeded")
    parents = {}
    for i,node in enumerate(nodes):
        for child in node.get("children",[]):
            lookup(nodes,child)
            require(child not in parents, "Multiple animation node parents")
            parents[child] = i
    relevant = set()
    for joint in joints:
        seen = set()
        current = joint
        while current is not None:
            require(current not in seen and len(seen) < 128, "Invalid animation hierarchy")
            seen.add(current)
            current = parents.get(current)
        relevant.update(seen)
    return parents,relevant


def channels(document,binary,clip,relevant):
    tracks = {}
    total = 0
    require(0 < len(clip["channels"]) <= MAX_CHANNELS, "Animation channel budget exceeded")
    for channel in clip["channels"]:
        target = channel["target"]
        node,path = target["node"],target["path"]
        lookup(document["nodes"],node)
        if node not in relevant:
            continue
        require(path in ("translation","rotation","scale"), "Unsupported skeletal animation target")
        key = (node,path)
        require(key not in tracks, "Duplicate skeletal animation target")
        sampler = lookup(clip["samplers"],channel["sampler"])
        interpolation = sampler.get("interpolation","LINEAR")
        require(interpolation in ("LINEAR","STEP"), "Unsupported skeletal animation interpolation")
        width = 4 if path == "rotation" else 3
        ir = attribute_reader(document,binary,sampler["input"],"SCALAR",1,{5126:("f",4)})
        vr = attribute_reader(document,binary,sampler["output"],"VEC"+str(width),width,{5126:("f",4)})
        total += ir[0]
        require(ir[0] == vr[0] and total <= MAX_KEYS, "Animation key budget/count mismatch")
        times = tuple(values_at(binary,ir,i)[0] for i in range(ir[0]))
        values = tuple(values_at(binary,vr,i) for i in range(vr[0]))
        require(all(math.isfinite(t) and t>=0 for t in times) and
                all(a<b for a,b in zip(times,times[1:])) and
                all(math.isfinite(v) for row in values for v in row), "Invalid animation key data")
        if path == "rotation":
            values = tuple(quaternion(row) for row in values)
        tracks[key] = (times,values,interpolation)
    require(tracks, "No exported skeletal animation channels")
    return tracks,total


def sample(track,path,t):
    times,values,interpolation = track
    # Snap to native float32 key times within a small time tolerance, so
    # floating point representation cannot select the preceding STEP key.
    i = bisect.bisect_left(times,t)
    if i < len(times) and abs(times[i]-t)<=TIME_TOLERANCE:
        return values[i]
    if i and abs(times[i-1]-t)<=TIME_TOLERANCE:
        return values[i-1]
    if i == 0:
        return values[0]
    if i == len(times):
        return values[-1]
    if interpolation == "STEP":
        return values[i-1]
    alpha = (t-times[i-1])/(times[i]-times[i-1])
    if path == "rotation":
        return slerp(values[i-1],values[i],alpha)
    return tuple(a+(b-a)*alpha for a,b in zip(values[i-1],values[i]))


def joint_worlds(document,parents,relevant,tracks,t):
    updates = {}
    for (node,path),track in tracks.items():
        updates.setdefault(node,{})[path] = sample(track,path,t)
    cache = {}
    def world(index):
        if index not in cache:
            matrix = local_matrix(document["nodes"][index],updates.get(index,{}))
            parent = parents.get(index)
            cache[index] = product(world(parent),matrix) if parent is not None else matrix
            require(all(math.isfinite(v) for v in cache[index]), "Nonfinite animated world transform")
        return cache[index]
    for node in relevant:
        world(node)
    return cache


def rotation_basis(matrix):
    # Proper orthogonal normalized columns only. Nonuniform positive scale
    # is allowed; reflections, degeneracy and shear are not interpreted as rotation.
    columns = [tuple(matrix[r*4+c] for r in range(3)) for c in range(3)]
    lengths = [math.sqrt(sum(v*v for v in column)) for column in columns]
    if any(not math.isfinite(v) or v<=1e-10 for v in lengths):
        return None
    cols = [tuple(v/n for v in column) for column,n in zip(columns,lengths)]
    dot = lambda x,y: sum(a*b for a,b in zip(x,y))
    if any(abs(dot(cols[i],cols[j]))>ROOT_BASIS_TOLERANCE for i in range(3) for j in range(i)):
        return None
    x,y,z = cols
    cross = (x[1]*y[2]-x[2]*y[1],x[2]*y[0]-x[0]*y[2],x[0]*y[1]-x[1]*y[0])
    if abs(dot(cross,z)-1)>ROOT_BASIS_TOLERANCE:
        return None
    return cols


def angle(a,b):
    trace = sum(x*y for ca,cb in zip(a,b) for x,y in zip(ca,cb))
    return math.acos(max(-1.,min(1.,(trace-1)/2)))


def vector_delta(a,b):
    return [x-y for x,y in zip(a,b)]


def norm(v):
    return math.sqrt(sum(x*x for x in v))


def root_trajectory(source,runtime):
    require(len(source)==len(runtime)>=3, "Incomplete root trajectory")
    require(all(len(m)==16 and all(math.isfinite(v) for v in m) for m in source+runtime),
            "Invalid root trajectory matrix")
    points = [[m[i] for i in (3,7,11)] for m in source]
    actual = [[m[i] for i in (3,7,11)] for m in runtime]
    errors = [norm(vector_delta(a,b)) for a,b in zip(points,actual)]
    source_net = vector_delta(points[-1],points[0])
    runtime_net = vector_delta(actual[-1],actual[0])
    source_length = sum(norm(vector_delta(a,b)) for a,b in zip(points,points[1:]))
    runtime_length = sum(norm(vector_delta(a,b)) for a,b in zip(actual,actual[1:]))
    net_error = norm(vector_delta(source_net,runtime_net))
    source_basis = [rotation_basis(m) for m in source]
    runtime_basis = [rotation_basis(m) for m in runtime]
    report = {"samples":len(points), "maxTranslationResidualMetres":max(errors),
              "rmsTranslationResidualMetres":math.sqrt(sum(e*e for e in errors)/len(errors)),
              "sourceNetDisplacementMetres":source_net,"runtimeNetDisplacementMetres":runtime_net,
              "netDisplacementResidualMetres":net_error,
              "sourceSampledPathLengthMetres":source_length,"runtimeSampledPathLengthMetres":runtime_length,
              "sampledPathLengthResidualMetres":abs(source_length-runtime_length),
              "translationToleranceMetres":POSITION_TOLERANCE}
    translation_match = max(max(errors),net_error)<=POSITION_TOLERANCE
    report["translationStatus"] = "matched" if translation_match else "mismatch"
    if any(v is None for v in source_basis+runtime_basis):
        report.update(status="unsupported" if translation_match else "mismatch",
                      rotationStatus="unsupported",reason="Nonproper or sheared root basis")
        return report
    angular = [angle(a,b) for a,b in zip(source_basis,runtime_basis)]
    source_turn = sum(angle(a,b) for a,b in zip(source_basis,source_basis[1:]))
    runtime_turn = sum(angle(a,b) for a,b in zip(runtime_basis,runtime_basis[1:]))
    rotation_match = max(angular)<=ROOT_ANGLE_TOLERANCE
    report.update(status="matched" if translation_match and rotation_match else "mismatch",
                  rotationStatus="matched" if rotation_match else "mismatch",
                  maxRotationResidualRadians=max(angular),
                  sourceEndpointRotationRadians=angle(source_basis[0],source_basis[-1]),
                  runtimeEndpointRotationRadians=angle(runtime_basis[0],runtime_basis[-1]),
                  sourceSampledAngularTravelRadians=source_turn,
                  runtimeSampledAngularTravelRadians=runtime_turn,
                  rotationToleranceRadians=ROOT_ANGLE_TOLERANCE)
    return report


def verify_animation(data,result,vertices):
    started = time.monotonic()
    witness = result["sourceAnimationWitness"]
    if witness["status"] != "sampled":
        return {"status":"unsupported","reason":witness["reason"]}
    document,binary,_ = parse(data)
    node = next(n for n in document["nodes"] if n.get("name")==witness["mesh"] and "skin" in n)
    skin = lookup(document["skins"],node["skin"])
    rows = list(matrix_rows(document,binary,skin))
    joints = {document["nodes"][index]["name"]:(index,inverse) for index,inverse,_ in rows}
    parents,relevant = ancestors(document,skin["joints"])
    root = witness.get("rootBone")
    hierarchy = result["skeletalContractByRig"][skin["name"]]["hierarchy"]
    bone_names = witness["boneNames"]
    require(bone_names==[row["bone"] for row in hierarchy] and set(bone_names)==set(joints)
            and 0<len(bone_names)<=MAX_BONES, "Incomplete exported animated bone coverage")
    bone_bytes = result["sourceBoneWitnessBytes"]
    roots = [row["bone"] for row in hierarchy if row["parent"] is None]
    require(root == (roots[0] if len(roots)==1 else None), "Invalid root motion witness binding")
    root_index = joints[root][0] if root is not None else None
    mesh_indices = witness["meshIndices"]
    require(1<=len(mesh_indices)<=8 and witness["mesh"]==min(mesh_indices)
            and set(mesh_indices)==set(result["skinBindingByMesh"]), "Incomplete animated mesh coverage")
    indices = []
    for name,local in sorted(mesh_indices.items()):
        binding = result["skinBindingByMesh"][name]["binding"]
        mesh_nodes = [n for n in document["nodes"] if n.get("name")==name and "skin" in n and "mesh" in n]
        require(len(mesh_nodes)==1 and mesh_nodes[0]["skin"]==node["skin"]
                and binding["rig"]==skin["name"], "Animated meshes do not share the verified skin")
        require(local and all(type(i) is int and 0<=i<binding["vertexCount"] for i in local)
                and local==sorted(set(local)), "Invalid mesh-qualified animation indices")
        indices.extend((name,i) for i in local)
    require(0 < len(indices) <= MAX_VERTICES and set(vertices)==set(indices) and
            all(vertices[i] is not None for i in indices), "Incomplete animated vertex correspondence")
    animations = {clip["name"]:clip for clip in document.get("animations",[])}
    reports = {}
    total_samples,total_keys,total_extra = 0,0,0
    for name,clip in sorted(witness["clips"].items()):
        if "unsupported" in clip:
            reports[name] = {"status":"unsupported","reason":clip["unsupported"]}
            continue
        source_frames = [row["frame"] for row in clip["samples"]]
        first,last = clip["firstFrame"],clip["lastFrame"]
        period = clip["secondsPerFrame"]
        require(type(first) is int and type(last) is int and last-first>=2
                and math.isfinite(period) and period>0
                and 3<=len(source_frames)<=MAX_SAMPLES_PER_CLIP
                and all(type(f) is int for f in source_frames)
                and source_frames == sorted(set(source_frames))
                and source_frames[0]==first and source_frames[-1]==last
                and abs((last-first)*period-clip["duration"])<=TIME_TOLERANCE,
                "Invalid native animation sample schedule")
        extra = clip["extraVertexSamples"]
        require(type(extra) is int and extra>=0 and type(clip["budgetLimited"]) is bool,
                "Invalid extra native sample accounting")
        total_extra += extra
        require(total_extra<=MAX_EXTRA_VERTEX_SAMPLES, "Extra native vertex sample budget exceeded")
        coverage = {"nativeFramesAvailable":last-first+1, "nativeFramesSampled":len(source_frames),
                    "sampleFrames":source_frames, "maxNativeFrameGap":max(b-a for a,b in zip(source_frames,source_frames[1:])),
                    "extraVertexSamples":extra,"budgetLimited":clip["budgetLimited"]}
        tracks,keys = channels(document,binary,animations[name],relevant)
        total_keys += keys
        require(total_keys <= MAX_KEYS, "Cumulative animation key budget exceeded")
        start = min(t[0][0] for t in tracks.values())
        end = max(t[0][-1] for t in tracks.values())
        if abs(end-start-clip["duration"])>TIME_TOLERANCE:
            reports[name] = {"status":"unsupported","reason":"Source/export skeletal time span differs",
                             "sourceDuration":clip["duration"],"runtimeDuration":end-start,
                             **coverage}
            continue
        maximum,squares,count = 0.,0.,0
        root_source,root_runtime = [],[]
        mesh_errors = {name:[0.,0.,0] for name in mesh_indices}
        bone_errors = {name:[0.,0.,0] for name in bone_names}
        for row in clip["samples"]:
            total_samples += 1
            require(total_samples <= MAX_SAMPLES, "Animation sample budget exceeded")
            time_seconds = row["seconds"]
            require(0<=time_seconds<=clip["duration"]+TIME_TOLERANCE and
                    abs(time_seconds-(row["frame"]-first)*period)<=TIME_TOLERANCE and
                    len(row["positions"])==len(indices), "Invalid source animation sample")
            worlds = joint_worlds(document,parents,relevant,tracks,start+time_seconds)
            offset = row["boneOffset"]
            require(type(offset) is int and offset>=8 and offset+48*len(bone_names)<=len(bone_bytes),
                    "Bone sample outside witness")
            for j,bone_name in enumerate(bone_names):
                source_transform = struct.unpack_from("<12f",bone_bytes,offset+j*48)
                bone_stats(bone_errors[bone_name],source_transform,worlds[joints[bone_name][0]])
            if root_index is not None:
                root_source.append(row["rootWorld"])
                root_runtime.append(worlds[root_index])
            transforms = {name:product(worlds[index],inverse) for name,(index,inverse) in joints.items()}
            for i,expected in zip(indices,row["positions"]):
                point,weights = vertices[i]
                actual = [0.,0.,0.]
                for bone,weight in weights.items():
                    m = transforms[bone]
                    for axis in range(3):
                        actual[axis] += weight*(sum(m[axis*4+k]*point[k] for k in range(3))+m[axis*4+3])
                error = math.sqrt(sum((a-b)**2 for a,b in zip(actual,expected)))
                require(math.isfinite(error), "Nonfinite animated skinning residual")
                maximum = max(maximum,error)
                squares += error*error
                count += 1
                stats = mesh_errors[i[0]]
                stats[0] = max(stats[0],error)
                stats[1] += error*error
                stats[2] += 1
        require(count>0, "Empty animation comparison")
        root_report = (root_trajectory(root_source,root_runtime) if root_index is not None
                       else {"status":"unsupported","reason":"Requires exactly one authored skeletal root"})
        reports[name] = {"status":"matched" if maximum<=POSITION_TOLERANCE else "mismatch",
                         "rootMotion":root_report,
                         "boneTransforms":bone_report(bone_errors),
                         "meshes":{name:{"status":"matched" if stats[0]<=POSITION_TOLERANCE else "mismatch",
                                         "vertices":len(mesh_indices[name]),"positionComparisons":stats[2],
                                         "maxPositionResidualMetres":stats[0],
                                         "rmsPositionResidualMetres":math.sqrt(stats[1]/stats[2])}
                                   for name,stats in sorted(mesh_errors.items())},
                         "samples":len(clip["samples"]),"vertices":len(indices),
                         "maxPositionResidualMetres":maximum,"rmsPositionResidualMetres":math.sqrt(squares/count),
                         **coverage}
    status = ("mismatch" if any(r["status"]=="mismatch" for r in reports.values()) else
              "matched" if reports and all(r["status"]=="matched" for r in reports.values()) else "unsupported")
    root_statuses = [row.get("rootMotion",{}).get("status","unsupported") for row in reports.values()]
    root_status = ("mismatch" if "mismatch" in root_statuses else
                   "matched" if root_statuses and all(v=="matched" for v in root_statuses) else "unsupported")
    bone_statuses = [row.get("boneTransforms",{}).get("status","unsupported") for row in reports.values()]
    bone_status = ("mismatch" if "mismatch" in bone_statuses else
                   "matched" if bone_statuses and all(v=="matched" for v in bone_statuses) else "unsupported")
    return {"status":status,"mesh":witness["mesh"],"meshCount":len(mesh_indices),
            "boneTransformStatus":bone_status,"boneWitnessSHA256":hashlib.sha256(bone_bytes).hexdigest(),
            "sampledVerticesByMesh":{name:len(local) for name,local in sorted(mesh_indices.items())},
            "clips":reports,"positionToleranceMetres":POSITION_TOLERANCE,
            "rootMotionStatus":root_status,"rootBone":root,
            "runtimeSHA256":hashlib.sha256(data).hexdigest(),"keyCount":total_keys,
            "totalExtraVertexSamples":total_extra,"totalTimeSamples":total_samples,
            "elapsedSeconds":time.monotonic()-started}


def mutation_regression(data,result,vertices):
    """Alter real quaternion keys while retaining valid normalized values."""
    document,binary,start = parse(data)
    clip = next(c for c in document["animations"] if c["name"]==sorted(result["sourceAnimationWitness"]["clips"])[0])
    channel = next(c for c in clip["channels"] if c["target"]["path"]=="rotation")
    sampler = clip["samplers"][channel["sampler"]]
    reader = attribute_reader(document,binary,sampler["output"],"VEC4",4,{5126:("f",4)})
    changed = bytearray(data)
    for i in range(reader[0]):
        x,y,z,w = values_at(binary,reader,i)
        # Compose a 90 degree X rotation without changing quaternion length.
        k = math.sqrt(.5)
        struct.pack_into("<4f",changed,start+reader[1]+i*reader[2],k*(x+w),k*(y-z),k*(z+y),k*(w-x))
    report = verify_animation(changed,result,vertices)
    require(report["clips"][clip["name"]]["status"]=="mismatch",
            "Corrupted animated rotation not detected")
    return "exported-animated-rotation-corruption"


def transient_mutation_regression(data,result,vertices):
    """Inject a one-frame defect into a synthetic dense rotation sampler.

    The real exporter may reduce key counts. Construct a native-frame
    control from the original sampler and first prove that it matches the
    dense Blender witness, before changing exactly one rotation key.
    """
    document,binary,_ = parse(data)
    witness = result["sourceAnimationWitness"]
    name = sorted(witness["clips"])[0]
    clip = next(c for c in document["animations"] if c["name"]==name)
    node = next(n for n in document["nodes"] if n.get("name")==witness["mesh"] and "skin" in n)
    skin = lookup(document["skins"],node["skin"])
    _,relevant = ancestors(document,skin["joints"])
    tracks,_ = channels(document,binary,clip,relevant)
    channel = next(c for c in clip["channels"]
                   if (c["target"]["node"],c["target"]["path"]) in tracks
                   and c["target"]["path"]=="rotation")
    track = tracks[(channel["target"]["node"],"rotation")]
    source = witness["clips"][name]
    require(source["firstFrame"]==1 and source["lastFrame"]==25
            and [row["frame"] for row in source["samples"]]==list(range(1,26)),
            "Unexpected transient fixture frame range")
    start = min(t[0][0] for t in tracks.values())
    times = [start+row["seconds"] for row in source["samples"]]
    rotations = [sample(track,"rotation",t) for t in times]
    # Append private accessors and a sampler, leaving all original buffer
    # views and every other channel intact (including shared samplers).
    payload = bytearray(binary)
    def append_accessor(values,kind,width):
        payload.extend(b"\0"*((-len(payload))%4))
        offset = len(payload)
        flat = [v for row in values for v in row]
        payload.extend(struct.pack("<"+str(len(flat))+"f",*flat))
        view_index = len(document["bufferViews"])
        document["bufferViews"].append({"buffer":0,"byteOffset":offset,"byteLength":len(flat)*4})
        accessor_index = len(document["accessors"])
        accessor = {"bufferView":view_index,"componentType":5126,"count":len(values),"type":kind}
        if width==1:
            accessor.update(min=[flat[0]],max=[flat[-1]])
        document["accessors"].append(accessor)
        return accessor_index,offset
    input_index,_ = append_accessor([(t,) for t in times],"SCALAR",1)
    output_index,rotation_offset = append_accessor(rotations,"VEC4",4)
    channel["sampler"] = len(clip["samplers"])
    clip["samplers"].append({"input":input_index,"output":output_index,"interpolation":track[2]})
    document["buffers"][0]["byteLength"] = len(payload)
    def encode():
        raw = json.dumps(document,separators=(",",":"),allow_nan=False).encode()
        raw += b" "*((-len(raw))%4)
        padded = bytes(payload)+b"\0"*((-len(payload))%4)
        return (struct.pack("<4sII",b"glTF",2,28+len(raw)+len(padded))
                +struct.pack("<I4s",len(raw),b"JSON")+raw
                +struct.pack("<I4s",len(padded),b"BIN\0")+padded)
    control = encode()
    require(verify_animation(control,result,vertices)["status"]=="matched",
            "Resampled transient control does not match the Blender witness")
    # Frame 3 is absent from the previous 1,7,13,19,25 grid. Adjacent
    # native keys bound the transient, and old sample times are retained.
    index = 2
    x,y,z,w = rotations[index]
    k = math.sqrt(.5)
    struct.pack_into("<4f",payload,rotation_offset+index*16,
                     k*(x+w),k*(y-z),k*(z+y),k*(w-x))
    changed = encode()
    sparse = dict(result)
    sparse_witness = dict(witness)
    sparse_witness["clips"] = dict(witness["clips"])
    sparse_witness["clips"][name] = dict(source, samples=[row for row in source["samples"]
                                                         if row["frame"] in (1,7,13,19,25)])
    sparse["sourceAnimationWitness"] = sparse_witness
    require(verify_animation(changed,sparse,vertices)["clips"][name]["status"]=="matched",
            "Transient mutation also affected old sparse sample grid")
    report = verify_animation(changed,result,vertices)
    require(report["clips"][name]["status"]=="mismatch",
            "Dense native sampling missed transient rotation corruption")
    return "exported-single-native-key-corruption"


def root_translation_mutation(data,result,vertices):
    document,binary,start = parse(data)
    witness = result["sourceAnimationWitness"]
    root = witness["rootBone"]
    node = next(n for n in document["nodes"] if n.get("name")==witness["mesh"] and "skin" in n)
    skin = lookup(document["skins"],node["skin"])
    root_index = next(i for i in skin["joints"] if document["nodes"][i].get("name")==root)
    clip,channel = next((clip,c) for clip in document["animations"]
                        for c in clip["channels"]
                        if c["target"]=={"node":root_index,"path":"translation"})
    sampler = clip["samplers"][channel["sampler"]]
    reader = attribute_reader(document,binary,sampler["output"],"VEC3",3,{5126:("f",4)})
    changed = bytearray(data)
    for i in range(reader[0]):
        value = values_at(binary,reader,i)[0]
        struct.pack_into("<f",changed,start+reader[1]+i*reader[2],value+.05)
    report = verify_animation(changed,result,vertices)["clips"][clip["name"]]["rootMotion"]
    require(report["translationStatus"]=="mismatch" and report["maxTranslationResidualMetres"]>.04,
            "Root translation corruption not detected")
    return "exported-root-translation-corruption"


def mesh_local_mutation(data,result,vertices):
    """Corrupt one secondary mesh probe, preserving every primary mesh probe."""
    witness = result["sourceAnimationWitness"]
    require(len(witness["meshIndices"])==2, "Expected two-mesh fixture")
    primary,secondary = sorted(witness["meshIndices"])
    changed = dict(vertices)
    key = (secondary,witness["meshIndices"][secondary][0])
    point,weights = changed[key]
    changed[key] = ((point[0]+.05,point[1],point[2]),weights)
    report = verify_animation(data,result,changed)
    require(report["status"]=="mismatch" and all(
        clip["meshes"][primary]["status"]=="matched"
        and clip["meshes"][secondary]["status"]=="mismatch"
        for clip in report["clips"].values()), "Secondary mesh mismatch hidden by primary mesh")
    return "secondary-mesh-local-sampled-position-corruption"


def unweighted_bone_mutation(data,result,vertices):
    """Modify actual GLB animation of an unweighted leaf without moving mesh probes."""
    document,binary,_ = parse(data)
    witness = result["sourceAnimationWitness"]
    name = "synthetic_auxiliary"
    require(all(name not in weights for _,weights in vertices.values()),
            "Auxiliary bone unexpectedly influences a sampled vertex")
    skin = lookup(document["skins"],next(n for n in document["nodes"] if n.get("name")==witness["mesh"])["skin"])
    index = next(i for i in skin["joints"] if document["nodes"][i].get("name")==name)
    require(not document["nodes"][index].get("children"), "Auxiliary bone is not a leaf")
    clip = next(c for c in document["animations"] if c["name"]==sorted(witness["clips"])[0])
    _,relevant = ancestors(document,skin["joints"])
    tracks,_ = channels(document,binary,clip,relevant)
    start = min(t[0][0] for t in tracks.values())
    end = max(t[0][-1] for t in tracks.values())
    target = next((c for c in clip["channels"] if c["target"].get("node")==index
                   and c["target"].get("path")=="translation"),None)
    base = document["nodes"][index].get("translation",[0,0,0])
    require("matrix" not in document["nodes"][index], "Auxiliary matrix node unsupported")
    values = [sample(tracks[(index,"translation")],"translation",t) if target is not None else base
              for t in (start,end)]
    payload = bytearray(binary)
    def accessor(rows,kind):
        payload.extend(b"\0"*((-len(payload))%4))
        offset = len(payload)
        flat = [v for row in rows for v in row]
        payload.extend(struct.pack("<"+str(len(flat))+"f",*flat))
        view = len(document["bufferViews"])
        document["bufferViews"].append({"buffer":0,"byteOffset":offset,"byteLength":4*len(flat)})
        entry = {"bufferView":view,"componentType":5126,"count":len(rows),"type":kind}
        if kind=="SCALAR":
            entry.update(min=[flat[0]],max=[flat[-1]])
        document["accessors"].append(entry)
        return len(document["accessors"])-1,offset
    ir,_ = accessor([(start,),(end,)],"SCALAR")
    vr,offset = accessor(values,"VEC3")
    sampler = len(clip["samplers"])
    clip["samplers"].append({"input":ir,"output":vr,"interpolation":"LINEAR"})
    if target is None:
        clip["channels"].append({"sampler":sampler,"target":{"node":index,"path":"translation"}})
    else:
        target["sampler"] = sampler
    document["buffers"][0]["byteLength"] = len(payload)
    def encode():
        raw = json.dumps(document,separators=(",",":"),allow_nan=False).encode()
        raw += b" "*((-len(raw))%4)
        padded = bytes(payload)+b"\0"*((-len(payload))%4)
        return (struct.pack("<4sII",b"glTF",2,28+len(raw)+len(padded))
                +struct.pack("<I4s",len(raw),b"JSON")+raw
                +struct.pack("<I4s",len(padded),b"BIN\0")+padded)
    require(verify_animation(encode(),result,vertices)["boneTransformStatus"]=="matched",
            "Unweighted leaf mutation control does not match")
    for j,value in enumerate(values):
        struct.pack_into("<f",payload,offset+j*12,value[0]+.05)
    report = verify_animation(encode(),result,vertices)
    row = report["clips"][clip["name"]]["boneTransforms"]
    require(report["status"]=="matched" and report["rootMotionStatus"]=="matched"
            and report["boneTransformStatus"]=="mismatch"
            and row["bones"][name]["status"]=="mismatch"
            and row["bones"][name]["maxTranslationResidualMetres"]>.04
            and all(b["status"]=="matched" for key,b in row["bones"].items() if key!=name),
            "Unweighted leaf animation corruption not isolated")
    return "exported-unweighted-leaf-translation-corruption"
