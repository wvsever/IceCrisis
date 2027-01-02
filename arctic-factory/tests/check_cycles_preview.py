#!/usr/bin/env python3
"""Verify one fixed CPU Cycles preview without Blender or a physical GPU."""
from __future__ import annotations

import argparse
import hashlib
import re
from pathlib import Path
from check_captures import CASE_ID, EvidenceError, png_size, read_json

SIZE = (960, 540)


def verify(directory: Path, *, commit: str, case: str, scene: str | None = None,
           package: Path | None = None) -> dict:
    def require(ok, message):
        if not ok:
            raise EvidenceError(message)

    require(bool(re.fullmatch(r"[0-9a-f]{40}", commit)), "invalid commit")
    require(bool(CASE_ID.fullmatch(case)), "invalid case")
    paths = {p.name: p for p in directory.iterdir()}
    require(set(paths) == {"renders.json", case + ".png"}, "incomplete or unexpected preview files")
    require(all(p.is_file() and not p.is_symlink() for p in paths.values()), "not regular evidence")
    manifest = paths["renders.json"].read_bytes()
    report = read_json(manifest)
    settings = report.get("settings", {})
    require(report.get("sourceCommit") == commit, "wrong source commit")
    require(report.get("renderer") == "Blender 4.5.14 Cycles CPU" and report.get("engine") == "CYCLES"
            and report.get("device") == "CPU", "wrong renderer or device")
    require(report.get("quality") == "preview" and report.get("metered") is False
            and settings.get("size") == list(SIZE) and settings.get("samples") == 48
            and settings.get("seed") == 1 and settings.get("threads") == "all"
            and settings.get("clay") is False and settings.get("denoiser") == "OpenImageDenoise",
            "wrong preview settings")
    revision = report.get("sceneRevision", "")
    manifest_sha = report.get("packageManifestSha256", "")
    require(bool(re.fullmatch(r"r-[0-9a-f]{32}", revision)) and bool(re.fullmatch(r"[0-9a-f]{64}", manifest_sha)),
            "invalid package identity")
    if scene is not None:
        require(report.get("sceneId") == scene, "wrong scene")
    if package is not None:
        raw = (package / "af-package.json").read_bytes()
        expected = read_json(raw)["scene"]
        require(hashlib.sha256(raw).hexdigest() == manifest_sha and expected["revision"] == revision
                and expected["assetId"] == report.get("sceneId"), "wrong package")
    rows = report.get("cases")
    require(isinstance(rows, list) and len(rows) == 1, "wrong case count")
    row = rows[0]
    image = paths[case + ".png"].read_bytes()
    digest = hashlib.sha256(image).hexdigest()
    require(row.get("caseId") == case and row.get("image") == case + ".png" and row.get("sha256") == digest,
            "wrong case or image digest")
    require(png_size(image) == SIZE, "wrong PNG dimensions")
    return {"manifestSha256": hashlib.sha256(manifest).hexdigest(), "revision": revision,
            "sha256": digest, "bytes": len(image)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--case", required=True)
    parser.add_argument("--package", type=Path, required=True)
    a = parser.parse_args()
    try:
        verify(a.directory, commit=a.commit, case=a.case.replace(":", "--"), package=a.package)
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
        parser.exit(1, f"Cycles preview: {error}\n")
    print("Verified original CPU Cycles preview")


if __name__ == "__main__":
    main()
