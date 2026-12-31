"""Render saved PB-11 masters without rebuilding assets or publishing qualification."""
import argparse
import json
import os
from pathlib import Path
import sys
import time

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import pb11_render_benchmark as benchmark

PROFILES = {
    "reference": {"prefilter": "ACCURATE", "candidate": False,
                  "purpose": "reference-reproduction"},
    "fast-preview": {"prefilter": "FAST", "candidate": True,
                     "purpose": "diagnostic-preview-only"},
}
VARIANTS = ("integrated", "frost")
EXPECTED = {f"{view}-{mode}.png" for view in benchmark.assembly.RENDER_FILES
            for mode in benchmark.assembly.RENDER_MODES}
require = benchmark.require


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expected-head", required=True)
    parser.add_argument("--source-head", required=True)
    parser.add_argument("--assembly-root", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--profile", choices=tuple(PROFILES), default="reference")
    parser.add_argument("--variant", choices=("both", *VARIANTS), default="both")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    require(benchmark.bpy.app.version == (4, 5, 14), "Use pinned Blender 4.5.14")
    require(benchmark.assembly.git("rev-parse", "HEAD") == args.expected_head
            and not benchmark.assembly.git("status", "--porcelain"), "Exact clean checkout required")
    require(sys.platform.startswith("linux") and len(os.sched_getaffinity(0)) >= 4,
            "Measured profiles require four allocated Linux CPU slots")
    quota_path = Path("/sys/fs/cgroup/cpu.max")
    if quota_path.exists():
        quota, period = quota_path.read_text().split()
        require(quota == "max" or int(quota) >= 4 * int(period),
                "Measured profiles require four CPU quota slots")
    root, out = args.assembly_root.resolve(), args.out.resolve()
    require(not root.is_relative_to(benchmark.assembly.REPO), "Inputs must be external")
    require(not out.exists() and not out.is_relative_to(benchmark.assembly.REPO)
            and not out.is_relative_to(root) and not root.is_relative_to(out),
            "Use a fresh output directory separate from source inputs and checkout")
    require(out.name == args.profile, "Output directory must identify explicit profile")
    inputs = benchmark.resolve_masters(root, args.source_head)
    profile = PROFILES[args.profile]
    out.mkdir(parents=True)
    result = {"schemaVersion": 1, "kind": "pb11-saved-master-inspection",
              "profile": args.profile, "purpose": profile["purpose"],
              "qualification": False, "artisticAcceptance": False,
              "stagePromotionAuthorized": False,
              "head": args.expected_head, "sourceHead": args.source_head,
              "blender": benchmark.bpy.app.version_string,
              "cpuAffinity": sorted(os.sched_getaffinity(0)),
              "variants": {}}
    started = time.perf_counter()
    for variant in VARIANTS if args.variant == "both" else (args.variant,):
        master, master_sha = inputs[variant]
        folder = out / variant
        record = benchmark.capture(master, folder, profile["candidate"], 4, False, 8,
                                   "fast-prefilter" if profile["candidate"] else "standard")
        require(record["engine"] == "CYCLES" and record["device"] == "CPU"
                and record["samples"] == 8 and record["seed"] == 0
                and record["sceneThreads"] == 4 and record["denoising"]
                and record["denoisingPrefilter"] == profile["prefilter"]
                and record["adaptiveSampling"] and record["adaptiveMinSamples"] == 0
                and abs(record["adaptiveThreshold"] - 0.01) < 1e-6,
                "Unexpected inspection settings")
        require(set(record["facts"]["files"]) == EXPECTED
                and {p.name for p in (folder / "renders").iterdir()} == EXPECTED,
                "Unexpected inspection inventory")
        for name in sorted(EXPECTED):
            path = folder / "renders" / name
            benchmark.read_pixels(path)
            require(benchmark.digest(path) == record["facts"]["files"][name]["sha256"],
                    "Inspection image hash mismatch")
        require(benchmark.digest(master) == master_sha, "Input master changed")
        # Never pass off a preview as the original PB-11 visual evidence profile.
        record["facts"]["profile"] = "perf02-" + args.profile + "-v1"
        record["facts"]["kind"] = "offline-saved-master-inspection"
        record["facts"]["qualification"] = False
        record["masterSHA256"] = master_sha
        result["variants"][variant] = record
    result["wallSeconds"] = time.perf_counter() - started
    (out / "inspection.json").write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")
    print(f"Completed {args.profile} saved-master inspection; no qualification or stage promotion.")


if __name__ == "__main__":
    main()
