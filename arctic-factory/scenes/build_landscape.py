#!/usr/bin/env python3
"""One command from a checkout to a runtime package of AF-LANDSCAPE-001.

    python scenes/build_landscape.py --out DIR [--profile full|fixture] [--allow-dirty]

Stages: producer build, materials, compose, clearance check, contract validation, resolution, package.
The canonical interpreter is the Python bundled with Blender 4.5.14; every Python stage uses the one that runs
this script. DIR must be new or empty and outside the repository. DIR/build-report.json records commit, worktree
state, toolchain, revisions and measured time per stage.
"""

from __future__ import annotations

import argparse
import importlib.metadata
import json
import os
import platform
import resource
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCENE = "AF-LANDSCAPE-001"
CANONICAL = {"python": "3.11", "numpy": "1.26.4"}


class BuildError(Exception):
    pass


def git(*arguments: str) -> str:
    return subprocess.run(["git", "-C", str(ROOT), *arguments], check=True, capture_output=True, text=True).stdout.rstrip()


def run(command: list[str], cwd: Path) -> str:
    environment = {**os.environ, "PYTHONDONTWRITEBYTECODE": "1", "PYTHONPATH": str(ROOT / "contracts"),
                   "OPENBLAS_NUM_THREADS": "2", "OMP_NUM_THREADS": "2"}
    done = subprocess.run(command, cwd=cwd, env=environment, capture_output=True, text=True)
    if done.returncode:
        raise BuildError(f"{' '.join(command)}\n{done.stdout[-2000:]}{done.stderr[-4000:]}")
    return done.stdout


def tree_bytes(directory: Path) -> int:
    return sum(path.stat().st_size for path in directory.rglob("*") if path.is_file())


def build(out: Path, profile: str, allow_dirty: bool) -> dict:
    out = out.resolve()
    if out.is_relative_to(ROOT.parent):
        raise BuildError(f"--out must be outside the repository: {out}")
    if out.exists() and any(out.iterdir()):
        raise BuildError(f"--out must be new or empty: {out}")
    commit, changes = git("rev-parse", "HEAD"), git("status", "--porcelain", "--untracked-files=all", "--", ".").splitlines()
    if changes and not allow_dirty:
        raise BuildError("arctic-factory/ has uncommitted changes; commit them or pass --allow-dirty:\n" + "\n".join(changes[:20]))
    out.mkdir(parents=True, exist_ok=True)
    built, materials, store, package, registry = (out / name for name in ("built", "materials", "store", "package", "registry.json"))
    layout, python = ROOT / "scenes" / f"{SCENE}.layout.json", sys.executable
    stages: list[dict] = []

    def stage(name: str, command: list[str], cwd: Path) -> str:
        start = time.perf_counter()
        output = run(command, cwd)
        stages.append({"stage": name, "seconds": round(time.perf_counter() - start, 2)})
        print(f"{name:<11}{stages[-1]['seconds']:>8.2f} s", flush=True)
        return output

    stage("producer", [python, "-m", "af_producer", "build", "--profile", profile, "--out", str(built)], ROOT / "producer")
    stage("materials", [python, "-m", "af_producer.materials", "--profile", profile, "--out", str(materials)], ROOT / "producer")
    composed = json.loads(stage("compose", [
        python, "-m", "af_scenes", "compose", "--layout", str(layout), "--built", str(built), "--materials", str(materials),
        "--commit", commit, "--store", str(store), "--registry", str(registry), "--profile", profile,
        *(["--dirty"] if changes else [])], ROOT / "scenes"))
    revision = composed["revision"]
    descriptors = [str(store / name / value / "descriptor.json") for name, value in composed["revisions"].items()]
    clearance = json.loads(stage("clearance", [python, "-m", "af_scenes", "check", "--scene", descriptors[-1],
                                               "--layout", str(layout), "--built", str(built)], ROOT / "scenes"))
    contracts = [python, "-m", "af_contracts"]
    stage("validate", [*contracts, "validate", "--with-files", *descriptors], ROOT / "contracts")
    stage("resolve", [*contracts, "resolve", SCENE, revision, "--stage", "DEV", "--build", "isolated",
                      "--store", str(store), "--registry", str(registry)], ROOT / "contracts")
    stage("package", ["node", str(ROOT / "runtime" / "tools" / "package.mjs"), "--store", str(store), "--scene", SCENE,
                      "--revision", revision, "--out", str(package)], ROOT / "runtime")
    toolchain = {"python": platform.python_version(), "numpy": importlib.metadata.version("numpy"),
                 "node": run(["node", "--version"], ROOT).strip()}
    return {
        "scene": SCENE, "profile": profile, "commit": commit, "workingTreeDirty": bool(changes), "uncommitted": changes,
        "toolchain": toolchain, "machine": f"{platform.system()} {platform.machine()}, {os.cpu_count()} CPUs",
        "canonicalInterpreter": toolchain["python"].startswith(CANONICAL["python"]) and toolchain["numpy"] == CANONICAL["numpy"],
        "revisions": composed["revisions"], "instances": composed["instances"], "clearance": clearance, "stages": stages,
        "totalSeconds": round(sum(item["seconds"] for item in stages), 2),
        "peakChildRssMiB": round(resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss / 1024, 1),
        "packageBytes": tree_bytes(package), "method": "measured wall time per child process; ru_maxrss of the largest child",
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0], allow_abbrev=False)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--profile", choices=("fixture", "full"), default="full")
    parser.add_argument("--allow-dirty", action="store_true", help="build uncommitted work and say so in the report and every descriptor")
    arguments = parser.parse_args()
    try:
        report = build(arguments.out, arguments.profile, arguments.allow_dirty)
    except (BuildError, subprocess.CalledProcessError, OSError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    (arguments.out / "build-report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{'total':<11}{report['totalSeconds']:>8.2f} s, peak {report['peakChildRssMiB']} MiB, package {report['packageBytes'] / 1e6:.1f} MB")
    if not report["canonicalInterpreter"]:
        print("note: not the canonical interpreter; these revisions are not comparable with canonical builds")
    if report["workingTreeDirty"]:
        print("note: built from a worktree with uncommitted changes")
    print(f"{SCENE} {report['revisions'][SCENE]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
