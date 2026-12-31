"""Measure regional pose strain on the original verified FR2-03 matched GLBs."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import subprocess
import sys

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "torso-v2"))
from review_deformation import capture, WINDOWS, CLIPS, REPO

SOURCE_HEAD = "14782e431fe857f9bab08c2a4eb3297355271a25"
RUN_ID = 52912587118
ARTIFACT_ID = 18309390533
EXPECTED = {
    "control": ("6b8f70e6593c7614d1137142e789b7c9abc999b42f955c6765c1428f072a23bd",
                "c26580230f6827db20be1b93def0d1fc8791679aba0770b7ba33e98f66d8578f"),
    "torso-v3": ("345332586e0e9fa92f7d2b1146156230dddaffadec2e78220805d5362c1d016c",
                 "1e3fab1d508ba54e0374f8fef91bbf4a67b944b6605b4fcaab6ce6a65212e855"),
}
METRICS = ("maxRestEdgeStretchRatio", "minRestEdgeLengthRatio",
           "maxCollapsedEdgesAtPose", "collapsedEdgeSamples")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def verified_model(root, variant):
    revision, digest = EXPECTED[variant]
    folder = root / variant
    report = json.loads((folder / "qualification.json").read_text())
    assembly = json.loads((folder / "assembly.json").read_text())
    overlay = json.loads((folder / "torso-review.json").read_text())
    require(report["head"] == assembly["head"] == overlay["head"] == SOURCE_HEAD
            and report["revision"] == revision and report["runtimeSha256"] == digest
            and report["freshReexport"] is True and report["visualReviewVerified"] is True
            and overlay["variant"] == variant
            and overlay["overlayApplied"] is (variant == "torso-v3")
            and overlay["assemblySha256"] == sha(folder / "assembly.json"),
            "Original assembly receipt mismatch")
    path = folder / revision / "model.glb"
    require(path.is_file() and not path.is_symlink() and sha(path) == digest
            and assembly["files"]["model.glb"] == {"sha256": digest, "bytes": path.stat().st_size},
            "Original GLB bytes mismatch")
    return path, revision, digest


def compare_reports(a, b):
    require(set(a["clips"]) == set(b["clips"]) == set(CLIPS)
            and a["windows"] == b["windows"] == {k: list(v) for k,v in WINDOWS.items()},
            "Unmatched clips or region windows")
    result = {}
    for clip in CLIPS:
        require(set(a["clips"][clip]) == set(b["clips"][clip]) == set(WINDOWS),
                "Unmatched region coverage")
        result[clip] = {}
        for region in WINDOWS:
            before, after = a["clips"][clip][region], b["clips"][clip][region]
            for row in (before, after):
                require(row["status"] == "measured-scope-only" and row["edgeStatus"] == "measured"
                        and row["sampleCount"] == row["expectedSampleCount"]
                        and row["surfaceStrain"]["status"] == "measured-scope-only",
                        "Incomplete strain evidence")
                require(all(math.isfinite(row[k]) for k in METRICS), "Nonfinite metric")
            require(before["sampleCount"] == after["sampleCount"], "Unmatched sample counts")
            result[clip][region] = {
                "sampleCount": before["sampleCount"],
                "control": {k: before[k] for k in METRICS},
                "torso-v3": {k: after[k] for k in METRICS},
                "candidateMinusControl": {k: after[k]-before[k] for k in METRICS},
                "referenceEdges": [before["referenceEdges"], after["referenceEdges"]],
            }
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--head", required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    head = subprocess.check_output(["git","-C",str(REPO),"rev-parse","HEAD"],text=True).strip()
    require(head == args.head, "Wrong diagnostics checkout")
    root, out = args.root.resolve(), args.out.resolve()
    require(not root.is_relative_to(REPO) and not out.is_relative_to(REPO)
            and not out.exists(), "Use external input and new output directory")
    pair = json.loads((root / "torso-pair.json").read_text())
    require(pair["head"] == SOURCE_HEAD and pair["baseline"]["sha256"] == EXPECTED["control"][1]
            and pair["candidate"]["sha256"] == EXPECTED["torso-v3"][1],
            "Unexpected original pair")
    models = {v: verified_model(root,v) for v in EXPECTED}
    out.mkdir(parents=True)
    reports = {}
    for variant, (path, revision, digest) in models.items():
        dest = out / (variant+".json")
        capture(path,dest,{"head": head,"sourceHead": SOURCE_HEAD,"sourceRun": RUN_ID,
                           "sourceArtifact": ARTIFACT_ID,"variant": variant,
                           "candidateRevision": revision,"glbSHA256": digest})
        reports[variant] = json.loads(dest.read_text())
    comparison = compare_reports(reports["control"],reports["torso-v3"])
    receipt = {"head": head,"sourceHead": SOURCE_HEAD,"sourceRun": RUN_ID,
               "sourceArtifact": ARTIFACT_ID,"originalPairSha256": sha(root/"torso-pair.json"),
               "reports": {v: sha(out/(v+".json")) for v in EXPECTED},
               "comparison": comparison,
               "scope": "Per-variant rest-referenced regional edge extrema, not vertex correspondence",
               "artisticAcceptance": False,"runtimeAcceptance": False}
    (out/"pose-pair.json").write_text(json.dumps(receipt,indent=2,allow_nan=False)+"\n")


if __name__ == "__main__":
    main()
