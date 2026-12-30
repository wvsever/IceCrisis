"""Fixed DEV review inventory and evidence checks (no Blender dependency)."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import struct

PROFILE = "pb08-dev-groom-v1"
RESOLUTION = 512
# Author-space centre (before SHIFT/reach), Blender viewing direction, extent m.
VIEWS = {
    "side": ((0, .40, 0), (1, 0, .03), 1.65),
    "face": ((0, .66, .53), (1, -1, .10), .30),
    "ear": ((.092, .733, .354), (1, -1, .25), .14),
    "shoulder": ((.10, .53, .18), (1, -.2, .08), .45),
    "back": ((.10, .63, -.14), (1, .1, .5), .40),
    "belly": ((.07, .32, -.08), (1, 0, -.2), .45),
    "forepaw": ((.118, .07, .21), (1, -1, .35), .24),
}
MODES = ("cards-on", "cards-off", "clay")
FILES = {"master.blend", "model.glb", "groom-statistics.json"} | {
    f"{view}-{mode}.png" for view in VIEWS for mode in MODES
}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def verify(root, head):
    root = Path(root)
    report = json.loads((root / "report.json").read_text())
    require(report.get("head") == head and report.get("profile") == PROFILE,
            "Wrong review identity")
    require(report.get("stage") == "DEV_COMPONENT_REVIEW", "Wrong review stage")
    require(report.get("blender") == "4.5.14", "Wrong Blender version")
    require(report.get("runtimeShellsMeasured") is False
            and report.get("wetSnowMeasured") is False
            and report.get("artisticAcceptance") is False, "Unqualified evidence claim")
    require(set(report["files"]) == FILES, "Incomplete evidence inventory")
    require({p.name for p in root.iterdir()} == FILES | {"report.json"},
            "Unexpected review files")
    require(set(report["views"]) == set(VIEWS), "Missing camera witnesses")
    for name in sorted(FILES):
        path = root / name
        require(path.is_file() and not path.is_symlink(), f"Not a regular file: {name}")
        facts = report["files"][name]
        require(path.stat().st_size == facts["bytes"] and sha(path) == facts["sha256"],
                f"Evidence identity mismatch: {name}")
        with path.open("rb") as stream:
            prefix = stream.read(24)
        if name.endswith(".png"):
            require(len(prefix) == 24 and prefix[:8] == b"\x89PNG\r\n\x1a\n"
                    and prefix[12:16] == b"IHDR"
                    and struct.unpack(">II", prefix[16:24]) == (RESOLUTION, RESOLUTION),
                    f"Invalid PNG: {name}")
        elif name.endswith(".glb"):
            require(len(prefix) >= 12 and prefix[:4] == b"glTF"
                    and struct.unpack("<II", prefix[4:12]) == (2, path.stat().st_size),
                    "Invalid GLB header")
        elif name.endswith(".blend"):
            require(prefix.startswith(b"BLENDER"), "Missing uncompressed master")
    stats = json.loads((root / "groom-statistics.json").read_text())
    require(stats.get("units") == "metres" and stats.get("cardTriangles") == 13800
            and stats.get("cardVertices") == 20700, "Unexpected groom geometry budget")
    require(stats.get("bodyVertices", 0) > 0 and set(stats["regions"]) ==
            {"face", "neck", "upper-trunk", "lower-trunk", "limbs", "paws"},
            "Incomplete regional statistics")
    require(sum(v["vertices"] for v in stats["regions"].values()) == stats["bodyVertices"],
            "Regional counts do not reconcile")
    for name, row in stats["regions"].items():
        require(0 < row["vertices"] and 0 <= row["zeroTips"] <= row["vertices"],
                f"Invalid region counts: {name}")
        q = row["tipLengthP05P50P95Max"]
        require(len(q) == 4 and all(math.isfinite(x) and x >= 0 for x in q)
                and q == sorted(q), f"Invalid length distribution: {name}")
        require(0 <= row["meanDryClumping"] <= 1, f"Invalid clumping: {name}")
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True, type=Path)
    parser.add_argument("--head", required=True)
    args = parser.parse_args()
    verify(args.root, args.head)
    print("Exact-head DEV evidence inventory verified; artistic/runtime acceptance remains open.")
