"""Run produced drafts through the existing publication, source and scene gates in isolation.

Uses a temporary local Git repository; nothing reaches GitHub, candidates/ or assets/.
"""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile

sys.path.append(str(Path(__file__).resolve().parent / "release"))  # dormant release code
import runtime_preview as preview
import scene_preview
import source_verify
from scene_render_shards import SHARD_COUNT
from test_integrated_lifecycle import LocalGitAPI, SPECS


def require(ok, message):
    if not ok:
        raise ValueError(message)


def load(out):
    """Read every produced candidate; the publication core re-validates the bytes."""
    raw = (out / "production.json").read_bytes()
    report = json.loads(raw)
    require(not report["failures"], "Production has failures")
    if report["notProduced"]:
        print("Partial set; not reviewed: " + ", ".join(report["notProduced"]))
    rows = {}
    for row in report["assets"]:
        folder = out / row["path"]
        require(folder.resolve().is_relative_to(out.resolve()), "Candidate path escapes the output folder")
        rows[row["id"]] = {p.name: p.read_bytes() for p in folder.iterdir()}
    return report, rows, hashlib.sha256(raw).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--produced", type=Path, required=True, help="Output folder of produce.py")
    parser.add_argument("--blender", type=Path)
    parser.add_argument("--head", required=True, help="Exact factory commit")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--source", action="store_true", help="Verify masters in the bubblewrap sandbox")
    parser.add_argument("--scene", action="store_true", help="Render the integrated scene")
    parser.add_argument("--render-profile", choices=("full-review", "pr-regression"), default="full-review",
                        help="Explicit image resolution profile; no changes to scene diagnostics")
    parser.add_argument("--render-shard", type=int, choices=range(SHARD_COUNT))
    parser.add_argument("--merge-scene", type=Path, help="Root containing exact-head producer scene shard artifacts")
    args = parser.parse_args()
    require(not (args.render_shard is not None and args.merge_scene is not None), "Conflicting shard modes")
    require((args.render_shard is None and args.merge_scene is None) or (args.scene and not args.source),
            "Scene shards cannot be combined with source review")
    require(args.blender is not None or args.merge_scene is not None, "Blender required for worker execution")
    require(not args.out.resolve().is_relative_to(preview.ROOT), "Output must remain outside the repository")
    actual = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=preview.ROOT, text=True).strip()
    require(args.head == actual, "--head must be the exact checked-out commit")
    blender = args.blender.resolve() if args.blender is not None else None
    report, rows, report_digest = load(args.produced)
    args.out.mkdir(parents=True, exist_ok=True)
    result = {"head": args.head, "productionReportSHA256": report_digest, "notReviewed": report["notProduced"], "publishedInIsolation": [], "sourceVerified": [], "scene": None,
              "artisticAcceptance": False, "runtimeAcceptance": False, "releaseReady": False}
    with tempfile.TemporaryDirectory() as tmp:
        repo = Path(tmp) / "isolated-git"
        repo.mkdir()
        api = LocalGitAPI(repo)
        for asset, files in rows.items():
            receipt = api.install(files)
            require(receipt["revision"] == report["selection"][asset], "Isolated publication changed the revision")
            result["publishedInIsolation"].append(asset)
        if args.source:
            for asset, files in rows.items():
                if SPECS[asset]["kind"] == "model":
                    evidence = source_verify.verify(blender, SPECS[asset], json.loads(files["candidate.json"]), files)
                    require(evidence["exactReexport"], "Source verification incomplete")
                    result["sourceVerified"].append(asset)
        if args.scene:
            source = preview.GitSource(api.main(), repo)
            folders = None
            if args.merge_scene is not None:
                folders = []
                for i in range(SHARD_COUNT):
                    artifact = args.merge_scene / f"review-scene-{i}"
                    evidence = json.loads((artifact/"review.json").read_text())
                    require(evidence["head"] == args.head and evidence["productionReportSHA256"] == report_digest
                            and evidence["notReviewed"] == [] and evidence["publishedInIsolation"] == result["publishedInIsolation"]
                            and evidence["sourceVerified"] == [] and evidence["scene"] is None
                            and type(evidence.get("sceneShard")) is int and evidence["sceneShard"] == i
                            and all(evidence[k] is False for k in ("artisticAcceptance", "runtimeAcceptance", "releaseReady")),
                            "Scene shard exact-head, production or publication evidence mismatch")
                    folders.append(artifact/"scene"/"frames")
            scene = scene_preview.render(blender, source, report["selection"], args.out.resolve() / "scene", args.head, False,
                                         render_profile=args.render_profile, render_shard=args.render_shard, shard_folders=folders)
            if args.render_shard is not None:
                result["sceneShard"] = args.render_shard
                result["sceneInputSHA256"] = scene["sceneInputSHA256"]
                result["renderProfile"] = scene["renderProfile"]
            else:
                result["scene"] = {"images": scene["evidenceImages"], "packageBytes": scene["previewPackageBytes"],
                                   "renderProfile": scene["renderProfile"], "elapsedSeconds": scene["elapsedSeconds"]}
    (args.out / "review.json").write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
