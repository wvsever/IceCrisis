#!/usr/bin/env python3
"""Build and independently reproduce opt-in lossless preview derivatives."""
import argparse
import copy
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time
import zipfile

import runtime_preview as p


def optimize_snapshot(files, m, spec, profile):
    # The existing optimizer validates the complete canonical candidate and both
    # GLBs. All paths were checked by the committed snapshot builder.
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp) / m["revision"]
        folder.mkdir()
        for name, data in files.items():
            (folder / name).write_bytes(data)
        out = Path(tmp) / "derived"
        env = {k: v for k, v in os.environ.items() if k in {"PATH", "SYSTEMROOT", "LANG", "LC_ALL"}}
        subprocess.run(["node", "--max-old-space-size=768", str(p.HERE / "optimize_glb.cjs"),
                        str(folder), str(out), "--profile", profile], cwd=p.HERE, env=env,
                       check=True, timeout=120, stdout=subprocess.DEVNULL)
        report_file = out / "optimization.json"
        p.require(report_file.is_file() and report_file.stat().st_size <= 65536, "Invalid optimizer report")
        report = p.parse(report_file.read_bytes())
        identity = report["identity"]
        digest = identity["derivedRuntimeSHA256"]
        p.require(isinstance(digest, str) and p.HEX.fullmatch(digest), "Invalid derived digest")
        artifact = out / (digest + ".glb")
        p.require(artifact.is_file() and 0 < artifact.stat().st_size <= p.MAX_FILE, "Derived byte budget")
        data = artifact.read_bytes()
        expected = p.derivative_identity(profile, m["id"], m["revision"], m["source"]["sha256"],
                                         m["runtime"]["sha256"], p.sha(data))
        p.require(identity == expected and report["derivativeId"] == p.derivative_id(expected) and
                  report["releaseReady"] is False and report["engineCompatibility"] == "not-verified",
                  "Optimizer provenance mismatch")
        return data, report


def build_pair(source, selection, profile):
    p.require(profile in p.PROFILES, "Unsupported optimization profile")
    derivatives = {}
    timings = []

    def validate(files, m, spec):
        if spec["kind"] != "model":
            p.validate_snapshot(files, m, spec)
            return
        data, report = optimize_snapshot(files, m, spec, profile)
        derivatives[m["id"]] = (data, report)
        timings.append({"assetId": m["id"], "elapsedMilliseconds": report["elapsedMilliseconds"],
                        "processPeakRSSKiB": report["processPeakRSSKiB"]})

    baseline, canonical_objects = p.build(source, selection, validate=validate)
    optimized = copy.deepcopy(baseline)
    objects = {}
    total = 0
    for row in optimized["assets"]:
        for f in row["runtime"]:
            data = canonical_objects[f["path"]]
            if row["id"] in derivatives:
                original = copy.deepcopy(f)
                data, report = derivatives[row["id"]]
                digest = p.sha(data)
                f.update(path="objects/" + digest + ".glb", sha256=digest, gitBlob=p.git_sha(data),
                         bytes=len(data), origin="derived-not-committed", sourceRuntime=original,
                         derivative={k: report[k] for k in ("identity", "derivativeId", "status", "bytesSaved")})
                row["optimization"] = "lossless-profile-verified"
            p.require(objects.setdefault(f["path"], data) == data, "Conflicting optimized bytes")
            total += len(data)
    stored = sum(map(len, objects.values()))
    optimized.update(version=2, type="optimized-preview-not-release", optimizationProfile=profile,
                     canonicalRuntimeBytesBeforeDedup=baseline["runtimeBytesBeforeDedup"],
                     canonicalRuntimeBytesAfterDedup=baseline["runtimeBytesAfterDedup"],
                     runtimeBytesBeforeDedup=total, runtimeBytesAfterDedup=stored,
                     deduplicatedBytes=total-stored,
                     optimizationRuntimeBytesSaved=baseline["runtimeBytesAfterDedup"]-stored)
    p.verify_optimized_manifest(optimized)
    return baseline, canonical_objects, optimized, objects, sorted(timings, key=lambda x: x["assetId"])


def verify_rebuild(path, expected_manifest, source):
    manifest = p.verify_package(path, expected_manifest, source.head)
    p.require(manifest["version"] == 2, "Expected optimized preview")
    selection = {row["id"]: row["revision"] for row in manifest["assets"]}
    _, _, rebuilt, objects, _ = build_pair(source, selection, manifest["optimizationProfile"])
    p.require(rebuilt == manifest, "Committed snapshot derivative or manifest mismatch")
    with zipfile.ZipFile(path) as archive:
        for name, data in objects.items():
            p.require(archive.read(name) == data, "Rebuilt derivative byte mismatch")
    return manifest


def write_comparison(destination, source, selection, profile):
    start = time.perf_counter()
    baseline, originals, optimized, objects, timings = build_pair(source, selection, profile)
    with tempfile.TemporaryDirectory() as tmp:
        original_zip = Path(tmp) / "baseline.zip"
        p.write_package(original_zip, baseline, originals)
        baseline_size = original_zip.stat().st_size
    digest = p.write_package(destination, optimized, objects)
    size = Path(destination).stat().st_size
    # Non-deterministic telemetry deliberately excluded from archive identity.
    return {"head": source.head, "manifestSHA256": digest, "profile": profile,
            "canonicalRuntimeBytes": baseline["runtimeBytesAfterDedup"],
            "optimizedRuntimeBytes": optimized["runtimeBytesAfterDedup"],
            "canonicalArchiveBytes": baseline_size, "optimizedArchiveBytes": size,
            "archiveBytesSaved": baseline_size-size, "elapsedMilliseconds": (time.perf_counter()-start)*1000,
            "modelProcessing": timings, "engineCompatibility": "not-verified", "releaseReady": False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_subparsers(dest="mode", required=True)
    b = modes.add_parser("build")
    b.add_argument("--selection", type=Path, required=True)
    b.add_argument("--out", type=Path, required=True)
    b.add_argument("--profile", choices=p.PROFILES, required=True)
    v = modes.add_parser("verify-rebuild")
    v.add_argument("--package", type=Path, required=True)
    v.add_argument("--manifest-sha256", required=True)
    for mode in (b, v):
        mode.add_argument("--head", required=True)
    args = parser.parse_args()
    source = p.GitSource(args.head)
    p.require(not source.git("status", "--porcelain", "--untracked-files=no", "--",
                             "games/arctic-leap/factory").strip(), "Modified factory checkout")
    if args.mode == "build":
        p.require(0 < args.selection.stat().st_size <= 65536, "Selection size limit")
        # No optimized archive may be written into the checkout.
        destination = args.out.resolve()
        p.require(not destination.is_relative_to(p.ROOT.resolve()), "Output must be outside repository")
        print(json.dumps(write_comparison(args.out, source, p.parse(args.selection.read_bytes()), args.profile),
                         sort_keys=True, indent=2))
    else:
        verify_rebuild(args.package, args.manifest_sha256, source)
        print("Exact committed source and derived runtime bytes reproduced")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, TypeError, OSError, subprocess.SubprocessError, zipfile.BadZipFile) as exc:
        raise SystemExit("Optimized preview refused: " + str(exc))
