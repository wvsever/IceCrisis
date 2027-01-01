#!/usr/bin/env python3
"""One command from a checkout to a runtime package of a landscape.

    python scenes/build_landscape.py --out DIR [--scene AF-LANDSCAPE-001] [--profile full|fixture] [--allow-dirty]

Stages: producer build, materials, compose, clearance check, contract validation, package. Packaging resolves the scene
first and applies the revocations of the committed contracts/registry.json.
The canonical interpreter is the Python bundled with Blender 4.5.14; every Python stage uses the one that runs
this script. DIR must be new or empty and outside the repository. DIR/build-report.json records commit, worktree
state, toolchain, revisions and measured time per stage.
"""

from __future__ import annotations

import argparse
import hashlib
import importlib.metadata
import importlib.util
import json
import os
import platform
import resource
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCENES = ("AF-LANDSCAPE-001", "AF-LANDSCAPE-002", "AF-LANDSCAPE-006")
# Blender 4.5.14 for Linux x64, taken from the archive with SHA-256 9ba871ff2ecd36526b77432745980b7e6664ecd0c7ca11c48849073dcfe06da3.
CANONICAL_PATH = ("4.5", "python", "bin", "python3.11")
CANONICAL_NUMPY = "lib/python3.11/site-packages/numpy"
NUMPY_CORE = "core/_multiarray_umath.cpython-311-x86_64-linux-gnu.so"
EXECUTABLE_SHA256 = "60b08089c60cbe81827b135c8fd9e206ba2ee6bf54aa1dbd0d6f56ac2d5914f6"
NUMPY_CORE_SHA256 = "3daa1556fe15d9257e994a63785d98110e871d6d79bc3e8d82a8f71dcb701dd3"


class BuildError(Exception):
    pass


def git(*arguments: str) -> str:
    return subprocess.run(["git", "-C", str(ROOT), *arguments], check=True, capture_output=True, text=True).stdout.rstrip()


def run(command: list[str], cwd: Path) -> str:
    environment = {**os.environ, "PYTHONDONTWRITEBYTECODE": "1", "AF_PYTHON": sys.executable, "PYTHONPATH": str(ROOT / "contracts"),
                   "OPENBLAS_NUM_THREADS": "2", "OMP_NUM_THREADS": "2"}
    done = subprocess.run(command, cwd=cwd, env=environment, capture_output=True, text=True)
    if done.returncode:
        raise BuildError(f"{' '.join(command)}\n{done.stdout[-2000:]}{done.stderr[-4000:]}")
    return done.stdout


def interpreter_differences(executable: Path, numpy: Path | None) -> list[str]:
    """How an interpreter and its NumPy package differ from Blender 4.5.14's bundled ones; empty if they are the same.

    Version numbers are not enough: another build of the same versions can differ in the last bits.
    """
    executable = executable.resolve()
    if executable.parts[-4:] != CANONICAL_PATH:
        return [f"{executable} is not at {'/'.join(CANONICAL_PATH)} of a Blender release"]
    expected = executable.parents[1] / CANONICAL_NUMPY
    if numpy is None or numpy.resolve() != expected:
        return [f"NumPy is loaded from {numpy}, not from {expected}"]
    return [f"{path} is not the file of Blender 4.5.14"
            for path, digest in ((executable, EXECUTABLE_SHA256), (expected / NUMPY_CORE, NUMPY_CORE_SHA256))
            if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != digest]


def current_interpreter_differences() -> list[str]:
    spec = importlib.util.find_spec("numpy")
    return interpreter_differences(Path(sys.executable), Path(spec.origin).parent if spec and spec.origin else None)


def tree_bytes(directory: Path) -> int:
    return sum(path.stat().st_size for path in directory.rglob("*") if path.is_file())


def build(out: Path, profile: str, allow_dirty: bool, scene: str = SCENES[0]) -> dict:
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
    layout, python = ROOT / "scenes" / f"{scene}.layout.json", sys.executable
    stages: list[dict] = []

    def stage(name: str, command: list[str], cwd: Path) -> str:
        start = time.perf_counter()
        output = run(command, cwd)
        stages.append({"stage": name, "seconds": round(time.perf_counter() - start, 2)})
        print(f"{name:<11}{stages[-1]['seconds']:>8.2f} s", flush=True)
        return output

    stage("producer", [python, "-m", "af_producer", "build", "--profile", profile, "--out", str(built)], ROOT / "producer")
    stage("materials", [python, "-m", "af_producer.materials", "--profile", profile, "--out", str(materials)], ROOT / "producer")
    surfaces, extra = out / "surfaces", []
    structures = json.loads(layout.read_text(encoding="utf-8")).get("structures")
    if structures:
        wanted = sorted({item["assetId"] for item in structures["placements"]} | {"AF-PROP-001" for item in structures["placements"] if "fill" in item})
        stage("structures", [python, "-m", "af_producer.structures", "--profile", profile, "--out", str(built),
                             *(x for asset in wanted for x in ("--asset", asset))], ROOT / "producer")
        stage("surfaces", [python, "-m", "af_producer.structures.textures", "--profile", profile, "--out", str(surfaces)], ROOT / "producer")
        extra = ["--surfaces", str(surfaces)]
    composed = json.loads(stage("compose", [
        python, "-m", "af_scenes", "compose", "--layout", str(layout), "--built", str(built), "--materials", str(materials),
        "--commit", commit, "--store", str(store), "--registry", str(registry), "--profile", profile,
        *extra, *(["--dirty"] if changes else [])], ROOT / "scenes"))
    revision = composed["revision"]
    descriptors = [str(store / name / value / "descriptor.json") for name, value in composed["revisions"].items()]
    clearance = json.loads(stage("clearance", [python, "-m", "af_scenes", "check", "--scene", descriptors[-1],
                                               "--layout", str(layout), "--built", str(built)], ROOT / "scenes"))
    stage("validate", [python, "-m", "af_contracts", "validate", "--with-files", *descriptors], ROOT / "contracts")
    stage("package", ["node", str(ROOT / "runtime" / "tools" / "package.mjs"), "--store", str(store), "--registry", str(registry),
                      "--scene", scene, "--revision", revision, "--out", str(package)], ROOT / "runtime")
    differences = current_interpreter_differences()
    toolchain = {"python": platform.python_version(), "numpy": importlib.metadata.version("numpy"),
                 "node": run(["node", "--version"], ROOT).strip()}
    return {
        "scene": scene, "profile": profile, "commit": commit, "workingTreeDirty": bool(changes), "uncommitted": changes,
        "toolchain": toolchain, "machine": f"{platform.system()} {platform.machine()}, {os.cpu_count()} CPUs",
        "canonicalInterpreter": not differences, "interpreterDifferences": differences,
        "revisions": composed["revisions"], "instances": composed["instances"], "clearance": clearance, "stages": stages,
        "totalSeconds": round(sum(item["seconds"] for item in stages), 2),
        "peakChildRssMiB": round(resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss / 1024, 1),
        "packageBytes": tree_bytes(package), "method": "measured wall time per child process; ru_maxrss of the largest child",
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0], allow_abbrev=False)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--scene", choices=SCENES, default=SCENES[0])
    parser.add_argument("--profile", choices=("fixture", "full"), default="full")
    parser.add_argument("--allow-dirty", action="store_true", help="build uncommitted work and say so in the report and every descriptor")
    arguments = parser.parse_args()
    try:
        report = build(arguments.out, arguments.profile, arguments.allow_dirty, arguments.scene)
    except (BuildError, subprocess.CalledProcessError, OSError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    (arguments.out / "build-report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{'total':<11}{report['totalSeconds']:>8.2f} s, peak {report['peakChildRssMiB']} MiB, package {report['packageBytes'] / 1e6:.1f} MB")
    if not report["canonicalInterpreter"]:
        print("note: not the canonical interpreter; these revisions are not comparable with canonical builds: "
              + "; ".join(report["interpreterDifferences"]))
    if report["workingTreeDirty"]:
        print("note: built from a worktree with uncommitted changes")
    print(f"{arguments.scene} {report['revisions'][arguments.scene]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
