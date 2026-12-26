"""Build a scene review from verified immutable runtime snapshots, never masters."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time

import runtime_preview as preview
from rigged_lifecycle import blender_run, candidate
from test_integrated_lifecycle import LocalGitAPI, SPECS, fixture
from visual_qa import png_parts

HERE = Path(__file__).resolve().parent
REQUIRED = {"polar-bear-cub", "arctic-fish", "ice-floe-a", "ice-floe-b", "iceberg", "snow", "ice", "water"}
EXPECTED_FRAMES = {"crouch", "launch", "airborne", "catch", "land"}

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
        else:
            revision, files = fixture(asset)
        receipt = api.install(files)
        require(receipt["revision"] == revision and not receipt["artisticAcceptance"], "Fixture identity mismatch")
        selection[asset] = revision
    return preview.GitSource(api.main(), repo), selection

def render(blender, source, selection, out, head, synthetic):
    started = time.monotonic()
    check_selection(selection)
    report, objects = preview.build(source, selection)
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
        row["collision"] = preview.parse(raw).get("collision")
        assets.append(row)
    out.mkdir(parents=True, exist_ok=False)
    with tempfile.TemporaryDirectory(prefix="arctic-scene-") as tmp:
        stage = Path(tmp)
        for obj, data in objects.items():
            require(preview.OBJECT.fullmatch(obj) and preview.sha(data)==Path(obj).stem, "Runtime object mismatch")
            p = stage / obj
            p.parent.mkdir(exist_ok=True)
            p.write_bytes(data)
        config = {"synthetic":synthetic,"assets":assets}
        (stage/"scene.json").write_bytes(preview.canonical(config))
        env = {k:v for k,v in os.environ.items() if k in {"PATH","LANG","LC_ALL","SYSTEMROOT"}}
        env["HOME"] = str(stage)
        env["BLENDER_USER_CONFIG"] = str(stage/"config")
        cmd = [str(blender),"--background","--factory-startup","--disable-autoexec","--python-exit-code","1",
               "--threads","4","--python",str(HERE/"scene_render.py"),"--",
               "--input",str(stage/"scene.json"),"--out",str(out/"frames")]
        subprocess.run(cmd,check=True,timeout=420,env=env)
        rendered = preview.parse((out/"frames"/"render.json").read_bytes())
        require(rendered["synthetic"] is synthetic and rendered["artisticAcceptance"] is False
                and rendered["runtimeAcceptance"] is False,"Scene evidence identity mismatch")
        require({f["bearClip"] for f in rendered["frames"]} == EXPECTED_FRAMES
                and len(rendered["frames"])==len(EXPECTED_FRAMES),"Incomplete scene moments")
        files = [f for f in rendered["frames"]] + [rendered["materialSwatches"]]
        files += [f["collisionOverlay"] for f in rendered["frames"] if "collisionOverlay" in f]
        require(len(files)==7,"Missing material or collision evidence")
        for f in files:
            name=f["file"]
            require(preview.NAME.fullmatch(name) and name.endswith(".png"),"Unsafe evidence path")
            p=out/"frames"/name
            require(not p.is_symlink() and preview.sha(p.read_bytes())==f["sha256"],"Rendered evidence hash mismatch")
            png_parts(p)
        require(len({f["file"] for f in files})==len(files),"Duplicate evidence image")
    package = out / "runtime-preview.zip"
    checksum = preview.write_package(package,report,objects)
    require(preview.verify_package(package,checksum,source.head)==report,"Scene package verification mismatch")
    result={"version":1,"head":head,"inputCommit":source.head,"synthetic":synthetic,
            "assets":assets,"validatedDependencyClosure":report["assets"],"previewManifestSHA256":checksum,
            "previewPackageSHA256":preview.sha(package.read_bytes()),"previewPackageBytes":package.stat().st_size,
            "render":rendered,"elapsedSeconds":time.monotonic()-started,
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
    args=p.parse_args()
    source=preview.GitSource(args.head)
    require(not source.git("status","--porcelain","--untracked-files=no","--","games/arctic-leap/factory").strip(),"Modified Factory checkout")
    require(not args.out.resolve().is_relative_to(preview.ROOT),"Output must remain outside repository")
    if args.selection:
        require(args.selection.stat().st_size<=65536,"Selection byte limit")
        render(args.blender.resolve(),source,preview.parse(args.selection.read_bytes()),args.out.resolve(),args.head,False)
    else:
        for malformed in ({}, {k:"0"*64 for k in REQUIRED-{"water"}}, {k:"bad" for k in REQUIRED}):
            try:
                check_selection(malformed)
            except ValueError:
                pass
            else:
                raise ValueError("Malformed selection accepted")
        with tempfile.TemporaryDirectory() as tmp:
            source,selection=build_fixture(args.blender.resolve(),Path(tmp))
            render(args.blender.resolve(),source,selection,args.out.resolve(),args.head,True)

if __name__=="__main__":
    main()
