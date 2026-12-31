"""Deterministic core glTF 2.0 binary writer, reader and validator."""
import json
import struct
import numpy as np
from .mesh import Mesh

MAGIC, JSON, BIN = 0x46546C67, 0x4E4F534A, 0x004E4942
CT = {5121: np.dtype("<u1"), 5123: np.dtype("<u2"), 5125: np.dtype("<u4"), 5126: np.dtype("<f4")}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
MATERIALS = {   # neutral preview factors; runtime PBR sets replace them by name
    "af-rock": ([0.26, 0.235, 0.21, 1], 0.92), "af-snow": ([0.86, 0.88, 0.91, 1], 0.85),
    "af-sea-ice": ([0.72, 0.79, 0.83, 1], 0.55), "af-glacial-ice": ([0.60, 0.74, 0.82, 1], 0.45),
    "af-structure": ([0.45, 0.45, 0.45, 1], 0.7)}


class GlbError(ValueError):
    pass


def _dumps(o):
    return json.dumps(o, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode()


def write_glb(meshes, path=None):
    """Serialise ``meshes`` (each with a unique ``name``) and return the bytes."""
    names = [m.name for m in meshes]
    if not meshes or len(set(names)) != len(names) or not all(names):
        raise GlbError("meshes need unique, non-empty names")
    blobs, views, accs, gm, nodes, size = [], [], [], [], [], 0
    mats = sorted({m.material for m in meshes})

    def add(a, ct, kind, target, normalized=False, bounds=False):
        nonlocal size
        raw = a.astype(CT[ct], copy=False).tobytes()
        view = {"buffer": 0, "byteOffset": size, "byteLength": len(raw), "target": target}
        if target == 34962:
            view["byteStride"] = CT[ct].itemsize * NC[kind]
        pad = -len(raw) % 4
        blobs.append(raw + b"\0" * pad); size += len(raw) + pad
        views.append(view)
        acc = {"bufferView": len(views) - 1, "componentType": ct, "count": len(a), "type": kind}
        if normalized:
            acc["normalized"] = True
        if bounds:
            acc["min"], acc["max"] = [float(v) for v in a.min(0)], [float(v) for v in a.max(0)]
        accs.append(acc)
        return len(accs) - 1

    for i, m in enumerate(meshes):
        if not len(m.indices) or int(m.indices.max()) >= len(m.positions):
            raise GlbError(f"{m.name}: bad indices")
        attrs = {"POSITION": add(m.positions, 5126, "VEC3", 34962, bounds=True),
                 "NORMAL": add(m.normals, 5126, "VEC3", 34962),
                 "TEXCOORD_0": add(m.uvs, 5126, "VEC2", 34962)}
        if m.colors is not None:
            attrs["_AFMASK"] = add(m.colors, 5121, "VEC4", 34962, normalized=True)
        if m.tints is not None:
            attrs["_AFTINT"] = add(m.tints, 5121, "VEC4", 34962, normalized=True)
        idx = m.indices.reshape(-1)
        ct = 5123 if len(m.positions) < 65535 else 5125
        prim = {"attributes": attrs, "indices": add(idx, ct, "SCALAR", 34963),
                "material": mats.index(m.material), "mode": 4}
        gm.append({"name": m.name, "primitives": [prim]})
        node = {"name": m.name, "mesh": i}
        if m.extras:
            node["extras"] = m.extras
        nodes.append(node)
    doc = {"asset": {"version": "2.0", "generator": "af_producer 1"}, "scene": 0,
           "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes, "meshes": gm,
           "materials": [{"name": n, "pbrMetallicRoughness": {
               "baseColorFactor": MATERIALS[n][0], "metallicFactor": 0, "roughnessFactor": MATERIALS[n][1]}}
               for n in mats],
           "accessors": accs, "bufferViews": views, "buffers": [{"byteLength": size}]}
    js = _dumps(doc); js += b" " * (-len(js) % 4)
    total = 12 + 8 + len(js) + 8 + size
    out = b"".join([struct.pack("<III", MAGIC, 2, total), struct.pack("<II", len(js), JSON), js,
                    struct.pack("<II", size, BIN), *blobs])
    if path is not None:
        with open(path, "wb") as f:
            f.write(out)
    return out


def _parse(data):
    if len(data) < 20:
        raise GlbError("truncated header")
    magic, version, total = struct.unpack_from("<III", data)
    if magic != MAGIC or version != 2 or total != len(data):
        raise GlbError("bad magic, version or length")
    n, kind = struct.unpack_from("<II", data, 12)
    if kind != JSON or 20 + n + 8 > len(data):
        raise GlbError("bad JSON chunk")
    try:
        doc = json.loads(data[20:20 + n])
    except ValueError as e:
        raise GlbError(f"invalid JSON: {e}") from None
    m, kind = struct.unpack_from("<II", data, 20 + n)
    if kind != BIN or 28 + n + m != len(data):
        raise GlbError("bad BIN chunk")
    return doc, memoryview(data)[28 + n:]


def read_glb(source):
    """Read bytes or a path written per the contract back into meshes."""
    if isinstance(source, (bytes, bytearray)):
        data = source
    else:
        with open(source, "rb") as f:
            data = f.read()
    doc, body = _parse(data)
    if doc.get("asset", {}).get("version") != "2.0":
        raise GlbError("not glTF 2.0")
    if doc.get("extensionsUsed") or doc.get("extensionsRequired"):
        raise GlbError("extensions are not allowed")
    if len(doc.get("buffers", [])) != 1 or any("uri" in b for b in doc["buffers"]) or doc.get("images"):
        raise GlbError("exactly one embedded buffer required")
    if doc["buffers"][0]["byteLength"] > len(body):
        raise GlbError("buffer exceeds BIN chunk")

    def arr(i, want):
        try:
            a = doc["accessors"][i]; v = doc["bufferViews"][a["bufferView"]]
            dt, nc = CT[a["componentType"]], NC[a["type"]]
        except (KeyError, IndexError, TypeError):
            raise GlbError(f"bad accessor {i}") from None
        need = a["count"] * nc * dt.itemsize
        if a["type"] != want or need > v["byteLength"] or v["byteOffset"] + v["byteLength"] > len(body):
            raise GlbError(f"accessor {i} out of range")
        out = np.frombuffer(body, dt, a["count"] * nc, v["byteOffset"])
        return (out.reshape(-1, nc) if nc > 1 else out), a
    meshes = []
    for node in doc["nodes"]:
        prim = doc["meshes"][node["mesh"]]["primitives"][0]; at = prim["attributes"]
        pos, acc = arr(at["POSITION"], "VEC3")
        m = Mesh(pos, arr(at["NORMAL"], "VEC3")[0], arr(at["TEXCOORD_0"], "VEC2")[0],
                 arr(prim["indices"], "SCALAR")[0], doc["materials"][prim["material"]]["name"],
                 arr(at["_AFMASK"], "VEC4")[0] if "_AFMASK" in at else None, node["name"], node.get("extras", {}),
                 arr(at["_AFTINT"], "VEC4")[0] if "_AFTINT" in at else None)
        m.declared_bounds = [acc.get("min"), acc.get("max")]
        meshes.append(m)
    return meshes


def validate(meshes, min_area=1e-7):
    """Return a list of defects (empty when the meshes satisfy the contract)."""
    bad = []
    for m in meshes:
        n = len(m.positions)
        if not (len(m.normals) == len(m.uvs) == n and (m.colors is None or len(m.colors) == n)
                and (m.tints is None or len(m.tints) == n)):
            bad.append(f"{m.name}: attribute counts differ"); continue
        if not all(np.isfinite(a).all() for a in (m.positions, m.normals, m.uvs)):
            bad.append(f"{m.name}: non-finite data"); continue
        if len(m.indices) == 0 or int(m.indices.max()) >= n:
            bad.append(f"{m.name}: index out of range"); continue
        ln = np.linalg.norm(m.normals.astype(np.float64), axis=1)
        if np.abs(ln - 1).max() > 1e-4:
            bad.append(f"{m.name}: normals not unit length")
        p = m.positions.astype(np.float64)[m.indices]
        area = np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1) / 2
        k = int((area < min_area).sum())
        if k:
            bad.append(f"{m.name}: {k} degenerate triangles")
        if m.material not in MATERIALS:
            bad.append(f"{m.name}: unknown material {m.material}")
        if (m.material == "af-structure") != (m.tints is not None):
            bad.append(f"{m.name}: af-structure and tints belong together")
        b = getattr(m, "declared_bounds", None)
        if b is not None and (b[0] is None or not (np.allclose(b[0], m.positions.min(0), atol=1e-3)
                                                   and np.allclose(b[1], m.positions.max(0), atol=1e-3))):
            bad.append(f"{m.name}: bounds do not match")
    return bad
