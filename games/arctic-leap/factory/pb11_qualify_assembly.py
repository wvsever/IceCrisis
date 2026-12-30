"""Qualify actual PB-11 assembly output without publishing or selecting stages."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile

import produce


def require(ok, message):
    if not ok:
        raise ValueError(message)


def qualify(root, head, variant, blender):
    report = json.loads((root / "assembly.json").read_text())
    require(report["head"] == head and report["variant"] == variant, "Assembly identity mismatch")
    folder = root / "candidate"
    require(set(p.name for p in folder.iterdir()) == {"master.blend", "model.glb"}, "Unexpected draft inventory")
    for name in ("master.blend", "model.glb"):
        p = folder / name
        require(not p.is_symlink() and p.is_file() and
                report["files"][name] == {"bytes": p.stat().st_size, "sha256": produce.sha(p)},
                "Assembly byte mismatch: " + name)
    # Verify from a fresh Blender process and an isolated home, preserving the original pair.
    with tempfile.TemporaryDirectory(prefix="pb11-export-") as tmp:
        home, exported = Path(tmp) / "home", Path(tmp) / "again.glb"
        home.mkdir()
        produce.blender_worker(blender, home, "--asset", "polar-bear-cub", "--folder", folder, "--reexport", exported)
        require(exported.read_bytes() == (folder / "model.glb").read_bytes(), "Fresh re-export differs")
    descriptor = produce.describe("polar-bear-cub", folder, report["facts"],
                                  "IceCrisis Arctic Leap Factory", "Proprietary - IceCrisis project")
    (folder / "candidate.json").write_text(json.dumps(descriptor, indent=2, sort_keys=True) + "\n")
    exact = root / descriptor["revision"]
    folder.rename(exact)
    metrics = json.loads(produce.node(produce.VALIDATE, exact, "polar-bear-cub"))
    require(metrics["id"] == "polar-bear-cub" and metrics["revision"] == descriptor["revision"]
            and not metrics["dependencies"], "Unexpected candidate identity or dependency closure")
    receipt = {"head": head, "variant": variant, "revision": descriptor["revision"],
               "sourceSha256": descriptor["source"]["sha256"], "runtimeSha256": descriptor["runtime"]["sha256"],
               "freshReexport": True, "structural": metrics, "artisticAcceptance": False,
               "runtimeAcceptance": False, "published": False}
    (root / "qualification.json").write_text(json.dumps(receipt, indent=2) + "\n")
    return exact / "model.glb", descriptor["runtime"]["sha256"]


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--head", required=True)
    p.add_argument("--root", type=Path, required=True)
    p.add_argument("--blender", type=Path, required=True)
    args = p.parse_args()
    require(subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=produce.REPOSITORY, text=True).strip() == args.head,
            "Checkout mismatch")
    root = args.root.resolve()
    require(not root.is_relative_to(produce.REPOSITORY), "External review directory required")
    base = qualify(root / "baseline", args.head, "baseline", args.blender.resolve())
    next_ = qualify(root / "integrated", args.head, "integrated", args.blender.resolve())
    result = subprocess.run(["node", str(produce.HERE / "pb11_compatibility.cjs"),
                             str(base[0]), base[1], str(next_[0]), next_[1]],
                            text=True, capture_output=True, timeout=180)
    (root / "compatibility.json").write_text(result.stdout)
    require(result.returncode in (0, 2), "Incompatible or invalid assembly: " + result.stderr + result.stdout)
    comparison = json.loads(result.stdout)
    require(comparison["baseSha256"] == base[1] and comparison["nextSha256"] == next_[1],
            "Compatibility receipt identity mismatch")
    print("Technical draft generated; compatibility:", comparison["status"])
    print("Review-required changes are not cleared by this run; no stage nomination.")


if __name__ == "__main__":
    main()
