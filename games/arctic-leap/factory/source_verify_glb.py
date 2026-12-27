"""Independent core GLB inverse-bind verification for the pinned Y-up exporter."""
import hashlib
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
