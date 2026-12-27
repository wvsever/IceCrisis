"""Orchestrate exact-head, bounded Blender evidence; standard library only."""
import argparse
import hashlib
import html
import json
import math
from pathlib import Path
import struct
import subprocess
import sys
import zlib
from contact_metrics import read_contacts
from anatomical_regions import read_anatomy

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = Path(__file__).with_name("visual_render.py")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def png_chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))


def png_parts(path):
    data = path.read_bytes()
    require(data[:8] == b"\x89PNG\r\n\x1a\n", "Invalid rendered PNG")
    offset, result = 8, []
    while offset < len(data):
        require(offset + 12 <= len(data), "Truncated PNG")
        length = struct.unpack_from(">I", data, offset)[0]
        kind = data[offset + 4:offset + 8]
        end = offset + 12 + length
        require(end <= len(data), "Truncated PNG chunk")
        content = data[offset + 8:end - 4]
        require(zlib.crc32(kind + content) == struct.unpack_from(">I", data, end - 4)[0],
                "PNG CRC mismatch")
        result.append((kind, content))
        offset = end
    require(result[0][0] == b"IHDR" and result[-1][0] == b"IEND", "Invalid PNG order")
    return result


def apng(paths, destination, delay_ms):
    require(len(paths) >= 2, "Animation requires at least two images")
    frames = [png_parts(p) for p in paths]
    header = frames[0][0][1]
    width, height = struct.unpack_from(">II", header)
    require(all(f[0][1] == header for f in frames), "APNG frame formats differ")
    result = bytearray(b"\x89PNG\r\n\x1a\n")
    result.extend(png_chunk(b"IHDR", header))
    for kind, data in frames[0][1:]:
        if kind == b"IDAT":
            break
        if kind not in {b"IEND", b"acTL", b"fcTL", b"fdAT"}:
            result.extend(png_chunk(kind, data))
    result.extend(png_chunk(b"acTL", struct.pack(">II", len(frames), 0)))
    sequence = 0
    delay_ms = max(1, min(65535, round(delay_ms)))
    for i, frame in enumerate(frames):
        result.extend(png_chunk(b"fcTL", struct.pack(">IIIIIHHBB", sequence, width, height,
                                                    0, 0, delay_ms, 1000, 0, 0)))
        sequence += 1
        data_chunks = [data for kind, data in frame if kind == b"IDAT"]
        require(data_chunks, "PNG frame contains no image data")
        for data in data_chunks:
            if i == 0:
                result.extend(png_chunk(b"IDAT", data))
            else:
                result.extend(png_chunk(b"fdAT", struct.pack(">I", sequence) + data))
                sequence += 1
    result.extend(png_chunk(b"IEND", b""))
    destination.write_bytes(result)
    png_parts(destination)


def make_fixture(path):
    """Procedural skinned and textured tetrahedron, never candidate artwork."""
    payload = bytearray()
    views, accessors = [], []

    def add(values, code, typ, component, count, minimum=None, maximum=None):
        payload.extend(b"\0" * ((-len(payload)) % 4))
        start = len(payload)
        payload.extend(struct.pack("<" + code * len(values), *values))
        views.append({"buffer": 0, "byteOffset": start, "byteLength": len(payload) - start})
        item = {"bufferView": len(views) - 1, "componentType": component, "count": count, "type": typ}
        if minimum is not None:
            item.update(min=minimum, max=maximum)
        accessors.append(item)
        return len(accessors) - 1

    position = add([-1, -.5, -1, 1, -.5, -1, 0, -.5, 1, 0, .5, 0],
                   "f", "VEC3", 5126, 4, [-1, -.5, -1], [1, .5, 1])
    indices = add([0, 2, 1, 0, 1, 3, 1, 2, 3, 2, 0, 3], "H", "SCALAR", 5123, 12)
    uv = add([0, 0, 1, 0, .5, 1, .5, .5], "f", "VEC2", 5126, 4)
    joints = add([0, 0, 0, 0] * 3 + [1, 0, 0, 0], "B", "VEC4", 5121, 4)
    weights = add([1, 0, 0, 0] * 4, "f", "VEC4", 5126, 4)
    identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
    inverse_tip = identity.copy()
    inverse_tip[13] = -.5
    inverse = add(identity + inverse_tip, "f", "MAT4", 5126, 2)
    time = add([0, .5, 1], "f", "SCALAR", 5126, 3, [0], [1])
    motion = add([0, .5, 0, .25, 1, 0, 0, .5, 0], "f", "VEC3", 5126, 3)
    # Rotation about the tip's local Y axis: endpoints alone cannot measure twist.
    twist = add([0,0,0,1, 0,math.sqrt(.5),0,math.sqrt(.5), 0,0,0,1], "f", "VEC4", 5126, 3)
    # An embedded asymmetric RGB checker verifies actual texture decoding.
    pixels = bytes([0, 230, 70, 30, 20, 90, 230, 0, 30, 200, 80, 240, 230, 40])
    image = (b"\x89PNG\r\n\x1a\n" +
             png_chunk(b"IHDR", struct.pack(">IIBBBBB", 2, 2, 8, 2, 0, 0, 0)) +
             png_chunk(b"IDAT", zlib.compress(pixels)) + png_chunk(b"IEND", b""))
    payload.extend(b"\0" * ((-len(payload)) % 4))
    views.append({"buffer": 0, "byteOffset": len(payload), "byteLength": len(image)})
    payload.extend(image)
    doc = {"asset": {"version": "2.0", "generator": "PROCEDURAL QA FIXTURE — NOT ARTWORK"},
           "extras": {"arcticLeapAnatomy": {"version":1,
               "jointRegions":{"fixture-root":"fixture-base","fixture-tip":"fixture-tip"},
               "declaredOverlapPairs":[["fixture-base","fixture-tip"]]}},
           "buffers": [{"byteLength": len(payload)}], "bufferViews": views, "accessors": accessors,
           "images": [{"bufferView": len(views)-1, "mimeType": "image/png", "name": "fixture-checker"}],
           "textures": [{"source": 0}],
           "materials": [{"pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 0, "roughnessFactor": .7}}],
           "meshes": [{"primitives": [{"attributes": {"POSITION": position, "TEXCOORD_0": uv,
               "JOINTS_0": joints, "WEIGHTS_0": weights}, "indices": indices, "material": 0}]}],
           "nodes": [{"mesh": 0, "skin": 0, "name": "fixture"},
                     {"name": "fixture-root", "children": [2]},
                     {"name": "fixture-tip", "translation": [0, .5, 0]}],
           "skins": [{"joints": [1, 2], "skeleton": 1, "inverseBindMatrices": inverse}],
           "scenes": [{"nodes": [0, 1]}], "scene": 0,
           "animations": [{"name": "fixture-motion", "samplers": [{"input": time, "output": motion}, {"input": time, "output": twist}],
                           "channels": [{"sampler": 0, "target": {"node": 2, "path": "translation"}},
                                        {"sampler": 1, "target": {"node": 2, "path": "rotation"}}],
                           "extras": {"arcticLeapContacts": [
                               {"joint": "fixture-root", "intervals": [[0, 1]]},
                               {"joint": "fixture-tip", "intervals": [[0, 1]]}]}}]}
    data = json.dumps(doc, separators=(",", ":")).encode()
    data += b" " * ((-len(data)) % 4)
    payload.extend(b"\0" * ((-len(payload)) % 4))
    path.write_bytes(b"glTF" + struct.pack("<II", 2, 28 + len(data) + len(payload))
                     + struct.pack("<I4s", len(data), b"JSON") + data
                     + struct.pack("<I4s", len(payload), b"BIN\0") + payload)


def verify_imported_scale(dimensions, bounds):
    require(isinstance(bounds,list) and len(bounds)==2 and all(isinstance(v,list) and len(v)==3 for v in bounds),
            "Missing imported bind/rest scale evidence")
    expected = [dimensions[0], dimensions[2], dimensions[1]]
    measured = [bounds[1][k]-bounds[0][k] for k in range(3)]
    require(all(math.isfinite(a) and math.isfinite(b) and a>0 and b>0 and abs(a-b)<=max(.0001,.01*a)
                for a,b in zip(expected,measured)),
            "Imported bind/rest dimensions disagree with canonical dimensions: "+str(expected)+" vs "+str(measured))
    return {"expectedBlenderMetres":expected,"measuredBlenderMetres":measured,"status":"passed"}

def run_model(blender, glb, sha, descriptor, out, fixture=False):
    require(glb.is_file() and not glb.is_symlink() and digest(glb) == sha, "GLB digest mismatch")
    descriptor=dict(descriptor,contacts=read_contacts(glb,descriptor["clips"],descriptor["origin"],fixture),
                    anatomy=read_anatomy(glb))
    descriptor_path = out.parent / (out.name + ".input.json")
    descriptor_path.write_text(json.dumps(descriptor))
    cmd = [str(blender), "--background", "--factory-startup", "--disable-autoexec",
           "--python-exit-code", "1", "--threads", "4", "--python", str(SCRIPT), "--",
           "--glb", str(glb), "--sha256", sha, "--descriptor", str(descriptor_path), "--out", str(out)]
    if fixture:
        cmd.append("--fixture")
    subprocess.run(cmd, check=True, timeout=600)
    result = json.loads((out / "render.json").read_text())
    require(result["runtimeSHA256"] == sha and result["fixture"] == fixture, "Render identity mismatch")
    require(result["artisticAcceptance"] is False and result["runtimeAcceptance"] is False,
            "Renderer must never accept artwork")
    result["scaleVerification"] = verify_imported_scale(descriptor["dimensions"],result["bindBoundsBlenderCoordinates"])
    require(result["importedMeshObjects"], "No authored mesh evidence")
    for item in result["images"]:
        path = (out / item).resolve()
        require(path.is_relative_to(out.resolve()), "Unexpected render path")
        png_parts(path)
    turns = sorted((out / "turntable").glob("*.png"))
    require(len(turns) == (3 if fixture else 8), "Incomplete turntable")
    apng(turns, out / "turntable.png", 180)
    require(set(c["name"] for c in result["clips"]) == set(descriptor["clips"]),
            "Incomplete animation evidence")
    for i, clip in enumerate(result["clips"]):
        frames = [out / f["image"] for f in clip["frames"]]
        require(len(frames) == (13 if fixture else 8), "Incomplete clip frames")
        apng(frames, out / "animations" / ("%03d.png" % i),
             clip["duration"] * 1000 / (len(frames) - 1))
        clip["preview"] = "animations/%03d.png" % i
    result["evidenceSHA256"] = {str(f.relative_to(out)): digest(f)
                               for f in sorted(out.rglob("*.png"))}
    render_path = out / "render.json"
    render_path.write_text(json.dumps(result, indent=2, allow_nan=False))
    result["lightingResponse"] = json.loads(subprocess.check_output(
        ["node", str(SCRIPT.with_name("lighting_compare.cjs")), "response", str(out), digest(render_path)],
        text=True, timeout=60))
    render_path.write_text(json.dumps(result, indent=2, allow_nan=False))
    return result


def index_html(out, entries):
    esc = html.escape
    parts = ['<!doctype html><meta charset="utf-8"><title>Arctic Leap visual QA</title>',
             '<style>body{font:16px sans-serif;background:#e8eef3;color:#172532;margin:2em}'
             '.grid{display:flex;flex-wrap:wrap;gap:12px}figure{margin:0;width:260px}'
             'img{width:100%;height:auto}small{overflow-wrap:anywhere}</style>',
             '<h1>Arctic Leap — visual evidence only</h1>',
             '<p>No artistic or runtime approval. Procedural fixture is not artwork.</p>']
    for asset in sorted(set(e["id"] for e in entries)):
        revisions = [e for e in entries if e["id"] == asset]
        parts.append("<h2>" + esc(asset) + "</h2><p>Shared framing for revisions in this run.</p>")
        for view in ["front.png", "rear.png", "left.png", "right.png", "perspective.png",
                     "gameplay.png", "turntable.png", "topology.png", "collision.png", "skeleton.png",
                     "lighting/daylight.png", "lighting/neutral-left.png", "lighting/neutral-right.png"]:
            available = [e for e in revisions if (out / e["path"] / view).is_file()]
            if not available:
                continue
            parts.append("<h3>" + esc(view) + '</h3><div class="grid">')
            for entry in available:
                rel = entry["path"] + "/" + view
                parts.append('<figure><a href="' + esc(rel, quote=True) + '"><img src="' +
                             esc(rel, quote=True) + '"></a><figcaption><small>' +
                             esc(entry["revision"]) + "</small></figcaption></figure>")
            parts.append("</div>")
        for entry in revisions:
            parts.append("<h3>Animations and textures — " + esc(entry["revision"][:12]) + '</h3><div class="grid">')
            for item in entry["render"]["clips"] + entry["render"]["textures"]:
                rel = entry["path"] + "/" + item.get("preview", item.get("path", ""))
                parts.append('<figure><a href="' + esc(rel, quote=True) + '"><img src="' +
                             esc(rel, quote=True) + '"></a><figcaption>' + esc(item["name"]) +
                             "</figcaption></figure>")
            parts.append("</div>")
    (out / "index.html").write_text("\n".join(parts))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--blender", type=Path, required=True)
    parser.add_argument("--structural", type=Path, required=True)
    parser.add_argument("--head", required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=False)
    report = json.loads(args.structural.read_text())
    actual = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    require(report["head"] == args.head == actual and not report["findings"],
            "Structural report does not authorize preview of this exact head")
    candidates = [c for c in report["validated"] if c.get("kind", "model") == "model"]
    nonmodels = [c["id"] + ":" + c["revision"] for c in report["validated"] if c.get("kind", "model") != "model"]
    require(len(candidates) <= 4, "Visual batch exceeds four models; split candidate PR")
    estimated = sum(20 + 8 * len(c["metrics"]["clips"]) for c in candidates)
    require(estimated <= 240, "Visual batch exceeds 240 render frames; split candidate PR")
    require(sum(math.ceil(d * 24) + 1 for c in candidates for d in c["metrics"]["clips"].values()) <= 6000,
            "Visual batch exceeds 6000 motion samples; split candidate PR")
    manifest = json.loads((ROOT / "factory" / "manifest.json").read_text())
    specs = {a["id"]: a for a in manifest["assets"]}
    extents = {}
    for c in candidates:
        extents[c["id"]] = max(extents.get(c["id"], 0), *c["metrics"]["dimensions"])
    entries = []
    fixture_glb = args.out / "procedural-fixture.glb"
    make_fixture(fixture_glb)
    fixture = {"origin": "center", "dimensions": [2, 1, 2], "frameExtent": 2,
               "clips": {"fixture-motion": 1}, "collision": {"type": "box", "center": [0, 0, 0], "size": [2, 1, 2]}}
    subprocess.run(["node", "--test", str(SCRIPT.with_name("lighting_compare.test.cjs"))], check=True, timeout=60)
    result = run_model(args.blender, fixture_glb, digest(fixture_glb), fixture, args.out / "fixture", True)
    require(result["lightingResponse"]["status"] == "measured-full-frame-rgb"
            and all(c["changedPixels"]>0 for c in result["lightingResponse"]["comparisons"])
            and result["lightingResponse"]["leftRight"]["changedPixels"]>0,
            "Actual imported lighting fixture failed controlled response checks")
    anatomical=result["initialGeometricCrossings"]
    require(anatomical["anatomicalRegionExtraction"]["status"]=="measured-skin-influence-proxy"
            and anatomical["anatomicalRegionPairs"]["triangleCoverage"]=={"mapped":1,"mixed":3,"unmapped":0},
            "Imported skin fixture failed authored region attribution")
    require(result["rigs"] >= 1 and len(result["textures"]) >= 1,
            "Fixture must import skeletal rig and embedded texture")
    require(len(result["importedMeshObjects"]) == 1 and len(result["excludedBoneDisplayHelpers"]) >= 1,
            "Fixture did not distinguish authored mesh from bone display helper")
    try:
        verify_imported_scale([2,1,2],[[-1,-1,-1],[1,1,1]])
    except ValueError:
        pass
    else:
        raise ValueError("Wrong vertical scale fixture was accepted")
    motion = result["clips"][0]
    require(motion["sampleMetrics"]["maxVertexExcursionMetres"] > .05 and motion["sampleMetrics"]["maxVertexStepMetres"] > .001,
            "Fixture skin animation did not move evaluated vertices")
    require(motion["sampleMetrics"]["loopVertexDeltaMetres"] < .001,
            "Fixture skin animation failed to return to its initial vertex pose")
    require(motion["frames"][6]["bones"] != motion["frames"][0]["bones"],
            "Fixture joint did not move")
    require(motion["sampleMetrics"]["sampleCount"] >= 24 and motion["sampleMetrics"]["maxBoneEndpointStepMetres"] > 0,
            "Continuous motion sampling did not exercise the rig")
    angular = motion["sampleMetrics"]["evaluatedJointMotion"]
    require(angular["status"] == "measured-scope-only"
            and abs(angular["maxJointExcursionRadians"] - math.pi/2) < .02
            and angular["witnesses"]["maxJointExcursionRadians"]["bone"] == "fixture-tip"
            and angular["loopJointOrientationDeltaRadians"] < .001
            and angular["loopJointAngularVelocityDeltaRadiansPerSecond"] > 1,
            "Imported twist fixture failed angular excursion or loop-velocity checks")
    surface_motion = motion["sampleMetrics"]["evaluatedSurfaceMotion"]
    require(surface_motion["status"] == "measured-preview-poses-only"
            and surface_motion["maxCornerNormalStepRadians"] > .01
            and surface_motion["loopCornerNormalDeltaRadians"] < .001,
            "Imported skin fixture failed corner-normal motion checks")
    require(all(f["evaluatedSurface"]["status"]=="measured-scope-only"
                and any(o["tangentStatus"]=="measured-recomputed-active-uv"
                        for o in f["evaluatedSurface"]["objects"])
                for f in motion["frames"]),
            "Imported skin fixture did not measure evaluated UV tangents at each preview pose")
    dense=motion["sampleMetrics"]["denseEvaluatedSurfaceMotion"]
    require(dense["status"]=="measured-native-cadence-object-local"
            and dense["tangentStatus"]=="measured-recomputed-fixed-active-uv"
            and dense["sampleCount"]==motion["sampleMetrics"]["sampleCount"]
            and dense["maxima"]["normalStepRadians"]["value"]>0
            and dense["maxima"]["tangentStepRadians"]["value"]>0
            and dense["maxima"]["loopNormalDeltaRadians"]["value"]<.001
            and dense["maxima"]["loopTangentDeltaRadians"]["value"]<.001,
            "Imported skin fixture failed dense normal/tangent continuity")
    contacts=motion["sampleMetrics"]["footContacts"]
    require(motion["sampleMetrics"]["footContactStatus"]=="measured-authored-markers",
            "Fixture contact intervals not measured")
    by_joint={r["joint"]:r for r in contacts}
    require(by_joint["fixture-root"]["maxHorizontalExcursionMetres"]<.001
            and by_joint["fixture-root"]["maxAbsoluteHeightMetres"]<.001
            and by_joint["fixture-tip"]["maxHorizontalExcursionMetres"]>.1
            and by_joint["fixture-tip"]["maxHeightAboveGroundMetres"]>.5,
            "Fixture failed to distinguish planted contact from sliding/lifting")
    entries.append({"id": "PROCEDURAL QA FIXTURE — NOT ARTWORK", "revision": "fixture",
                    "path": "fixture", "render": result})
    fixture_glb.unlink()
    for c in candidates:
        spec = specs[c["id"]]
        revision = c["revision"]
        folder = ROOT / "candidates" / spec["category"] / c["id"] / revision
        meta = json.loads((folder / "candidate.json").read_text())
        require(meta["id"] == c["id"] and meta["revision"] == revision, "Candidate identity mismatch")
        glb = folder / meta["runtime"]["path"]
        descriptor = {"origin": meta["origin"], "dimensions": c["metrics"]["dimensions"],
                      "frameExtent": extents[c["id"]], "clips": c["metrics"]["clips"],
                      "collision": meta["collision"]}
        relative = c["id"] + "/" + revision
        output = args.out / relative
        output.parent.mkdir(exist_ok=True)
        result = run_model(args.blender, glb, meta["runtime"]["sha256"], descriptor, output)
        entries.append({"id": c["id"], "revision": revision, "path": relative, "render": result})
    index_html(args.out, entries)
    # Separate evidence route for structurally validated non-model runtime
    # bytes; the Blender worker still never opens these as model assets.
    subprocess.run(["node", "--test", str(SCRIPT.with_name("nonmodel_review.test.cjs"))],
                   check=True, timeout=60)
    nonmodel_out = args.out / "nonmodel"
    subprocess.run(["node", str(SCRIPT.with_name("nonmodel_review.cjs")),
                    str(args.structural), actual, str(nonmodel_out)],
                   check=True, timeout=180)
    nonmodel_report = json.loads((nonmodel_out / "review.json").read_text())
    require(nonmodel_report["head"] == actual and
            nonmodel_report["artisticAcceptance"] is False and
            nonmodel_report["runtimeAcceptance"] is False,
            "Non-model evidence identity or acceptance mismatch")
    with (args.out / "index.html").open("a") as f:
        f.write('<p><a href="nonmodel/index.html">Non-model review evidence</a></p>')
    summary = {"head": actual, "fixturePassed": True, "productionRevisionsRendered": len(candidates),
               "nonModelRevisionsNotRendered": nonmodels,
               "nonModelReviewEvidence": {"path": "nonmodel/review.json",
                                          "sha256": digest(nonmodel_out / "review.json"),
                                          "revisionCount": len(nonmodel_report["revisions"])},
               "revisions": entries, "artisticAcceptance": False, "runtimeAcceptance": False}
    (args.out / "visual-summary.json").write_text(json.dumps(summary, indent=2, allow_nan=False))
    import os
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as f:
            f.write("# Arctic Leap visual QA\n\nHead: " + actual +
                    "\n\nProcedural fixture: PASS\n\nProduction revisions rendered: " +
                    str(len(candidates)) + "\n\nArtistic/runtime acceptance: NOT GRANTED\n")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.SubprocessError) as e:
        print("::error::" + str(e).replace("%", "%25").replace("\n", "%0A").replace("\r", "%0D"), file=sys.stderr)
        raise
