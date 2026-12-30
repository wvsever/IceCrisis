"""Verify the PB-02 matched review artifact contract, not artistic acceptance."""
import argparse
import hashlib
import json
from pathlib import Path
import struct

VIEWS = ("front", "side", "rear", "three-quarter")
FILES = {"master.blend", "model.glb"} | {
    f"{view}-{mode}.png" for view in VIEWS for mode in ("clay", "coat")
}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def verify(root, head, variant):
    report = json.loads((root / "report.json").read_text())
    require(report["head"] == head and report["variant"] == variant, "Wrong revision or variant")
    require(set(report["hashes"]) == FILES, "Incomplete or unexpected evidence inventory")
    require({p.name for p in root.iterdir()} == FILES | {"report.json"}, "Unexpected files")
    require(report["facts"]["report"]["blender"].startswith("4.5.14"), "Wrong Blender version")
    for name in sorted(FILES):
        path = root / name
        require(path.is_file() and not path.is_symlink(), f"Not a regular artifact: {name}")
        with path.open("rb") as stream:
            require(hashlib.file_digest(stream, "sha256").hexdigest() == report["hashes"][name],
                    f"Hash mismatch: {name}")
            stream.seek(0)
            prefix = stream.read(24)
        if name.endswith(".png"):
            require(prefix[:8] == b"\x89PNG\r\n\x1a\n" and prefix[12:16] == b"IHDR"
                    and struct.unpack(">II", prefix[16:24]) == (1100, 900), f"Invalid PNG header: {name}")
        elif name.endswith(".glb"):
            require(len(prefix) >= 12 and prefix[:4] == b"glTF" and
                    struct.unpack("<II", prefix[4:12]) == (2, path.stat().st_size), "Invalid GLB header")
        else:
            require(prefix.startswith(b"BLENDER"), "Not an uncompressed Blender master")
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--head", required=True)
    parser.add_argument("--variant", choices=("baseline","pb02","pb02-v2"))
    parser.add_argument("--candidate", choices=("pb02","pb02-v2"), default="pb02")
    args = parser.parse_args()
    if args.variant:
        verify(args.root, args.head, args.variant)
    else:
        baseline = verify(args.root / "baseline", args.head, "baseline")
        candidate = verify(args.root / args.candidate, args.head, args.candidate)
        require(baseline["hashes"]["model.glb"] != candidate["hashes"]["model.glb"],
                "Candidate GLB identical to baseline")
        print("Matched evidence verified; topology, pose, anatomy and independent acceptance remain open.")


if __name__ == "__main__":
    main()
