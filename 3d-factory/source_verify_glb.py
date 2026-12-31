"""Independent core GLB inverse-bind verification for the pinned Y-up exporter."""
import hashlib
import itertools
import json
import math
import struct
import time

IDENTITY = tuple(float(i % 5 == 0) for i in range(16))
Y_UP = (1., 0., 0., 0., 0., 0., 1., 0., 0., -1., 0., 0., 0., 0., 0., 1.)
MAX_NODES = 4096
MAX_JOINTS = 256
TOLERANCE = 1e-4


def require(ok, message):
    if not ok:
        raise ValueError(message)


def product(a, b):
    return tuple(sum(a[r*4+k]*b[k*4+c] for k in range(4))
                 for r in range(4) for c in range(4))


def source_matrix(values):
    require(isinstance(values, list) and len(values) == 16,
            "Invalid source bind matrix")
    result = tuple(float.fromhex(v) for v in values)
    require(all(math.isfinite(v) for v in result), "Nonfinite source bind matrix")
    return result


def parse(data):
    require(20 <= len(data) <= 50*1024*1024, "Invalid GLB size")
    magic, version, length = struct.unpack_from("<4sII", data)
    require(magic == b"glTF" and version == 2 and length == len(data), "Invalid GLB header")
    size, kind = struct.unpack_from("<I4s", data, 12)
    end = 20 + size
    require(kind == b"JSON" and size % 4 == 0 and end + 8 <= len(data), "Invalid GLB JSON chunk")
    document = json.loads(data[20:end])
    size, kind = struct.unpack_from("<I4s", data, end)
    start = end + 8
    require(kind == b"BIN\0" and size % 4 == 0 and start + size == len(data),
            "Invalid GLB BIN chunk")
    buffers = document.get("buffers", [])
    require(len(buffers) == 1 and "uri" not in buffers[0], "Unsupported GLB buffer")
    declared = buffers[0]["byteLength"]
    require(type(declared) is int and 0 <= size-declared <= 3, "Invalid GLB buffer length")
    return document, memoryview(data)[start:start+declared], start


def lookup(rows, index):
    require(type(index) is int and 0 <= index < len(rows), "Invalid GLB skin reference")
    return rows[index]


def matrix_rows(document, binary, skin):
    joints = skin["joints"]
    require(isinstance(joints, list) and 0 < len(joints) <= MAX_JOINTS,
            "Invalid inverse-bind joint count")
    require(len(set(joints)) == len(joints), "Duplicate inverse-bind joint")
    accessor = lookup(document["accessors"], skin.get("inverseBindMatrices"))
    require(accessor.get("type") == "MAT4" and accessor.get("componentType") == 5126
            and accessor.get("count") == len(joints) and not accessor.get("normalized")
            and "sparse" not in accessor, "Unsupported inverse-bind accessor")
    view = lookup(document["bufferViews"], accessor.get("bufferView"))
    require(view.get("buffer") == 0, "Invalid inverse-bind buffer")
    base, length, offset = view.get("byteOffset", 0), view["byteLength"], accessor.get("byteOffset", 0)
    stride = view.get("byteStride", 64)
    require(all(type(v) is int and v >= 0 for v in (base, length, offset, stride))
            and 64 <= stride <= 252 and stride % 4 == 0 and (base+offset) % 4 == 0
            and base+length <= len(binary)
            and offset+(len(joints)-1)*stride+64 <= length, "Inverse-bind accessor outside buffer")
    for slot, joint in enumerate(joints):
        address = base + offset + slot*stride
        values = struct.unpack_from("<16f", binary, address)
        require(all(math.isfinite(v) for v in values), "Nonfinite inverse-bind matrix")
        # glTF stores MAT4 columns; computations use row-major tuples.
        yield joint, tuple(values[c*4+r] for r in range(4) for c in range(4)), address


def verify_inverse_binds(data, result):
    started = time.monotonic()
    document, binary, _ = parse(data)
    contracts = result["skeletalContractByRig"]
    world = result["armatureWorldMatrixByRig"]
    require(set(world) == set(contracts), "Armature world matrix coverage mismatch")
    nodes, skins = document.get("nodes", []), document.get("skins", [])
    require(len(nodes) <= MAX_NODES and len(skins) <= MAX_JOINTS, "GLB skin verification budget exceeded")
    if not contracts:
        require(not skins, "Unexpected exported skin")
        return {"skins": [], "jointCount": 0, "runtimeSHA256": hashlib.sha256(data).hexdigest(),
                "elapsedSeconds": time.monotonic()-started}
    used = {n["skin"] for n in nodes if "mesh" in n and "skin" in n}
    require(used == set(range(len(skins))), "Unused or missing exported skin")
    seen, reports, total = set(), [], 0
    for skin in skins:
        name = skin.get("name")
        require(name in contracts and name not in seen, "Unmapped or ambiguous exported skin")
        seen.add(name)
        rest = {row["bone"]: source_matrix(row["matrix"]) for row in contracts[name]["rest"]}
        converted_world = product(Y_UP, source_matrix(world[name]))
        matched, maximum = set(), 0.0
        for index, inverse, _ in matrix_rows(document, binary, skin):
            node = lookup(nodes, index)
            joint = node.get("name")
            require(joint in rest and joint not in matched, "Unmapped or ambiguous exported joint")
            matched.add(joint)
            # If B is the Y-up world rest transform, B @ IBM must be identity.
            # Do not use exported node TRS or trust an exporter-produced inverse.
            residual = product(product(converted_world, rest[joint]), inverse)
            require(all(math.isfinite(v) for v in residual), "Nonfinite inverse-bind residual")
            error = max(abs(a-b) for a,b in zip(residual, IDENTITY))
            require(error <= TOLERANCE, "Inverse-bind rest mismatch: "+name+"/"+joint)
            maximum = max(maximum, error)
            total += 1
            require(total <= MAX_JOINTS, "Inverse-bind joint budget exceeded")
        require(matched == set(rest), "Exported joint coverage mismatch")
        reports.append({"rig": name, "jointCount": len(matched), "maxIdentityResidual": maximum})
    require(seen == set(contracts), "Exported skin coverage mismatch")
    return {"skins": sorted(reports, key=lambda row: row["rig"]), "jointCount": total,
            "runtimeSHA256": hashlib.sha256(data).hexdigest(),
            "identityResidualTolerance": TOLERANCE,
            "elapsedSeconds": time.monotonic()-started}


def mutation_regressions(data, result):
    """Corrupt actual exported bytes, independent of exact re-export rejection."""
    document, binary, start = parse(data)
    rows = list(matrix_rows(document, binary, document["skins"][0]))
    require(len(rows) >= 2, "Fixture requires two exported joints")
    first, second = start+rows[0][2], start+rows[1][2]
    cases = {}
    changed = bytearray(data)
    value = struct.unpack_from("<f", changed, first+48)[0]
    struct.pack_into("<f", changed, first+48, value+.25)
    cases["inverse-bind-translation"] = (changed, "Inverse-bind rest mismatch")
    changed = bytearray(data)
    changed[first:first+64], changed[second:second+64] = data[second:second+64], data[first:first+64]
    cases["swapped-inverse-binds"] = (changed, "Inverse-bind rest mismatch")
    changed = bytearray(data)
    struct.pack_into("<f", changed, first, float("nan"))
    cases["nonfinite-inverse-bind"] = (changed, "Nonfinite inverse-bind matrix")
    for name, (payload, reason) in cases.items():
        try:
            verify_inverse_binds(payload, result)
        except ValueError as exc:
            require(reason in str(exc), "Wrong inverse-bind rejection for "+name+": "+str(exc))
        else:
            raise ValueError("Invalid inverse-bind accepted: "+name)
    return list(cases)


# Correspondence is geometric, not an assumption that glTF preserves Blender
# vertex indices. The pinned exporter bakes skinned positions in Y-up world
# space; UV and normal splits legitimately duplicate vertices.
POSITION_TOLERANCE = 1e-5
WEIGHT_TOLERANCE = 1e-5
MAX_SOURCE_VERTICES = 250000
MAX_RUNTIME_VERTICES = 1000000
MAX_COMPARISONS = 8000000
MAX_PRIMITIVES = 32


def canonical(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=True,
                      separators=(",", ":"), allow_nan=False).encode()


def cell(position):
    return tuple(math.floor(v/POSITION_TOLERANCE) for v in position)


def read_source_vertices(path, result):
    bindings = result["skinBindingByMesh"]
    worlds = result["meshWorldMatrixByMesh"]
    require(set(bindings) == set(worlds), "Mesh world witness coverage mismatch")
    matrices = {name: product(Y_UP, source_matrix(matrix)) for name, matrix in worlds.items()}
    counters = {name: [0, hashlib.sha256(), hashlib.sha256()] for name in bindings}
    grids = {name: {} for name in bindings}
    count = 0
    with path.open("rb") as stream:
        require(stream.readline(128) == b'["source-skin-vertices-v1"]\n', "Invalid source vertex witness")
        for raw in stream:
            require(len(raw) <= 65536, "Oversized source vertex witness row")
            name, index, coordinates, influences = json.loads(raw)
            require(name in bindings, "Unknown source vertex mesh")
            counter = counters[name]
            require(type(index) is int and index == counter[0] and
                    index < bindings[name]["binding"]["vertexCount"], "Invalid source vertex index")
            count += 1
            require(count <= MAX_SOURCE_VERTICES, "Source correspondence vertex budget exceeded")
            require(len(coordinates) == 3 and 0 < len(influences) <= MAX_JOINTS,
                    "Invalid source vertex witness row")
            local = [float.fromhex(v) for v in coordinates]
            names = [pair[0] for pair in influences]
            contract = result["skeletalContractByRig"][bindings[name]["binding"]["rig"]]
            allowed = {row["bone"] for row in contract["hierarchy"] if row["deform"]}
            require(names == sorted(set(names)) and set(names) <= allowed, "Invalid source vertex joint names")
            values = [float.fromhex(pair[1]) for pair in influences]
            total = sum(values)
            require(all(math.isfinite(v) for v in local) and
                    all(math.isfinite(v) and 0 < v <= 1 for v in values) and abs(total-1) <= .001,
                    "Invalid source vertex weights/coordinates")
            matrix = matrices[name]
            position = tuple(sum(matrix[4*r+k]*local[k] for k in range(3))+matrix[4*r+3] for r in range(3))
            require(all(math.isfinite(v) and abs(v) <= 10000 for v in position),
                    "Source correspondence position outside profile")
            weights = dict(zip(names, (v/total for v in values)))
            grids[name].setdefault(cell(position), []).append((index, position, weights))
            counter[0] += 1
            counter[1].update(canonical([index, coordinates])+b"\n")
            counter[2].update(canonical([index, influences])+b"\n")
    for name, (n, positions, weights) in counters.items():
        b = bindings[name]["binding"]
        require(n == b["vertexCount"] and positions.hexdigest() == b["authoredPositionsSHA256"]
                and weights.hexdigest() == b["deformWeightsSHA256"], "Source vertex witness digest mismatch")
    return grids, count


def attribute_reader(document, binary, index, kind, components, formats):
    a = lookup(document["accessors"], index)
    require(a.get("type") == kind and a.get("componentType") in formats and
            not a.get("normalized") and "sparse" not in a, "Unsupported skin vertex accessor")
    v = lookup(document["bufferViews"], a.get("bufferView"))
    require(v.get("buffer") == 0, "Invalid skin vertex buffer")
    fmt, component_size = formats[a["componentType"]]
    size = components*component_size
    base, length, offset = v.get("byteOffset", 0), v["byteLength"], a.get("byteOffset", 0)
    stride, count = v.get("byteStride", size), a["count"]
    require(all(type(x) is int and x >= 0 for x in (base, length, offset, stride, count))
            and 0 < count <= MAX_RUNTIME_VERTICES and size <= stride <= 252
            and stride % component_size == 0 and (base+offset) % component_size == 0
            and base+length <= len(binary) and offset+(count-1)*stride+size <= length,
            "Skin vertex accessor outside buffer")
    return count, base+offset, stride, "<"+str(components)+fmt


def values_at(binary, reader, index):
    count, base, stride, fmt = reader
    require(0 <= index < count, "Skin vertex index outside accessor")
    return struct.unpack_from(fmt, binary, base+index*stride)


def primitive_readers(document, binary, primitive):
    attrs = primitive["attributes"]
    pos = attribute_reader(document, binary, attrs["POSITION"], "VEC3", 3, {5126: ("f", 4)})
    joints = {k for k in attrs if k.startswith("JOINTS_")}
    weights = {k for k in attrs if k.startswith("WEIGHTS_")}
    require(1 <= len(joints) <= 4 and joints == {"JOINTS_"+str(i) for i in range(len(joints))}
            and weights == {"WEIGHTS_"+str(i) for i in range(len(joints))}, "Unsupported skin influence sets")
    pairs = []
    for i in range(len(joints)):
        j = attribute_reader(document, binary, attrs["JOINTS_"+str(i)], "VEC4", 4, {5121: ("B", 1), 5123: ("H", 2)})
        w = attribute_reader(document, binary, attrs["WEIGHTS_"+str(i)], "VEC4", 4, {5126: ("f", 4)})
        require(j[0] == w[0] == pos[0], "Skin attribute vertex count mismatch")
        pairs.append((j,w))
    return pos,pairs


def weight_difference(a,b):
    if set(a) != set(b):
        return math.inf
    return max((abs(a[k]-b[k]) for k in a), default=0.)


def verify_vertex_weights(data, result, witness, sampled_vertices=None):
    started = time.monotonic()
    document, binary, _ = parse(data)
    grids, source_count = read_source_vertices(witness, result)
    nodes, skins = document.get("nodes", []), document.get("skins", [])
    require(len(nodes) <= MAX_NODES and len(skins) <= MAX_JOINTS, "Skin vertex verification budget exceeded")
    seen, reports, total, comparisons, primitives = set(), [], 0, 0, 0
    for node in nodes:
        if "mesh" not in node:
            continue
        name = node.get("name")
        if not grids:
            require("skin" not in node, "Unexpected exported skin vertex mesh")
            continue
        require(name in grids and name not in seen and "skin" in node, "Unmapped or ambiguous exported mesh")
        seen.add(name)
        binding = result["skinBindingByMesh"][name]["binding"]
        skin = lookup(skins, node["skin"])
        require(skin.get("name") == binding["rig"], "Exported mesh bound to wrong rig")
        joint_names = [lookup(nodes, j).get("name") for j in skin["joints"]]
        mesh = lookup(document["meshes"], node["mesh"])
        covered, vertices, ambiguous, maximum = set(), 0, 0, 0.
        for primitive in mesh["primitives"]:
            primitives += 1
            require(primitives <= MAX_PRIMITIVES, "Skin primitive budget exceeded")
            pos, pairs = primitive_readers(document, binary, primitive)
            total += pos[0]
            require(total <= MAX_RUNTIME_VERTICES, "Runtime correspondence vertex budget exceeded")
            for index in range(pos[0]):
                point = values_at(binary, pos, index)
                require(all(math.isfinite(v) and abs(v) <= 10000 for v in point), "Invalid runtime skin position")
                key = cell(point)
                matches = []
                for delta in itertools.product((-1,0,1), repeat=3):
                    bucket = grids[name].get(tuple(key[k]+delta[k] for k in range(3)), ())
                    comparisons += len(bucket)
                    require(comparisons <= MAX_COMPARISONS, "Skin position comparison budget exceeded")
                    for row in bucket:
                        if max(abs(a-b) for a,b in zip(point,row[1])) <= POSITION_TOLERANCE:
                            matches.append(row)
                require(matches, "Runtime vertex has no authored position correspondence")
                expected = matches[0][2]
                # Resolve correspondence without using the observed runtime weights.
                require(all(weight_difference(expected, row[2]) <= WEIGHT_TOLERANCE for row in matches),
                        "Ambiguous authored position has conflicting weights")
                observed = {}
                for j,w in pairs:
                    for slot,value in zip(values_at(binary,j,index), values_at(binary,w,index)):
                        require(slot < len(joint_names) and math.isfinite(value) and 0 <= value <= 1,
                                "Invalid exported joint or weight")
                        if value > 0:
                            bone = joint_names[slot]
                            require(bone not in observed, "Duplicate positive exported joint")
                            observed[bone] = value
                require(abs(sum(observed.values())-1) <= WEIGHT_TOLERANCE, "Non-normalized exported vertex weights")
                error = max(weight_difference(row[2], observed) for row in matches)
                require(error <= WEIGHT_TOLERANCE, "Exported vertex weight correspondence mismatch")
                maximum = max(maximum,error)
                ambiguous += int(len(matches)>1)
                covered.update(row[0] for row in matches)
                if sampled_vertices is not None:
                    for row in matches:
                        key = (name, row[0])
                        if key in sampled_vertices:
                            # A mesh-qualified index prevents collisions across
                            # objects with identical authored vertex indices.
                            sampled_vertices[key] = sampled_vertices[key] or (point, observed)
                vertices += 1
        require(len(covered) == binding["vertexCount"], "Incomplete authored position coverage")
        reports.append({"mesh":name, "sourceVerticesCovered":len(covered), "runtimeVertices":vertices,
                        "equivalentPositionMatches":ambiguous, "maxWeightResidual":maximum})
    require(seen == set(grids), "Exported mesh coverage mismatch")
    return {"meshes":sorted(reports,key=lambda row:row["mesh"]), "sourceVertices":source_count,
            "runtimeVertices":total, "positionComparisons":comparisons,
            "positionTolerance":POSITION_TOLERANCE, "weightTolerance":WEIGHT_TOLERANCE,
            "runtimeSHA256":hashlib.sha256(data).hexdigest(),
            "elapsedSeconds":time.monotonic()-started}


def vertex_weight_mutation_regressions(data,result,witness):
    document,binary,start = parse(data)
    node = next(n for n in document["nodes"] if "skin" in n and "mesh" in n)
    primitive = document["meshes"][node["mesh"]]["primitives"][0]
    _, pairs = primitive_readers(document,binary,primitive)
    j,w = pairs[0]
    js,ws = values_at(binary,j,0),values_at(binary,w,0)
    positive = next(i for i,v in enumerate(ws) if v == 1.)
    zero = next(i for i,v in enumerate(ws) if v == 0.)
    other = (js[positive]+1)%len(document["skins"][node["skin"]]["joints"])
    component = j[3][-1]
    width = struct.calcsize("<"+component)
    changed = bytearray(data)
    struct.pack_into("<"+component,changed,start+j[1]+positive*width,other)
    cases = {"exported-joint-reassignment":changed}
    changed = bytearray(data)
    struct.pack_into("<"+component,changed,start+j[1]+zero*width,other)
    struct.pack_into("<f",changed,start+w[1]+positive*4,.75)
    struct.pack_into("<f",changed,start+w[1]+zero*4,.25)
    cases["exported-normalized-weight-corruption"] = changed
    for name,payload in cases.items():
        try:
            verify_vertex_weights(payload,result,witness)
        except ValueError as exc:
            require("Exported vertex weight correspondence mismatch" in str(exc),
                    "Wrong vertex weight rejection for "+name+": "+str(exc))
        else:
            raise ValueError("Invalid exported vertex weights accepted: "+name)
    return list(cases)
