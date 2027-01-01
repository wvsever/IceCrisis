#!/usr/bin/env python3
"""Compare original Last Bear Standing capture inventories on an exact checkout."""
import hashlib
import json
import math
from pathlib import Path
import struct
import sys

CASES = ("start", "sunward", "close", "jump", "swim", "crack", "storm", "above")
SIZE = (1280, 720)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read(path):
    return json.loads(path.read_text())


def index(items, key, expected):
    indexed = {item[key]: item for item in items}
    require(len(items) == len(indexed) == len(expected) and set(indexed) == set(expected),
            f"Missing, extra or duplicate {key}")
    return indexed


def finite(value):
    return type(value) in (float, int) and math.isfinite(value) and value >= 0


def verify(root, mode, commit):
    folder = root / "last-bear-standing"
    record, part = read(folder / "record.json"), read(folder / "part.json")
    require(record["commit"] == part["commit"] == commit, "Wrong checkout")
    require(record["changed"] is False and part["changed"] == [], "Dirty capture checkout")
    require(part["good"] is True and part["part"] == "last-bear-standing", "Incomplete baseline")
    require(record["backend"] == "webgpu" and record["graphics"] == "software", "Wrong capture configuration")
    require((record["width"], record["height"]) == SIZE, "Wrong viewport")
    pictures = index(record["pictures"], "id", CASES)
    files = index(part["pictures"], "file", [case + ".png" for case in CASES])
    require({p.name for p in folder.glob("*.png")} == set(files), "Unexpected PNG inventory")
    for case, picture in pictures.items():
        name = case + ".png"
        data = (folder / name).read_bytes()
        require(data[:8] == b"\x89PNG\r\n\x1a\n" and data[12:16] == b"IHDR", "Not a PNG: " + name)
        require(struct.unpack(">II", data[16:24]) == SIZE, "Wrong PNG dimensions: " + name)
        digest = hashlib.sha256(data).hexdigest()
        entry = files[name]
        require((entry["width"], entry["height"]) == SIZE and entry["bytes"] == len(data), "Wrong PNG metadata")
        require(digest == picture["sha256"] == entry["sha256"], "Wrong PNG digest: " + name)
        require(picture["backend"] == "webgpu" and picture["done"] is True and not picture["problems"],
                "Unverified actual backend or case: " + case)
        require(all(type(picture[k]) is int and picture[k] >= 0 for k in ("tick", "bear", "calls", "triangles")),
                "Missing case witness: " + case)
    ledger = record["orchestration"]
    require(ledger["mode"] == mode and ledger["requested"] == list(CASES), "Wrong experiment")
    require(ledger["lanes"] == 2 and ledger["contexts"] == len(CASES) and ledger["failed"] == 0,
            "Incomplete isolation or failed capture")
    require(ledger["launches"] == (2 if mode == "process-reuse" else len(CASES)), "Wrong launch count")
    require(ledger["frames"] == 3 and ledger["lens"] == 58, "Changed frame or lens setting")
    require(finite(ledger["elapsedMs"]) and ledger["elapsedMs"] > 0, "Invalid wall time")
    timings = index(ledger["timings"], "id", CASES)
    for timing in timings.values():
        require(timing["success"] is True and timing["lane"] in (0, 1), "Failed case timing")
        require(all(finite(timing[key]) for key in ("launchMs", "contextMs", "readyMs", "screenshotMs",
                                                  "verifyMs", "cleanupMs", "elapsedMs")), "Invalid phase timing")
    return pictures, ledger


def compare(fresh, reuse, commit):
    before, a = verify(fresh, "fresh-process", commit)
    after, b = verify(reuse, "process-reuse", commit)
    cases = []
    for case in CASES:
        left, right = before[case], after[case]
        require(all(left[k] == right[k] for k in ("tick", "bear", "calls", "triangles", "gpu")),
                "Changed render witness: " + case)
        cases.append({"id": case, "freshSha256": left["sha256"], "reuseSha256": right["sha256"],
                      "sameBytes": left["sha256"] == right["sha256"]})
    return {"schema": 1, "commit": commit, "actualBackend": "webgpu", "size": list(SIZE),
            "fresh": a, "reuse": b, "cases": cases,
            "sessionDeltaMs": a["elapsedMs"] - b["elapsedMs"],
            "sessionReductionPercent": 100 * (1 - b["elapsedMs"] / a["elapsedMs"]),
            "limitations": ["One paired observation, not P50/P95 or physical GPU performance.",
                            "Pixel equivalence is checked separately by baseline.mjs compare."]}


if __name__ == "__main__":
    if len(sys.argv) != 5:
        raise SystemExit("usage: compare-orchestration.py FRESH REUSE COMMIT REPORT")
    fresh, reuse, commit, report = sys.argv[1:]
    result = compare(Path(fresh), Path(reuse), commit)
    with Path(report).open("x") as stream:
        json.dump(result, stream, indent=2)
        stream.write("\n")
    print(f"Fresh {result['fresh']['elapsedMs']:.0f} ms; reuse {result['reuse']['elapsedMs']:.0f} ms; "
          f"reduction {result['sessionReductionPercent']:.1f}% (one pair)")
