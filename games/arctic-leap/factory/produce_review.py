"""Run produced drafts through the existing publication, source and scene gates in isolation.

Uses a temporary local Git repository; nothing reaches GitHub, candidates/ or assets/.
"""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile

import runtime_preview as preview
import scene_preview
import source_verify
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
    parser.add_argument("--blender", type=Path, required=True)
    parser.add_argument("--head", required=True, help="Exact factory commit")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--source", action="store_true", help="Verify masters in the bubblewrap sandbox")
    parser.add_argument("--scene", action="store_true", help="Render the integrated scene")
    parser.add_argument("--render-profile", choices=("full-review", "pr-regression"), default="full-review",
                        help="Explicit image resolution profile; no changes to scene diagnostics")
    args = parser.parse_args()
    require(not args.out.resolve().is_relative_to(preview.ROOT), "Output must remain outside the repository")
    actual = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=preview.ROOT, text=True).strip()
    require(args.head == actual, "--head must be the exact checked-out commit")
    blender = args.blender.resolve()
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
            scene = scene_preview.render(blender, source, report["selection"], args.out.resolve() / "scene", args.head, False,
                                         render_profile=args.render_profile)
            result["scene"] = {"images": scene["evidenceImages"], "packageBytes": scene["previewPackageBytes"],
                               "renderProfile": scene["renderProfile"], "elapsedSeconds": scene["elapsedSeconds"]}
    (args.out / "review.json").write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
