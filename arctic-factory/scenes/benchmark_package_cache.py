#!/usr/bin/env python3
"""Measure cold population, whole-landscape restore and producer-step reuse on one host."""
from __future__ import annotations

import argparse
import json
import math
import os
import platform
import re
import subprocess
import sys
import time
from pathlib import Path

import build_landscape as b
from review_cache import package_identity, sha

ARMS = ("cold-populate", "warm-whole", "warm-steps")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def summarize(directory, report, *, commit, scene, profile, jobs, cache, elapsed):
    require(report.get("canonicalInterpreter") is True and report.get("workingTreeDirty") is False,
            "benchmark requires clean canonical package generation")
    require((report.get("commit"), report.get("scene"), report.get("profile"), report.get("jobs"))
            == (commit, scene, profile, jobs), "build identity or effective job count changed")
    require(report.get("cache") == str(cache), "unexpected cache directory")
    revision = report["revisions"][scene]
    require(bool(re.fullmatch(r"r-[0-9a-f]{32}", revision)), "invalid scene revision")
    package = directory / "package"
    manifest = json.loads((package / "af-package.json").read_text(encoding="utf-8"))
    require(manifest.get("packageVersion") == 1 and manifest.get("buildKind") == "isolated"
            and manifest.get("scene", {}).get("assetId") == scene
            and manifest["scene"].get("revision") == revision, "package manifest disagrees with build report")
    require(sum(p.stat().st_size for p in package.rglob("*") if p.is_file()) == report["packageBytes"],
            "package size disagrees with build report")
    seconds = report["totalSeconds"]
    require(type(seconds) in (float, int) and math.isfinite(seconds) and seconds > 0
            and math.isfinite(elapsed) and elapsed > 0, "missing positive build timing")
    stages = report["stages"]
    require(isinstance(stages, list) and stages, "missing stage measurements")
    require(all(isinstance(row.get("stage"), str) and type(row.get("seconds")) in (float, int)
                and math.isfinite(row["seconds"]) and row["seconds"] >= 0 for row in stages),
            "invalid stage measurements")
    return {"directory": directory.name, "buildReportSha256": sha(directory / "build-report.json"),
            "packageIdentity": package_identity(package), "revisions": report["revisions"],
            "packageBytes": report["packageBytes"], "buildSeconds": seconds,
            "processWallSeconds": elapsed, "peakChildRssMiB": report["peakChildRssMiB"],
            "toolchain": report["toolchain"], "machine": report["machine"], "jobs": jobs,
            "wholeCacheHit": any(row["stage"] == "landscape" and row.get("cached") is True for row in stages),
            "stages": stages}


def comparison(cold, warm):
    """Measure only comparable package bytes, source identity and effective toolchain."""
    for key in ("packageIdentity", "revisions", "packageBytes", "toolchain", "machine", "jobs"):
        require(cold[key] == warm[key], f"unmatched benchmark: {key}")
    a, c = cold["processWallSeconds"], warm["processWallSeconds"]
    require(math.isfinite(a) and math.isfinite(c) and a > 0 and c > 0, "invalid elapsed time")
    return {"coldWallSeconds": a, "warmWallSeconds": c, "savedSeconds": a - c,
            "speedup": a / c, "reductionPercent": (a - c) / a * 100}


def reused_steps(arm):
    return [row["stage"] for row in arm["stages"]
            if row["stage"] != "landscape" and (row.get("cached") is True
                or row.get("reused") or row.get("partsFromCache", 0))]


def benchmark(out, scene, profile, jobs):
    out = out.resolve()
    require(not out.is_relative_to(b.ROOT.parent) and not out.exists(),
            "output must be new and outside the repository")
    require(not b.current_interpreter_differences(), "use canonical Blender 4.5.14 Python")
    commit = b.git("rev-parse", "HEAD")
    require(not b.git("status", "--porcelain", "--untracked-files=all", "--", "."), "Factory worktree is dirty")
    out.mkdir()
    cache = out / "private-cache"
    cache.mkdir()
    env = {**os.environ, "AF_CACHE": str(cache), "AF_CACHE_GB": "10",
           "PYTHONDONTWRITEBYTECODE": "1", "PYTHONNOUSERSITE": "1"}
    for key in ("PYTHONPATH", "PYTHONHOME"):
        env.pop(key, None)
    report = {"schemaVersion": 1, "kind": "matched-package-cache-benchmark", "status": "running",
              "commit": commit, "scene": scene, "profile": profile, "jobs": jobs,
              "host": {"platform": platform.platform(), "cpus": os.cpu_count()},
              "cacheLimitGB": 10, "arms": {}, "comparisons": {},
              "method": "fresh child process per arm; empty private Factory cache, whole restore, then step-only reuse",
              "limitations": ["OS page cache is not cleared", "cold arm includes cache population",
                              "no screenshot rendering, no GitHub cache transport or queue latency measured"]}
    target = out / "benchmark.json"

    def publish():
        target.write_text(json.dumps(report, indent=2, allow_nan=False) + "\n", encoding="utf-8")

    publish()
    try:
        for arm in ARMS:
            require(b.git("rev-parse", "HEAD") == commit and not b.git("status", "--porcelain", "--untracked-files=all", "--", "."),
                    "Factory source changed during benchmark")
            directory = out / arm
            command = [sys.executable, str(b.ROOT / "scenes" / "build_landscape.py"),
                       "--out", str(directory), "--scene", scene, "--profile", profile,
                       "--cache", str(cache), "--jobs", str(jobs)]
            if arm == "warm-steps":
                command.append("--steps")
            start = time.perf_counter()
            with (out / f"{arm}.log").open("w", encoding="utf-8") as log:
                subprocess.run(command, cwd=b.ROOT, env=env, stdout=log, stderr=subprocess.STDOUT, check=True)
            elapsed = time.perf_counter() - start
            measured = json.loads((directory / "build-report.json").read_text(encoding="utf-8"))
            result = summarize(directory, measured, commit=commit, scene=scene, profile=profile,
                               jobs=jobs, cache=cache, elapsed=elapsed)
            report["arms"][arm] = result
            publish()
            if arm == "cold-populate":
                require(not result["wholeCacheHit"] and not reused_steps(result), "cold arm unexpectedly reused cache")
            elif arm == "warm-whole":
                require(result["wholeCacheHit"], "whole-landscape cache miss; no warm speedup established")
                report["comparisons"][arm] = comparison(report["arms"]["cold-populate"], result)
            else:
                require(not result["wholeCacheHit"] and reused_steps(result), "no producer step reuse established")
                report["comparisons"][arm] = comparison(report["arms"]["cold-populate"], result)
                report["comparisons"][arm]["reusedStages"] = reused_steps(result)
            publish()
        require(b.git("rev-parse", "HEAD") == commit and not b.git("status", "--porcelain", "--untracked-files=all", "--", "."),
                "Factory source changed during benchmark")
        report["status"] = "complete"
        publish()
    except Exception as error:
        report["status"] = "failed"
        report["error"] = str(error)
        report["comparisons"] = {}  # never publish a complete speedup from an incomplete experiment
        publish()
        raise
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--scene", choices=b.SCENES, default="AF-LANDSCAPE-006")
    parser.add_argument("--profile", choices=("fixture", "full"), default="fixture")
    parser.add_argument("--jobs", choices=range(1, 5), type=int, default=1)
    a = parser.parse_args()
    try:
        result = benchmark(a.out, a.scene, a.profile, a.jobs)
    except (ValueError, KeyError, TypeError, OSError, subprocess.CalledProcessError, b.BuildError) as error:
        parser.exit(1, f"package benchmark: {error}\n")
    print(json.dumps(result["comparisons"], indent=2))


if __name__ == "__main__":
    main()
