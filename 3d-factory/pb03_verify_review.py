"""Fail closed on missing, stale or damaged PB-03 review artifacts."""
import argparse
import hashlib
import json
from pathlib import Path
import struct
import zlib

EXPECTED = {f"{v}-{a}-{m}.png" for v in ("baseline", "pb03")
            for a in ("front", "side", "three-quarter") for m in ("clay", "wire")}


def check_png(data):
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("Invalid PNG signature")
    offset, dimensions, has_data = 8, None, False
    while offset + 12 <= len(data):
        size, kind = struct.unpack_from(">I4s", data, offset)
        end = offset + 12 + size
        if end > len(data):
            raise ValueError("Truncated PNG chunk")
        payload = data[offset + 8:end - 4]
        if zlib.crc32(kind + payload) != struct.unpack_from(">I", data, end - 4)[0]:
            raise ValueError("PNG CRC mismatch")
        if offset == 8:
            if kind != b"IHDR" or size != 13:
                raise ValueError("Missing PNG header")
            dimensions = struct.unpack_from(">II", payload)
        if kind == b"IDAT" and size:
            has_data = True
        if kind == b"IEND":
            if size or end != len(data) or not has_data or dimensions != (1600, 1600):
                raise ValueError("Incomplete or wrong-size PNG")
            return
        offset = end
    raise ValueError("Missing PNG terminator")


def verify(root, head):
    root = Path(root)
    report = json.loads((root / "report.json").read_text())
    if report.get("schema") != "pb03-envelope-review-v1" or report.get("head") != head:
        raise ValueError("Stale or unknown report")
    if report.get("engine") != "CYCLES" or report.get("device") != "CPU":
        raise ValueError("Wrong render profile")
    if report.get("step_m") != .004 or not str(report.get("blender", "")).startswith("4.5.14"):
        raise ValueError("Wrong sampling or Blender version")
    variants = report.get("variants", {})
    if set(variants) != {"baseline", "pb03"} or any(
        type(row.get(k)) is not int or row[k] <= 0
        for row in variants.values() for k in ("vertices", "quads")
    ):
        raise ValueError("Incomplete geometry counts")
    images = report.get("images", {})
    if set(images) != EXPECTED or {p.name for p in root.iterdir()} != EXPECTED | {"report.json"}:
        raise ValueError("Incomplete or unexpected image inventory")
    for name, meta in images.items():
        data = (root / name).read_bytes()
        check_png(data)
        if len(data) != meta.get("bytes") or hashlib.sha256(data).hexdigest() != meta.get("sha256"):
            raise ValueError(f"Image hash mismatch: {name}")
    # Identical comparison images cannot establish an observable correction.
    for name in EXPECTED:
        if name.startswith("baseline-"):
            other = "pb03-" + name.removeprefix("baseline-")
            if images[name]["sha256"] == images[other]["sha256"]:
                raise ValueError(f"Identical baseline/candidate bytes: {name}")
    return len(images)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True, type=Path)
    parser.add_argument("--head", required=True)
    args = parser.parse_args()
    print(f"Verified {verify(args.root, args.head)} matched PNGs at {args.head}; artistic review pending")
