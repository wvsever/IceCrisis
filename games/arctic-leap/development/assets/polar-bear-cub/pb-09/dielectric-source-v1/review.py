"""Isolate dielectric authoring on the exact combined Frost review master.

Review-only: no producer changes, stage registration, or production export.
"""
import argparse
import copy
import hashlib
import json
from pathlib import Path
import struct
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
PROJECT = next(p for p in HERE.parents if p.name == "arctic-leap")
REPO = PROJECT.parents[1]
GROOM = HERE.parents[1] / "pb-08/groom-review-v1"
SOURCE_HEAD = "db6134deba05133ba88de11af923a29cf07570ee"
REVISION = "c18e57867f8c3a177433c84d1bf1a811e820aece3864bd5eb59434241ecb44bb"
MASTER_SHA = "a1d1396de468a63bbb8e7d9cbbafd9e2dc192b1bbbe4a920abec7576e12f67f4"
GLB_SHA = "493f6f32ec488970f829a7ca326e3072f96830895c18e130dc12a90ecbc556ad"
ASSEMBLY_SHA = "5a2d6a034b1502937709b8c85f3b2cbe1179888ed872b34b21422f86560e2ad6"
TARGETS = {"bear-coat", "bear-mouth"}
VIEWS = ("face", "side", "hindpaw")
MODES = ("cards-on", "cards-off")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def link_key(link):
    return (link.from_node.name, link.from_socket.identifier,
            link.to_node.name, link.to_socket.identifier)


def correct(material):
    require(material.name in TARGETS and material.use_nodes, "Unexpected dielectric source")
    tree = material.node_tree
    shader = tree.nodes["Principled BSDF"]
    metal, rough = shader.inputs["Metallic"], shader.inputs["Roughness"]
    require(len(metal.links) == len(rough.links) == 1, "Missing packed ORM links")
    link = metal.links[0]
    split = link.from_node
    require(split.bl_idname == "ShaderNodeSeparateColor"
            and link.from_socket.name == "Blue"
            and rough.links[0].from_node == split
            and rough.links[0].from_socket.name == "Green", "Unexpected ORM channel mapping")
    require(any(l.from_node == split and l.from_socket.name == "Red"
                and l.to_socket.name == "Occlusion" for l in tree.links),
            "Missing occlusion link")
    before = sorted(link_key(l) for l in tree.links)
    removed = link_key(link)
    expected = before.copy()
    expected.remove(removed)
    tree.links.remove(link)
    metal.default_value = 0.0
    require(not metal.is_linked and metal.default_value == 0.0
            and sorted(link_key(l) for l in tree.links) == expected, "Other source links changed")
    return {"name": material.name, "removedLink": removed,
            "metallic": metal.default_value, "remainingLinks": expected}


def read_glb(path):
    raw = path.read_bytes()
    require(len(raw) >= 28 and struct.unpack_from("<4sII", raw) == (b"glTF", 2, len(raw)),
            "Invalid GLB header")
    size, kind = struct.unpack_from("<I4s", raw, 12)
    require(kind == b"JSON" and 28 + size <= len(raw), "Invalid JSON chunk")
    length, kind = struct.unpack_from("<I4s", raw, 20 + size)
    require(kind == b"BIN\0" and 28 + size + length == len(raw), "Invalid BIN chunk")
    return json.loads(raw[20:20+size]), raw[28+size:]


def view_bytes(doc, binary, index):
    view = doc["bufferViews"][index]
    start, size = view.get("byteOffset", 0), view["byteLength"]
    require(view["buffer"] == 0 and 0 <= start < start + size <= len(binary), "Buffer bounds")
    return binary[start:start+size]


def accessor_bytes(doc, binary, accessor):
    view = doc["bufferViews"][accessor["bufferView"]]
    require("sparse" not in accessor, "Unexpected sparse accessor")
    size = {5120:1, 5121:1, 5122:2, 5123:2, 5125:4, 5126:4}[accessor["componentType"]]
    width = {"SCALAR":1, "VEC2":2, "VEC3":3, "VEC4":4, "MAT4":16}[accessor["type"]] * size
    payload = view_bytes(doc, binary, accessor["bufferView"])
    offset, count, stride = accessor.get("byteOffset", 0), accessor["count"], view.get("byteStride", width)
    require(count > 0 and stride >= width and 0 <= offset
            and offset + (count-1)*stride + width <= len(payload), "Accessor bounds")
    return b"".join(payload[offset+i*stride:offset+i*stride+width] for i in range(count))


def material_parts(doc, binary, material):
    """Compare actual per-role textures even if glTF indices change on repack."""
    scalar = copy.deepcopy(material)
    pbr = scalar.setdefault("pbrMetallicRoughness", {})
    pbr.setdefault("metallicFactor", 1)
    pbr.setdefault("roughnessFactor", 1)
    slots = {}
    for parent, key, role in (
        (scalar, "normalTexture", "normal"), (scalar, "occlusionTexture", "occlusion"),
        (scalar, "emissiveTexture", "emissive"), (pbr, "baseColorTexture", "color"),
        (pbr, "metallicRoughnessTexture", "roughness"),
    ):
        if key not in parent:
            continue
        info = parent.pop(key)
        tex = doc["textures"][info.pop("index")]
        require(set(tex) <= {"source", "sampler", "name"}, "Unexpected texture extension")
        image = doc["images"][tex["source"]]
        sampler = doc["samplers"][tex["sampler"]] if "sampler" in tex else None
        slots[role] = (info, sampler, image["mimeType"], view_bytes(doc, binary, image["bufferView"]))
    return scalar, slots


def verify_export(before, after, decode):
    a, ab = read_glb(before)
    b, bb = read_glb(after)
    for key in ("asset", "scene", "scenes", "nodes", "meshes", "skins", "animations"):
        require(a.get(key) == b.get(key), "Non-material GLB contract changed: " + key)
    require(len(a["accessors"]) == len(b["accessors"]), "Accessor count changed")
    for x, y in zip(a["accessors"], b["accessors"]):
        strip = lambda q: {k:v for k,v in q.items() if k not in ("bufferView", "byteOffset")}
        require(strip(x) == strip(y) and accessor_bytes(a, ab, x) == accessor_bytes(b, bb, y),
                "Non-material accessor changed")
    names = [m["name"] for m in a["materials"]]
    require(names == [m["name"] for m in b["materials"]] and len(names) == len(set(names))
            and TARGETS <= set(names), "Material inventory changed")
    results = {}
    for x, y in zip(a["materials"], b["materials"]):
        name = x["name"]
        left, ls = material_parts(a, ab, x)
        right, rs = material_parts(b, bb, y)
        if name in TARGETS:
            require(left["pbrMetallicRoughness"]["metallicFactor"] == 1
                    and y["pbrMetallicRoughness"].get("metallicFactor") == 0,
                    "Expected explicit dielectric export: " + name)
            left["pbrMetallicRoughness"]["metallicFactor"] = 0
            require({"color", "occlusion", "roughness"} <= set(ls), "Missing source map")
        require(left == right and ls.keys() == rs.keys(), "Material or map inventory changed: " + name)
        for role in ls:
            l, r = ls[role], rs[role]
            require(l[:2] == r[:2], "Sampler or texture transform changed: " + name + "/" + role)
            if name in TARGETS and role in ("occlusion", "roughness"):
                # Exporter may repack the shared ORM. Preserve the actual R/G
                # samples; blue is no longer semantically used by the BSDF.
                result = decode(l[2:], r[2:], 0 if role == "occlusion" else 1)
                require(result["maxAbsolute"] <= 1/255 + 1e-6, "Authored map changed: " + name + "/" + role)
                results[name + "/" + role] = result
            else:
                require(l[2:] == r[2:], "Unrelated image bytes changed: " + name + "/" + role)
    return {"accessorsVerified": len(a["accessors"]), "preservedChannels": results}


def render_pair(master, out, original):
    import bpy
    sys.path[:0] = [str(GROOM), str(REPO / "3d-factory/producer")]
    import build_review as review
    for row in original["renderInputs"]:
        path = REPO / row["path"]
        require(sha(path) == row["sha256"], "Pinned review input changed: " + row["path"])
    views = dict(review.VIEWS)
    views["hindpaw"] = ((.118, .07, -.25), (1, 1, .35), .27)
    review.VIEWS = {name: views[name] for name in VIEWS}
    review.MODES = MODES
    require(bpy.ops.wm.open_mainfile(filepath=str(master), load_ui=False, use_scripts=False)
            == {"FINISHED"}, "Master reload failed")
    out.mkdir()
    cameras, lights = review.render(out, bpy.data.objects["Bear rig"], bpy.data.objects["Bear fur cards"])
    require(cameras == {name: original["views"][name] for name in VIEWS}
            and lights == original["lights"], "Camera or light mismatch")
    images = {}
    for view in VIEWS:
        for mode in MODES:
            path = out / f"{view}-{mode}.png"
            header = path.read_bytes()[:24]
            require(header[:16] == b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR"
                    and struct.unpack(">II", header[16:24]) == (512,512), "Invalid PNG")
            images[path.name] = {"sha256": sha(path), "bytes": path.stat().st_size,
                                 "originalSha256": original["files"][path.name]["sha256"]}
    return images


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--head", required=True)
    parser.add_argument("--artifact", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    import bpy
    import numpy as np
    sys.path.insert(0, str(PROJECT.parents[1] / "3d-factory/producer"))
    import blender_io
    require(tuple(bpy.app.version) == (4,5,14), "Unexpected Blender version")
    require(subprocess.check_output(["git","-C",str(REPO),"rev-parse","HEAD"], text=True).strip()
            == args.head, "Wrong checkout")
    root = args.artifact.resolve() / "combined"
    master, glb = root / REVISION / "master.blend", root / REVISION / "model.glb"
    report = root / "assembly.json"
    require(sha(master) == MASTER_SHA and sha(glb) == GLB_SHA and sha(report) == ASSEMBLY_SHA,
            "Original combined asset mismatch")
    assembly = json.loads(report.read_text())
    require(assembly["head"] == SOURCE_HEAD, "Wrong assembly head")
    out = args.out.resolve()
    require(not out.is_relative_to(REPO), "External output required")
    out.mkdir(parents=True, exist_ok=False)
    next_master, next_glb = out/"master.blend", out/"model.glb"

    # Validate that the existing pinned exporter can reproduce the exact source
    # before saving only the material correction, not any review camera or pose.
    with tempfile.TemporaryDirectory() as work:
        work = Path(work)
        baseline = work/"baseline.glb"
        blender_io.reexport(master, baseline)
        require(sha(baseline) == GLB_SHA, "Original fresh re-export differs")
        receipts = [correct(bpy.data.materials[name]) for name in sorted(TARGETS)]
        require(bpy.ops.wm.save_as_mainfile(filepath=str(next_master), compress=False)
                == {"FINISHED"}, "Corrected master save failed")
        blender_io.reexport(next_master, next_glb)
        again = work/"repeat.glb"
        blender_io.reexport(next_master, again)
        require(sha(again) == sha(next_glb), "Corrected fresh re-export differs")

        def decode(left, right, channel):
            def image_pixels(item, index):
                mime, raw = item
                suffix = {"image/jpeg":".jpg", "image/png":".png"}[mime]
                path = work / (str(index)+suffix)
                path.write_bytes(raw)
                image = bpy.data.images.load(str(path), check_existing=False)
                try:
                    image.colorspace_settings.name = "Non-Color"
                    width, height = image.size
                    values = np.empty(len(image.pixels), np.float32)
                    image.pixels.foreach_get(values)
                    require(values.size == width*height*4, "Unexpected decoded image shape")
                    return (width, height), values.reshape(-1,4)[:,channel].copy()
                finally:
                    bpy.data.images.remove(image)
            dim1, l = image_pixels(left, 0)
            dim2, r = image_pixels(right, 1)
            require(dim1 == dim2 and np.isfinite(l).all() and np.isfinite(r).all(), "Map dimensions or pixels changed")
            return {"dimensions": list(dim1), "maxAbsolute": float(np.max(np.abs(l-r))),
                    "meanAbsolute": float(np.mean(np.abs(l-r))),
                    "sourceSha256": hashlib.sha256(left[1]).hexdigest(),
                    "candidateSha256": hashlib.sha256(right[1]).hexdigest()}
        audit = verify_export(glb, next_glb, decode)

    images = {name:render_pair(path, out/name, assembly["visualReview"])
              for name,path in (("baseline",master),("dielectric",next_master))}
    require(sha(master) == MASTER_SHA and sha(glb) == GLB_SHA, "Source bytes changed")
    (out/"review.json").write_text(json.dumps({
        "head":args.head, "sourceRun":52912673466, "sourceArtifact":18308906124,
        "sourceHead":SOURCE_HEAD, "sourceRevision":REVISION, "sourceMasterSha256":MASTER_SHA,
        "sourceGlbSha256":GLB_SHA, "candidateMasterSha256":sha(next_master),
        "candidateGlbSha256":sha(next_glb), "freshReexport":True,
        "graph":receipts, "export":audit, "images":images,
        "classification":"review-only offline source correction",
        "artisticAcceptance":False, "runtimeAcceptance":False
    }, indent=2, allow_nan=False)+"\n")


if __name__ == "__main__":
    main()
