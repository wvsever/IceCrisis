"""Paired CPU benchmark of the actual Factory material producers.

Run from any directory in a Git checkout with NumPy installed:
  python arctic-factory/tests/benchmark_materials.py --profile full --threads 2 --repeats 3 --out /tmp/afr11-materials.json
Only the two AFR-11 modules are reverted in the baseline snapshot.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import statistics
import subprocess
import sys
import tarfile
import tempfile
import time

ROOT = Path(__file__).resolve().parents[2]
BASELINE = "01e98b0d3157df5b2ad52fc6856b3cc368484f9c"
PACKAGE = "arctic-factory/producer/af_producer"
MODULES = ("materials_noise.py", "materials_png.py")
LIBRARIES = {
    "AF-MATERIAL-001": ("af_producer.materials", 1),
    "AF-MATERIAL-002": ("af_producer.structures.textures", 11),
}
CHILD = """
import importlib, json, resource, sys, zlib
import numpy
from pathlib import Path
module, profile, seed, threads, out, receipt = sys.argv[1:]
importlib.import_module(module).write_library(out, profile, int(seed), int(threads))
rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
Path(receipt).write_text(json.dumps({
    "peakRssMiB": rss / (1048576 if sys.platform == "darwin" else 1024),
    "python": sys.version, "numpy": numpy.__version__, "zlib": zlib.ZLIB_RUNTIME_VERSION,
}), encoding="utf-8")
"""


def git(*args):
    return subprocess.check_output(["git", "-C", str(ROOT), *args])


def inventory(directory):
    """Verify every declared map and refuse missing, extra or changed files."""
    manifest = json.loads((directory / "materials.json").read_text(encoding="utf-8"))
    expected = {"materials.json"}
    files = {}
    for p in sorted(directory.rglob("*")):
        if p.is_file():
            with p.open("rb") as stream:
                digest = hashlib.file_digest(stream, "sha256").hexdigest()
            files[p.relative_to(directory).as_posix()] = {"bytes": p.stat().st_size, "sha256": digest}
    if not manifest["materials"]:
        raise ValueError("empty material library")
    for material in manifest["materials"]:
        if len(material["maps"]) != 4:
            raise ValueError("expected four material maps")
        for entry in material["maps"].values():
            name = entry["path"]
            if name in expected or not name.endswith(".png"):
                raise ValueError(f"duplicate or non-PNG map: {name}")
            expected.add(name)
            if files.get(name) != {"bytes": entry["bytes"], "sha256": entry["sha256"]}:
                raise ValueError(f"missing or incorrect map: {name}")
    if set(files) != expected:
        raise ValueError("unexpected files in generated library")
    return files


def differences(a, b):
    return sorted(name for name in a.keys() | b.keys() if a.get(name) != b.get(name))


def snapshot(root, revision):
    """Extract the exact tracked producer and sources, not the live working tree."""
    archive = root / "snapshot.tar"
    with archive.open("wb") as stream:
        subprocess.run(["git", "-C", str(ROOT), "archive", revision, PACKAGE,
                        "arctic-factory/sources"], stdout=stream, check=True)
    target = root / "candidate"
    target.mkdir()
    with tarfile.open(archive) as tar:
        tar.extractall(target, filter="data")
    archive.unlink()
    baseline = root / "baseline"
    shutil.copytree(target, baseline)
    for name in MODULES:
        (baseline / PACKAGE / name).write_bytes(git("show", f"{BASELINE}:{PACKAGE}/{name}"))
    return {"candidate": target, "baseline": baseline}


def sample(root, variant, library, profile, threads, output):
    module, seed = LIBRARIES[library]
    env = os.environ.copy()
    # Do not let an external producer cache or PYTHONPATH contaminate the pair.
    for name in ("AF_CACHE", "PYTHONPATH", "PYTHONHOME"):
        env.pop(name, None)
    env.update(PYTHONDONTWRITEBYTECODE="1", PYTHONNOUSERSITE="1",
               OPENBLAS_NUM_THREADS="1", OMP_NUM_THREADS="1", MKL_NUM_THREADS="1")
    receipt = output.parent / (output.name + ".json")
    start = time.perf_counter()
    subprocess.run([sys.executable, "-c", CHILD, module, profile, str(seed),
                    str(threads), str(output), str(receipt)],
                   cwd=root / "arctic-factory/producer", env=env, check=True, timeout=600)
    elapsed = time.perf_counter() - start
    result = json.loads(receipt.read_text(encoding="utf-8"))
    result.update(variant=variant, seconds=elapsed, seed=seed, files=inventory(output))
    shutil.rmtree(output)
    receipt.unlink()
    return result


def compare(samples):
    reference = samples[0]["files"]
    changed = sorted({name for s in samples[1:] for name in differences(reference, s["files"])})
    variants = {}
    for variant in ("baseline", "candidate"):
        group = [s for s in samples if s["variant"] == variant]
        if not group:
            raise ValueError("incomplete benchmark pair")
        variants[variant] = {
            "count": len(group),
            "medianSeconds": statistics.median(s["seconds"] for s in group),
            "medianPeakRssMiB": statistics.median(s["peakRssMiB"] for s in group),
        }
    return {"identical": not changed, "changedFiles": changed,
            "fileCount": len(reference), "bytes": sum(x["bytes"] for x in reference.values()),
            "variants": variants}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--profile", choices=("fixture", "full"), default="full")
    parser.add_argument("--threads", type=int, choices=range(1, 5), default=2)
    parser.add_argument("--repeats", type=int, choices=range(1, 4), default=1)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    out = args.out.resolve()
    if out.is_relative_to(ROOT) or out.exists():
        parser.error("--out must be a new file outside the repository")
    revision = git("rev-parse", "HEAD").decode().strip()
    subprocess.run(["git", "-C", str(ROOT), "merge-base", "--is-ancestor", BASELINE, revision], check=True)
    report = {
        "schemaVersion": 1, "candidateCommit": revision, "baselineModulesCommit": BASELINE,
        "baselineKind": "current recipes and sources with only two original modules restored",
        "modules": {name: {variant: git("rev-parse", f"{ref}:{PACKAGE}/{name}").decode().strip()
                          for variant, ref in (("baseline", BASELINE), ("candidate", revision))}
                    for name in MODULES},
        "profile": args.profile, "threads": args.threads, "repeats": args.repeats,
        "host": {"system": str(os.uname()), "cpuCount": os.cpu_count(),
                 "availableCpus": len(os.sched_getaffinity(0)) if hasattr(os, "sched_getaffinity") else None},
        "peakRssMethod": "fresh producer process ru_maxrss, includes its material worker threads",
        "wallMethod": "fresh process wall time including import and generation; excludes hash verification",
        "libraries": {}, "status": "incomplete",
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    try:
        with tempfile.TemporaryDirectory(prefix="afr11-materials-") as tmp:
            root = Path(tmp)
            roots = snapshot(root, revision)
            for library in LIBRARIES:
                entry = {"samples": []}
                report["libraries"][library] = entry
                for repeat in range(args.repeats):
                    order = ("baseline", "candidate") if repeat % 2 == 0 else ("candidate", "baseline")
                    for variant in order:
                        result = sample(roots[variant], variant, library, args.profile,
                                        args.threads, root / f"{library}-{repeat}-{variant}")
                        entry["samples"].append(result)
                        print(library, variant, f"{result['seconds']:.2f} s",
                              f"{result['peakRssMiB']:.1f} MiB", flush=True)
                entry["comparison"] = compare(entry["samples"])
        report["status"] = ("identical" if all(x["comparison"]["identical"]
                            for x in report["libraries"].values()) else "different")
    finally:
        out.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(f"Report: {out} ({report['status']})", flush=True)
    return 0 if report["status"] == "identical" else 1


if __name__ == "__main__":
    sys.exit(main())
