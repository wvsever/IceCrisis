"""Build a scene review from verified immutable runtime snapshots, never masters."""
import argparse
import json
import math
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

sys.path.append(str(Path(__file__).resolve().parent / "release"))  # dormant release code
from factory_paths import FACTORY_PATH
import runtime_preview as preview
from rigged_lifecycle import blender_run, candidate
from test_integrated_lifecycle import LocalGitAPI, SPECS, fixture
from visual_qa import png_parts
from scene_scale import require_scale
from scene_render_profile import profile, validate_profile, validate_png_header
from scene_render_shards import load_shard, merge as merge_render_shards
from scene_visibility import validate_visibility
from scene_water import validate_water, water_events
from scene_catch_motion import validate_dense
from scene_landmarks import BEAR, FISH
from scene_blend import validate_blends, render_timeout_seconds
from scene_landmarks import fixture_mapping, validate_mapping, validate_evidence
from scene_capture import SAMPLES as CAPTURE_SAMPLES, validate_capture
from scene_contacts import validate_contacts
from scene_sequence import plan, validate_schedule, validate_boundaries
from scene_effects import EFFECTS, CONTROL_SAMPLE, atlas, schedule, uv_rect
from scene_effect_fixture import effect_fixture

HERE = Path(__file__).resolve().parent
REQUIRED = {"polar-bear-cub", "arctic-fish", "ice-floe-a", "ice-floe-b", "iceberg", "snow", "ice", "water"} | set(EFFECTS)

def require(ok, message):
    if not ok:
        raise ValueError(message)

def check_selection(selection):
    require(isinstance(selection, dict) and REQUIRED <= set(selection), "Missing explicit required scene revisions")
    require(set(selection) <= set(SPECS), "Unknown selected scene asset")
    require(all(isinstance(v,str) and preview.HEX.fullmatch(v) for v in selection.values()), "Invalid scene revision")

def build_fixture(blender, folder):
    repo = folder / "isolated-git"
    repo.mkdir()
    api = LocalGitAPI(repo)
    selection = {}
    for asset in sorted(REQUIRED):
        if SPECS[asset]["kind"] == "model" and SPECS[asset]["rig"]:
            out = folder / asset
            out.mkdir()
            blender_run(blender, asset, out, "build")
            blender_run(blender, asset, out, "reopen")
            m, files = candidate(asset, out)
            revision = m["revision"]
        elif asset in EFFECTS:
            revision, files = effect_fixture(asset)
        else:
            revision, files = fixture(asset)
        receipt = api.install(files)
        require(receipt["revision"] == revision and not receipt["artisticAcceptance"], "Fixture identity mismatch")
        selection[asset] = revision
    return preview.GitSource(api.main(), repo), selection

def render(blender, source, selection, out, head, synthetic, landmark_mapping=None, *, render_profile=None, render_shard=None, shard_folders=None):
    started = time.monotonic()
    render_profile = render_profile if render_profile is not None else ("synthetic" if synthetic else "full-review")
    expected_profile = profile(render_profile, synthetic)
    require(not (render_shard is not None and shard_folders is not None), "Conflicting scene shard modes")
    require((render_shard is None and shard_folders is None) or (not synthetic and landmark_mapping is None),
            "Scene shards require unmapped producer evidence")
    check_selection(selection)
    metrics = {}
    def capture(files, descriptor, spec):
        # Same canonical validator and isolated exact-byte snapshot as
        # runtime_preview.validate_snapshot; retain the validated model dimensions.
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp) / descriptor["revision"]
            folder.mkdir()
            for name, data in files.items():
                (folder / name).write_bytes(data)
            env = {k:v for k,v in os.environ.items() if k in {"PATH","SYSTEMROOT","LANG","LC_ALL"}}
            raw = subprocess.check_output(["node","--max-old-space-size=768","-e",
                "require('./validate.cjs').validateCandidate(process.argv[1],JSON.parse(process.argv[2])).then(r=>console.log(JSON.stringify(r))).catch(e=>{console.error(e.message);process.exitCode=1;})",
                str(folder),json.dumps(spec)],cwd=HERE,env=env,timeout=120)
            result = preview.parse(raw)
        require(result["id"] == descriptor["id"] and result["revision"] == descriptor["revision"],
                "Canonical validator identity mismatch")
        if spec["kind"] == "model":
            metrics[descriptor["id"]] = result["metrics"]["dimensions"]
        elif spec["kind"] == "effect":
            metrics[descriptor["id"]] = result["metrics"]["sheet"]["runtime"]
    report, objects = preview.build(source, selection, validate=capture)
    rows = {r["id"]: r for r in report["assets"]}
    require(REQUIRED <= set(rows), "Required scene assets not verified")
    # Read only exact descriptor bytes for collision metadata; runtime package
    # already independently validates the selected dependency closure.
    descriptors = preview.GitSource(source.head, source.root)
    assets = []
    for k in sorted(REQUIRED):
        row = dict(rows[k])
        p = preview.PREFIX + row["category"] + "/" + k + "/" + row["revision"] + "/candidate.json"
        entries = descriptors.entries(p)
        require(set(entries) == {p}, "Missing scene descriptor")
        raw = descriptors.blob(entries[p], 65536)
        require(preview.sha(raw) == row["descriptorSHA256"], "Scene descriptor changed")
        meta=preview.parse(raw)
        row["collision"] = meta.get("collision")
        if row["kind"]=="effect":
            row["layout"]=meta["layout"]
            m=metrics[k]
            row["atlasDimensions"]=[m["width"],m["height"]]
            atlas(row["layout"],*row["atlasDimensions"])
        if row["kind"] == "model":
            row["canonicalDimensionsMetres"] = metrics[k]
        assets.append(row)
    if synthetic:
        require(landmark_mapping is None,"External mapping not allowed in synthetic fixture")
        landmark_mapping=fixture_mapping(assets)
    validate_mapping(landmark_mapping,assets)
    out.mkdir(parents=True, exist_ok=False)
    with tempfile.TemporaryDirectory(prefix="arctic-scene-") as tmp:
        stage = Path(tmp)
        for obj, data in objects.items():
            require(preview.OBJECT.fullmatch(obj) and preview.sha(data)==Path(obj).stem, "Runtime object mismatch")
            p = stage / obj
            p.parent.mkdir(exist_ok=True)
            p.write_bytes(data)
        config = {"synthetic":synthetic,"assets":assets,"landmarkMapping":landmark_mapping,"renderProfile":render_profile}
        (stage/"scene.json").write_bytes(preview.canonical(config))
        env = {k:v for k,v in os.environ.items() if k in {"PATH","LANG","LC_ALL","SYSTEMROOT"}}
        env["HOME"] = str(stage)
        env["BLENDER_USER_CONFIG"] = str(stage/"config")
        cmd = [str(blender),"--background","--factory-startup","--disable-autoexec","--python-exit-code","1",
               "--threads","4","--python",str(HERE/"scene_render.py"),"--",
               "--input",str(stage/"scene.json"),"--out",str(out/"frames")]
        worker_timeout=render_timeout_seconds(synthetic,landmark_mapping is not None)
        print(f"Scene worker hard timeout: {worker_timeout}s (synthetic={synthetic}, mapped={landmark_mapping is not None})",flush=True)
        input_digest = preview.sha((stage/"scene.json").read_bytes())
        if shard_folders is not None:
            merge_render_shards(shard_folders, out/"frames", input_digest, expected_profile)
        else:
            if render_shard is not None:
                cmd.extend(["--render-shard", str(render_shard)])
            subprocess.run(cmd,check=True,timeout=worker_timeout,env=env)
        if render_shard is not None:
            load_shard(out/"frames", render_shard, input_digest, expected_profile)
            return {"sceneInputSHA256": input_digest, "renderProfile": expected_profile}
        rendered = preview.parse((out/"frames"/"render.json").read_bytes())
        require(rendered["synthetic"] is synthetic and rendered["artisticAcceptance"] is False
                and rendered["runtimeAcceptance"] is False,"Scene evidence identity mismatch")
        require(rendered["sceneInputSHA256"]==preview.sha((stage/"scene.json").read_bytes()),"Scene input digest mismatch")
        validate_profile(rendered["renderProfile"], expected_profile)
        require(set(rendered["restDimensionsMetres"]) == {k for k in REQUIRED if SPECS[k]["kind"] == "model"},
                "Incomplete imported dimension evidence")
        for k, dimensions in rendered["restDimensionsMetres"].items():
            require_scale(metrics[k], dimensions)
        dims=rendered["restDimensionsMetres"]
        expected=plan(dims["ice-floe-a"][0]/2+dims["ice-floe-b"][0]/2+.8,
                      dims["ice-floe-b"][0],dims["polar-bear-cub"][0])
        validate_schedule(rendered["frames"],expected)
        validate_dense(rendered["catchMotion"],rendered["frames"],landmark_mapping is not None)
        validate_boundaries(rendered["frames"],rendered["sequenceBoundaryDiagnostics"])
        validate_blends(rendered["blendReviews"],rendered["frames"])
        for blend in rendered["blendReviews"]:
            validate_visibility(blend["visibilityDiagnostics"],camera=blend["cameraLocationMetres"])
            validate_water(blend["waterDiagnostics"],blend)
        for frame in rendered["frames"]:
            validate_contacts(frame["sampledSurfaceDiagnostics"])
            validate_water(frame["waterDiagnostics"],frame)
            contact=frame["sampledSurfaceDiagnostics"]
            validate_visibility(frame["visibilityDiagnostics"],
                {BEAR:contact["bearToFish"]["sampleCount"],FISH:contact["fishToBear"]["sampleCount"]},
                camera=frame["framing"]["cameraLocationMetres"])
            validate_evidence(frame["landmarkDiagnostics"],landmark_mapping,synthetic)
            validate_capture(frame,landmark_mapping is not None)
        require(rendered["waterPlaneMetres"]==0. and
                rendered["waterTransitions"]==water_events(rendered["frames"]),"Water transition evidence mismatch")
        setup=rendered["surfaceSetupSeconds"]
        require(type(setup) in (int,float) and math.isfinite(setup) and setup>=0,
                "Invalid surface setup cost")
        seconds=rendered["transitionDiagnosticSeconds"]
        require(type(seconds) in (float,int) and math.isfinite(seconds) and seconds>=0,
                "Invalid transition diagnostic cost")
        require(rendered["peakProcessRSSBytes"]>0,"Missing resource measurement")
        files = [f for f in rendered["frames"]] + [rendered["materialSwatches"]]
        files += [f["collisionOverlay"] for f in rendered["frames"] if "collisionOverlay" in f]
        effect_rows={r["id"]:r for r in assets if r["kind"]=="effect"}
        layouts={k:r["layout"] for k,r in effect_rows.items()}
        for frame,sample in zip(rendered["frames"],expected):
            wanted=[]
            for e in schedule(sample,layouts):
                a=effect_rows[e["asset"]]
                wanted.append(dict(e,revision=a["revision"],runtimeSHA256=a["runtime"][0]["sha256"],
                                   uvRect=uv_rect(a["layout"],*a["atlasDimensions"],e["frame"])))
            require(frame["effects"]==wanted,"Effect placement or atlas identity mismatch")
        control=next(f for f in rendered["frames"] if f["name"]==CONTROL_SAMPLE)
        controls=control["effectControls"]
        require(set(controls)==set(EFFECTS),"Missing per-effect control")
        for k in EFFECTS:
            require(controls[k]["file"]==CONTROL_SAMPLE+"-without-"+k+".png","Effect control identity mismatch")
            files.append(controls[k])
        captures=[f["captureReview"] for f in rendered["frames"] if "captureReview" in f]
        require(len(captures)==(len(CAPTURE_SAMPLES) if landmark_mapping is not None else 0),
                "Missing or unexpected capture views")
        files.extend(captures)
        files.extend(rendered["blendReviews"])
        require(len(files)==44+len(captures),"Missing material, collision, effect, capture or blend evidence")
        for f in files:
            name=f["file"]
            require(preview.NAME.fullmatch(name) and name.endswith(".png"),"Unsafe evidence path")
            p=out/"frames"/name
            require(not p.is_symlink() and preview.sha(p.read_bytes())==f["sha256"],"Rendered evidence hash mismatch")
            validate_png_header(png_parts(p)[0][1], expected_profile)
        require(len({f["file"] for f in files})==len(files),"Duplicate evidence image")
        comparisons=preview.parse(subprocess.check_output(["node","--max-old-space-size=256",
            str(HERE/"scene_compare_pixels.cjs"),str(out/"frames"/control["file"]),
            *[str(out/"frames"/controls[k]["file"]) for k in EFFECTS]],cwd=HERE,env=env,timeout=30))
        require(len(comparisons)==len(EFFECTS),"Missing pixel comparisons")
        rendered["effectControlPixelDifferences"]=dict(zip(EFFECTS,comparisons))
        if synthetic:
            require(all(v["changedPixels"]>0 for v in comparisons),"Synthetic effect control produced no decoded pixel difference")
    package = out / "runtime-preview.zip"
    checksum = preview.write_package(package,report,objects)
    require(preview.verify_package(package,checksum,source.head)==report,"Scene package verification mismatch")
    result={"version":12,"renderProfile":expected_profile,"workerTimeoutSeconds":worker_timeout,"landmarkMapping":landmark_mapping,
            "landmarkMappingSHA256":preview.sha(preview.canonical(landmark_mapping)),"head":head,"inputCommit":source.head,"synthetic":synthetic,
            "assets":assets,"validatedDependencyClosure":report["assets"],"previewManifestSHA256":checksum,
            "previewPackageSHA256":preview.sha(package.read_bytes()),"previewPackageBytes":package.stat().st_size,
            "render":rendered,"evidenceImages":len(files),"elapsedSeconds":time.monotonic()-started,
            "artisticAcceptance":False,"runtimeAcceptance":False,"releaseReady":False}
    (out/"scene-review.json").write_bytes(preview.canonical(result))
    print(json.dumps({"head":head,"synthetic":synthetic,"sceneRevisions":len(assets),"evidenceImages":len(files),
                      "previewPackageBytes":result["previewPackageBytes"],"elapsedSeconds":result["elapsedSeconds"],
                      "restDimensionsMetres":rendered["restDimensionsMetres"],"releaseReady":False},indent=2))
    return result

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--blender",type=Path,required=True)
    p.add_argument("--head",required=True)
    p.add_argument("--out",type=Path,required=True)
    p.add_argument("--selection",type=Path)
    p.add_argument("--landmarks",type=Path,help="Explicit runtime-bound reviewer mapping JSON")
    args=p.parse_args()
    source=preview.GitSource(args.head)
    require(not source.git("status","--porcelain","--untracked-files=no","--",FACTORY_PATH).strip(),"Modified Factory checkout")
    require(not args.out.resolve().is_relative_to(preview.ROOT),"Output must remain outside repository")
    if args.selection:
        require(args.selection.stat().st_size<=65536,"Selection byte limit")
        mapping=None
        if args.landmarks:
            require(args.landmarks.stat().st_size<=65536,"Landmark mapping byte limit")
            mapping=preview.parse(args.landmarks.read_bytes())
            require(mapping is not None,"Explicit mapping cannot be null")
        render(args.blender.resolve(),source,preview.parse(args.selection.read_bytes()),args.out.resolve(),args.head,False,mapping)
    else:
        require(args.landmarks is None,"Landmark mapping requires explicit production selection")
        for malformed in ({}, {k:"0"*64 for k in REQUIRED-{"water"}}, {k:"bad" for k in REQUIRED}):
            try:
                check_selection(malformed)
            except ValueError:
                pass
            else:
                raise ValueError("Malformed selection accepted")
        require_scale([.2,.2,.6],[.2,.6,.2])
        try:
            require_scale([.2,.2,.6],[1.9,2,2])
        except ValueError:
            pass
        else:
            raise ValueError("Wrong imported fish scale accepted")
        with tempfile.TemporaryDirectory() as tmp:
            source,selection=build_fixture(args.blender.resolve(),Path(tmp))
            render(args.blender.resolve(),source,selection,args.out.resolve(),args.head,True)

if __name__=="__main__":
    main()
