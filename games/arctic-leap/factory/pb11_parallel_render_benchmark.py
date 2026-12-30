"""Measure independent matched camera groups without rebuilding model geometry."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import subprocess
import sys
import time

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import pb11_render_benchmark as benchmark

VARIANTS = ("integrated", "frost")
EXPECTED = {f"{view}-{mode}.png" for view in benchmark.assembly.RENDER_FILES
            for mode in benchmark.assembly.RENDER_MODES}
require = benchmark.require


def worker(args, trial, profile, variant, cpus):
    root = trial / profile
    output = root / variant
    script = Path(benchmark.__file__).resolve()
    env = dict(os.environ, OPENBLAS_NUM_THREADS="1")
    command = ["taskset", "-c", ",".join(map(str, cpus)),
               benchmark.bpy.app.binary_path, "-b", "--factory-startup",
               "--disable-autoexec", "--python-exit-code", "1",
               "-P", str(script), "--",
               "--expected-head", args.expected_head,
               "--source-head", args.source_head,
               "--assembly-root", str(args.assembly_root),
               "--out", str(output), "--threads", str(len(cpus)),
               "--worker-variant", variant, "--worker-profile", profile]
    with (root / f"{variant}.log").open("w") as stream:
        subprocess.run(command, env=env, stdout=stream, stderr=subprocess.STDOUT,
                       check=True, timeout=600)
    record = json.loads((output / "capture.json").read_text())
    require(record["head"] == args.expected_head and record["sourceHead"] == args.source_head
            and record["variant"] == variant and record["profile"] == profile,
            "Worker identity mismatch")
    require(record["cpuAffinity"] == list(cpus)
            and record["sceneThreads"] == len(cpus), "CPU allocation mismatch")
    require(record["samples"] == 8 and record["engine"] == "CYCLES"
            and record["device"] == "CPU", "Qualification settings mismatch")
    require({p.name for p in (output / "renders").iterdir()} == EXPECTED,
            "Incomplete or unexpected worker evidence")
    for name in EXPECTED:
        require(benchmark.digest(output / "renders" / name) ==
                record["facts"]["files"][name]["sha256"], "Worker image hash mismatch")
    return record


def group(args, trial, profile, cpus):
    (trial / profile).mkdir()
    started = time.perf_counter()
    if profile == "control":
        records = {v: worker(args, trial, profile, v, cpus) for v in VARIANTS}
    else:
        partitions = (cpus[:2], cpus[2:])
        with ThreadPoolExecutor(max_workers=2) as pool:
            jobs = {v: pool.submit(worker, args, trial, profile, v, partition)
                    for v, partition in zip(VARIANTS, partitions)}
            records = {v: jobs[v].result() for v in VARIANTS}
    return time.perf_counter() - started, records


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expected-head", required=True)
    parser.add_argument("--source-head", required=True)
    parser.add_argument("--assembly-root", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--threads", type=int, required=True)
    parser.add_argument("--candidate-first", action="store_true")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    require(benchmark.bpy.app.version == (4, 5, 14), "Use pinned Blender")
    require(benchmark.assembly.git("rev-parse", "HEAD") == args.expected_head
            and not benchmark.assembly.git("status", "--porcelain"), "Exact clean checkout required")
    require(args.threads == 4 and len(os.sched_getaffinity(0)) >= 4,
            "This experiment requires four allocated CPU slots")
    cpus = sorted(os.sched_getaffinity(0))[:4]
    # The runner supplies the bounded CPU budget. Pin each worker to its
    # allocated CPUs, including auxiliary native threads; avoid oversubscription.
    args.out = args.out.resolve()
    args.assembly_root = args.assembly_root.resolve()
    require(not args.out.exists() and not args.out.is_relative_to(benchmark.assembly.REPO),
            "Use a fresh external output directory")
    args.out.mkdir(parents=True)
    order = ("candidate", "control") if args.candidate_first else ("control", "candidate")
    results = {p: group(args, args.out, p, cpus) for p in order}
    control_seconds, controls = results["control"]
    candidate_seconds, candidates = results["candidate"]
    variants = {}
    for variant in VARIANTS:
        control, candidate = controls[variant], candidates[variant]
        for key in ("masterSHA256", "engine", "device", "samples", "seed",
                    "adaptiveSampling", "adaptiveThreshold", "adaptiveMinSamples", "denoising"):
            require(control[key] == candidate[key], f"Changed configuration: {key}")
        for key in ("views", "lights", "resolution"):
            require(control["facts"][key] == candidate["facts"][key], f"Changed {key}")
        comparisons = {
            name: benchmark.compare(
                args.out / "control" / variant / "renders" / name,
                args.out / "candidate" / variant / "renders" / name)
            for name in sorted(EXPECTED)}
        variants[variant] = {"control": control, "candidate": candidate,
                             "comparison": comparisons}
    report = {"schemaVersion": 1, "head": args.expected_head,
              "sourceHead": args.source_head, "cpuAllocation": cpus,
              "profileOrder": list(order),
              "candidateProfile": "eight-sample-parallel-variant-workers",
              "controlInspectionSeconds": control_seconds,
              "candidateInspectionSeconds": candidate_seconds,
              "timingScope": "worker group wall time including startup, load, render, hash and worker report",
              "qualification": False, "artisticAcceptance": False,
              "variants": variants,
              "allDecodedPixelsIdentical": all(
                  p["decodedPixelsIdentical"] for v in variants.values()
                  for p in v["comparison"].values())}
    (args.out / "performance.json").write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
    print("Parallel worker experiment complete; review original pairs before adoption.")


if __name__ == "__main__":
    main()
