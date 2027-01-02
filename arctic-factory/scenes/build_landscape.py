#!/usr/bin/env python3
"""One command from a checkout to a runtime package of a landscape.

    python scenes/build_landscape.py --out DIR [--scene AF-LANDSCAPE-001] [--profile full|fixture] [--allow-dirty]
                                     [--small] [--cache DIR [--steps] | --no-cache] [--jobs N]

Stages: producer build, materials, structures and their surfaces side by side; then compose, clearance check with contract
validation, package. Packaging resolves the scene first and applies the revocations of the committed contracts/registry.json.
--small adds DIR/package-small, the same package made smaller for games to load, and DIR/small-report.json; it needs `npm ci` in runtime/.
Finished steps are kept in a cache (af_producer/cache.py) and used again while nothing they depend on has changed. A build that
was stopped goes on from there: start it again with a new DIR. With --steps the cache holds the steps of this build and nothing else,
not the finished landscape either: small enough to carry from one runner to the next.
The canonical interpreter is the Python bundled with Blender 4.5.14; every Python stage uses the one that runs
this script. DIR must be new or empty and outside the repository. DIR/build-report.json records commit, worktree
state, toolchain, revisions and measured time per stage.
"""

from __future__ import annotations

import argparse
import contextlib
import hashlib
import importlib.metadata
import importlib.util
import json
import os
import platform
import resource
import shutil
import signal
import subprocess
import sys
import threading
import time
from concurrent.futures import FIRST_EXCEPTION, ThreadPoolExecutor, wait
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCENES = ("AF-LANDSCAPE-001", "AF-LANDSCAPE-002", "AF-LANDSCAPE-004", "AF-LANDSCAPE-005", "AF-LANDSCAPE-006", "AF-LANDSCAPE-007", "AF-LANDSCAPE-008", "AF-LANDSCAPE-009")
FJORD = "AF-TERRAIN-001"
# Blender 4.5.14 for Linux x64, taken from the archive with SHA-256 9ba871ff2ecd36526b77432745980b7e6664ecd0c7ca11c48849073dcfe06da3.
CANONICAL_PATH = ("4.5", "python", "bin", "python3.11")
CANONICAL_NUMPY = "lib/python3.11/site-packages/numpy"
NUMPY_CORE = "core/_multiarray_umath.cpython-311-x86_64-linux-gnu.so"
EXECUTABLE_SHA256 = "60b08089c60cbe81827b135c8fd9e206ba2ee6bf54aa1dbd0d6f56ac2d5914f6"
NUMPY_CORE_SHA256 = "3daa1556fe15d9257e994a63785d98110e871d6d79bc3e8d82a8f71dcb701dd3"
ROOM = 7e9                  # bytes of free memory below which the stages run one after the other
INPUTS = ("producer", "definitions", "scenes", "contracts", "sources", "runtime/src", "runtime/tools")     # what a finished package depends on


class BuildError(Exception):
    pass


def git(*arguments: str) -> str:
    return subprocess.run(["git", "-C", str(ROOT), *arguments], check=True, capture_output=True, text=True).stdout.rstrip()


class Runner:
    """Runs the commands of the stages. When one fails, or the build is stopped, the others are stopped as well."""

    def __init__(self, cache: str = ""):
        self.environment = {**os.environ, "PYTHONDONTWRITEBYTECODE": "1", "AF_PYTHON": sys.executable, "PYTHONPATH": str(ROOT / "contracts"),
                            "OPENBLAS_NUM_THREADS": "2", "OMP_NUM_THREADS": "2", "AF_CACHE": cache}
        self.running: set[subprocess.Popen] = set()
        self.lock, self.stopped = threading.Lock(), False

    def __call__(self, command: list[str], cwd: Path, *, behind: bool = False) -> str:
        """`behind`: give way to the stage that the others wait for."""
        full = ["nice", "-n", "10", *command] if behind and shutil.which("nice") else command
        with self.lock:
            if self.stopped:
                raise BuildError("stopped")
            process = subprocess.Popen(full, cwd=cwd, env=self.environment, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                                       start_new_session=True)
            self.running.add(process)
        try:
            output, errors = process.communicate()
        finally:
            with self.lock:
                self.running.discard(process)
        if process.returncode:
            raise BuildError(f"{' '.join(command)}\n{output[-2000:]}{errors[-4000:]}")
        return output

    def stop(self) -> None:
        with self.lock:
            self.stopped = True
            for process in self.running:
                with contextlib.suppress(ProcessLookupError):
                    os.killpg(process.pid, signal.SIGTERM)      # with the processes it started

    def together(self, tasks: list, jobs: int) -> None:
        """Call the tasks side by side, or in turn for one job. The first error stops the rest and is raised."""
        if jobs < 2:
            for task in tasks:
                task()
            return
        with ThreadPoolExecutor(len(tasks)) as pool:
            futures = [pool.submit(task) for task in tasks]
            try:
                wait(futures, return_when=FIRST_EXCEPTION)
                failed = next((f for f in futures if f.done() and f.exception()), None)
                if failed:
                    raise failed.exception()
            except BaseException:
                self.stop()
                raise


def free_memory() -> float:
    try:
        return next(int(line.split()[1]) * 1024 for line in Path("/proc/meminfo").read_text().splitlines() if line.startswith("MemAvailable"))
    except (OSError, StopIteration):
        return float("inf")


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


def build(out: Path, profile: str, allow_dirty: bool, scene: str = SCENES[0], cache_directory: Path | None = None, jobs: int | None = None,
          small: bool = False, *, steps: bool = False, camera_plan: Path | None = None, decoration_plan: Path | None = None) -> dict:
    begin, clock = time.perf_counter(), time.time()
    out = out.resolve()
    if out.is_relative_to(ROOT.parent):
        raise BuildError(f"--out must be outside the repository: {out}")
    if out.exists() and any(out.iterdir()):
        raise BuildError(f"--out must be new or empty: {out}")
    commit, changes = git("rev-parse", "HEAD"), git("status", "--porcelain", "--untracked-files=all", "--", ".").splitlines()
    if changes and not allow_dirty:
        raise BuildError("arctic-factory/ has uncommitted changes; commit them or pass --allow-dirty:\n" + "\n".join(changes[:20]))
    sys.path.insert(0, str(ROOT / "producer"))
    from af_producer.cache import Cache, _files, digest, forget     # needs NumPy
    try:
        cache = Cache(cache_directory)
    except ValueError as error:
        raise BuildError(str(error)) from None
    jobs = jobs or (os.cpu_count() or 1)
    if free_memory() < ROOM:
        jobs = 1
    # Resolve and validate the custom view plan before starting producer work.
    layout = ROOT / "scenes" / f"{scene}.layout.json"
    custom_layout, custom_sha = None, None
    if decoration_plan is not None and (camera_plan is not None or small):
        raise BuildError("--decoration-plan is for review only; cannot combine with --camera-plan or --small")
    if decoration_plan is not None:
        from af_scenes.layout import read_layout
        from af_contracts.errors import ContractError
        from af_scenes.decoration_plan import apply_plan, read_plan
        from camera_plan import snapshot
        try:
            custom_layout, custom_sha = snapshot(apply_plan(read_layout(layout), read_plan(decoration_plan), profile))
        except (ValueError, ContractError) as error:
            raise BuildError(f"decoration plan: {error}") from None
    if camera_plan is not None:
        from af_scenes.layout import read_layout
        from af_contracts.errors import ContractError
        from camera_plan import apply_plan, read_plan, snapshot
        try:
            custom_layout, custom_sha = snapshot(apply_plan(read_layout(layout), read_plan(camera_plan)))
        except (ValueError, ContractError) as error:
            raise BuildError(f"camera plan: {error}") from None
    out.mkdir(parents=True, exist_ok=True)
    built, materials, store, package, registry = (out / name for name in ("built", "materials", "store", "package", "registry.json"))
    python, run = sys.executable, Runner(str(cache.root or ""))
    os.environ.update({name: run.environment[name] for name in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS")})     # part of every key
    stages: list[dict] = []
    node = run(["node", "--version"], ROOT).strip()
    differences = current_interpreter_differences()
    about = {
        "scene": scene, "profile": profile, "commit": commit, "workingTreeDirty": bool(changes), "uncommitted": changes,
        "toolchain": {"python": platform.python_version(), "numpy": importlib.metadata.version("numpy"), "node": node},
        "machine": f"{platform.system()} {platform.machine()}, {os.cpu_count()} CPUs", "jobs": jobs,
        "canonicalInterpreter": not differences, "interpreterDifferences": differences}

    if custom_sha is not None:
        prefix = "decoration" if decoration_plan is not None else "camera"
        about[prefix + "LayoutSha256"] = custom_sha
        about[prefix + "Layout"] = "capture.layout.json"

    def done(name: str, start: float, **more) -> None:
        stages.append({"stage": name, "seconds": round(time.perf_counter() - start, 2), **more})
        print(f"{name:<11}{stages[-1]['seconds']:>8.2f} s{'  from the cache' if more.get('cached') else ''}", flush=True)

    def stage(name: str, command: list[str], cwd: Path, behind: bool = False, timings: Path | None = None) -> str:
        start = time.perf_counter()
        output = run(command, cwd, behind=behind)
        steps = json.loads(timings.read_text(encoding="utf-8"))["stages"] if timings else []
        reused = [step["stage"] for step in steps if step.get("cached")]
        parts = next((step for step in steps if "parts" in step), None)
        done(name, start, **({"reused": reused} if reused else {}), **({"parts": parts["parts"], "partsFromCache": parts["partsFromCache"]} if parts else {}))
        return output

    def make_small(results: dict) -> None:
        start, target = time.perf_counter(), out / ".small"
        tools = tuple(file for name in ("runtime/src", "runtime/tools", "runtime/package-lock.json") for file in _files(ROOT / name))
        key_now = lambda: cache.key("small", [], revision=results["revisions"][scene], node=node, tools=digest(tools)) if cache else None
        forget()
        key = key_now()
        def deliver() -> None:
            for path in target.iterdir():
                path.rename(out / path.name)
            target.rmdir()
        if cache.get(key, target):
            deliver()
            return done("small", start, cached=True)
        shutil.rmtree(target, ignore_errors=True)
        target.mkdir()
        stage("small", ["node", str(ROOT / "runtime" / "tools" / "optimize.mjs"), "--package", str(package), "--out", str(target / "package-small"),
                        "--report", str(target / "small-report.json")], ROOT / "runtime")
        forget()
        if key_now() == key:
            cache.put(key, target, [path.relative_to(target) for path in _files(target)], "small")
        deliver()

    def report(results: dict) -> dict:
        if small:
            make_small(results)
            results = {**results, "smallPackageBytes": tree_bytes(out / "package-small")}
        return {**about, **results, "cache": str(cache.root) if cache else None, "stages": stages, "totalSeconds": round(time.perf_counter() - begin, 2),
                "peakChildRssMiB": round(resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss / 1024, 1), "packageBytes": tree_bytes(package),
                "method": "measured wall time; stages that ran side by side overlap; ru_maxrss of the largest process"}

    start, saved = time.perf_counter(), out / ".results.json"
    whole_key = lambda: cache.key("landscape", [], scene=scene, profile=profile, commit=commit, dirty=bool(changes), node=node, cameraLayoutSha256=custom_sha if camera_plan is not None else None,
                                  decorationLayoutSha256=custom_sha if decoration_plan is not None else None,
                                  tree=digest(tuple(file for name in INPUTS for file in _files(ROOT / name))))
    if cache and not steps:
        whole = whole_key()
        if cache.get(whole, out):
            results = json.loads(saved.read_text(encoding="utf-8"))
            saved.unlink()
            done("landscape", start, cached=True)
            return report(results)
        for path in out.iterdir():                              # what a damaged entry left
            shutil.rmtree(path) if path.is_dir() else path.unlink()

    if custom_layout is not None:
        layout = out / "capture.layout.json"
        layout.write_bytes(custom_layout)

    def library(name: str, module: str, target: Path) -> None:
        """A set of textures: one cached step."""
        start = time.perf_counter()
        key_now = lambda: cache.key(name, [module], profile=profile) if cache else None
        key = key_now()
        if cache.get(key, target):
            return done(name, start, cached=True)
        stage(name, [python, "-m", f"af_producer.{module}", "--profile", profile, "--out", str(target)], ROOT / "producer", behind=True)
        forget()
        if key_now() == key:                                    # nobody changed the sources while they were being used
            cache.put(key, target, [path.relative_to(target) for path in _files(target)], name)

    surfaces, extra, workers = out / "surfaces", [], ["--workers", str(min(jobs, 4))]
    tasks = [lambda: library("materials", "materials", materials)]
    sys.path[:0] = [str(ROOT / "contracts"), str(ROOT / "scenes")]
    from af_scenes.layout import placed_parts, read_layout
    plan = read_layout(layout); structures, tiles = plan.get("structures"), {item["assetId"] for item in plan["tileSets"]}
    if FJORD in tiles:
        tasks.insert(0, lambda: stage("producer", [python, "-m", "af_producer", "build", "--profile", profile, "--out", str(built), *workers],
                                      ROOT / "producer", timings=built / "timings.json"))
    if structures:
        wanted = sorted({item["assetId"] for item in structures["placements"]} | {"AF-PROP-001" for item in structures["placements"] if "fill" in item} | (set() if FJORD in tiles else tiles))     # other ground comes from there too
        tasks += [lambda: stage("structures", [python, "-m", "af_producer.structures", "--profile", profile, "--out", str(built), *workers,
                                               *(x for asset in wanted for x in ("--asset", asset)),
                                               *(x for asset, parts in placed_parts(structures).items() for part in parts for x in ("--part", f"{asset}/{part}"))],
                                ROOT / "producer", behind=True, timings=built / "timings-structures.json"),
                  lambda: library("surfaces", "structures.textures", surfaces)]
        extra = ["--surfaces", str(surfaces)]
    run.together(tasks, jobs)
    composed = json.loads(stage("compose", [
        python, "-m", "af_scenes", "compose", "--layout", str(layout), "--built", str(built), "--materials", str(materials),
        "--commit", commit, "--store", str(store), "--registry", str(registry), "--profile", profile,
        *extra, *(["--dirty"] if changes else [])], ROOT / "scenes"))
    revision, checked = composed["revision"], {}
    descriptors = [str(store / name / value / "descriptor.json") for name, value in composed["revisions"].items()]
    run.together([
        lambda: checked.update(json.loads(stage("clearance", [python, "-m", "af_scenes", "check", "--scene", descriptors[-1],
                                                              "--layout", str(layout), "--built", str(built)], ROOT / "scenes"))),
        lambda: stage("validate", [python, "-m", "af_contracts", "validate", "--with-files", *descriptors], ROOT / "contracts")], jobs)
    stage("package", ["node", str(ROOT / "runtime" / "tools" / "package.mjs"), "--store", str(store), "--registry", str(registry),
                      "--scene", scene, "--revision", revision, "--out", str(package)], ROOT / "runtime")
    results = {"revisions": composed["revisions"], "instances": composed["instances"], "clearance": checked}
    if cache and steps:
        cache.trim(since=clock)
    elif cache:
        start = time.perf_counter()
        saved.write_text(json.dumps(results), encoding="utf-8")
        forget()
        if whole_key() == whole:
            cache.put(whole, out, [path.relative_to(out) for path in _files(out)], f"{scene} {profile} {commit}")
        saved.unlink()
        cache.trim()
        done("store", start)
    return report(results)


def cache_directory(argument: Path | None) -> Path:
    """--cache, else AF_CACHE, else the user's cache directory."""
    return argument or Path(os.environ.get("AF_CACHE") or Path(os.environ.get("XDG_CACHE_HOME") or Path.home() / ".cache") / "arctic-factory")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0], allow_abbrev=False)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--scene", choices=SCENES, default=SCENES[0])
    parser.add_argument("--profile", choices=("fixture", "full"), default="full")
    parser.add_argument("--allow-dirty", action="store_true", help="build uncommitted work and say so in the report and every descriptor")
    parser.add_argument("--small", action="store_true", help="also write package-small, for games to load")
    parser.add_argument("--camera-plan", type=Path, help="append validated world-space DEV cameras from JSON")
    parser.add_argument("--decoration-plan", type=Path, help="append baseline-bound decorative proposals for DEV review only")
    parser.add_argument("--cache", type=Path, help="directory of finished steps; default AF_CACHE or ~/.cache/arctic-factory")
    parser.add_argument("--steps", action="store_true", help="keep only the steps of this build in the cache, for a cache that goes from runner to runner")
    parser.add_argument("--no-cache", action="store_true", help="make everything and keep nothing, as a test of reproducibility must")
    parser.add_argument("--jobs", type=int, help="processes side by side; default the number of CPUs, 1 when less than 7 GB of memory is free")
    arguments = parser.parse_args()
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))     # so that the stages are stopped too
    try:
        report = build(arguments.out, arguments.profile, arguments.allow_dirty, arguments.scene,
                       None if arguments.no_cache else cache_directory(arguments.cache), arguments.jobs, arguments.small, steps=arguments.steps, camera_plan=arguments.camera_plan, decoration_plan=arguments.decoration_plan)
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
