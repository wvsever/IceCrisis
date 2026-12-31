"""Fixed producer-only image partition and fail-closed evidence reconstruction.

Every worker evaluates the full scene diagnostic sequence. Only its assigned
images invoke Cycles. This keeps animation/effect state and boundary evaluation
independent of partitioning. The coordinator reconstructs the original report
and runs the existing complete scene validation before producing evidence.
"""
import copy
import hashlib
import json
import math
from pathlib import Path
import shutil

from scene_sequence import STAGES
from scene_blend import WEIGHTS
from scene_effects import CONTROL_SAMPLE, EFFECTS

SHARD_COUNT = 2
NAMES = tuple(sorted(
    [f"{i:02d}-{clip}-{j:02d}" for i, clip in enumerate(STAGES) for j in range(3)]
    + [f"blend-{i:02d}-{j:02d}" for i in range(len(STAGES)-1) for j in range(len(WEIGHTS))]
    + ["catch-collision", "material-swatches"]
    + [CONTROL_SAMPLE+"-without-"+k for k in EFFECTS]
))
if len(NAMES) != 44 or len(set(NAMES)) != 44:
    raise ValueError("Producer image partition must cover the canonical 44 views")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def owner(name):
    require(name in NAMES, "Unexpected producer render view: "+name)
    return NAMES.index(name) % SHARD_COUNT


def assigned(shard):
    require(type(shard) is int and 0 <= shard < SHARD_COUNT, "Invalid render shard")
    return {name+".png" for name in NAMES if owner(name) == shard}


def image_rows(report):
    rows = list(report["frames"]) + list(report["blendReviews"]) + [report["materialSwatches"]]
    for frame in report["frames"]:
        require("captureReview" not in frame, "Mapped capture cannot use producer image shards")
        if "collisionOverlay" in frame:
            rows.append(frame["collisionOverlay"])
        rows.extend(frame.get("effectControls", {}).values())
    names = [row["file"] for row in rows]
    require(len(names) == len(set(names)) == len(NAMES)
            and set(names) == {name+".png" for name in NAMES}, "Incomplete or duplicate scheduled view identities")
    return dict(zip(names, rows))


TIMING_KEYS = {"elapsedSeconds", "renderSeconds", "blendSeconds", "surfaceSetupSeconds",
               "transitionDiagnosticSeconds", "peakProcessRSSBytes"}


def comparable(report):
    result = copy.deepcopy(report)
    for row in image_rows(result).values():
        del row["sha256"]
    def strip(value):
        if isinstance(value, dict):
            return {k: strip(v) for k,v in value.items() if k not in TIMING_KEYS and k != "renderShard"}
        if isinstance(value, list):
            return [strip(v) for v in value]
        return value
    return strip(result)


def agree(a, b):
    # Independent runners can differ by roundoff in evaluated float geometry.
    # Preserve exact integer/count/identity comparisons and reject material drift.
    if type(a) is not type(b):
        return False
    if isinstance(a, float):
        return math.isclose(a, b, rel_tol=1e-7, abs_tol=1e-8)
    if isinstance(a, list):
        return len(a) == len(b) and all(agree(x,y) for x,y in zip(a,b))
    if isinstance(a, dict):
        return a.keys() == b.keys() and all(agree(a[k],b[k]) for k in a)
    return a == b


def load_shard(folder, shard, input_digest, expected_profile):
    require(folder.is_dir() and not folder.is_symlink(), "Missing scene shard")
    files = list(folder.iterdir())
    expected = assigned(shard)
    require({p.name for p in files} == expected | {"render.json"}
            and all(p.is_file() and not p.is_symlink() for p in files), "Missing, extra or unsafe shard files")
    report = json.loads((folder/"render.json").read_text())
    require(type(report.get("renderShard")) is int and report["renderShard"] == shard
            and report["sceneInputSHA256"] == input_digest
            and report["renderProfile"] == expected_profile
            and report["synthetic"] is False and report["artisticAcceptance"] is False
            and report["runtimeAcceptance"] is False, "Shard identity, profile or authority mismatch")
    rows = image_rows(report)
    for name,row in rows.items():
        seconds = row["renderSeconds"]
        require(type(seconds) in (float,int) and math.isfinite(seconds) and seconds >= 0,
                "Invalid render timing")
        if name in expected:
            require(hashlib.sha256((folder/name).read_bytes()).hexdigest() == row["sha256"],
                    "Shard image digest mismatch: "+name)
        else:
            require(row["sha256"] is None and seconds == 0, "Shard claims an unassigned image")
    require(type(report["peakProcessRSSBytes"]) is int and report["peakProcessRSSBytes"] > 0
            and type(report["elapsedSeconds"]) in (float,int)
            and math.isfinite(report["elapsedSeconds"]) and report["elapsedSeconds"] >= 0,
            "Invalid shard resource evidence")
    return report


def merge(folders, out, input_digest, expected_profile):
    require(len(folders) == SHARD_COUNT and not out.exists(), "Invalid shard merge destination or count")
    reports = [load_shard(Path(folder), i, input_digest, expected_profile) for i,folder in enumerate(folders)]
    base = comparable(reports[0])
    require(all(agree(base, comparable(r)) for r in reports[1:]), "Independent scene diagnostics disagree")
    result = copy.deepcopy(reports[0])
    del result["renderShard"]
    rows = image_rows(result)
    metrics = []
    for i,report in enumerate(reports):
        source = image_rows(report)
        names = assigned(i)
        for name in names:
            rows[name]["sha256"] = source[name]["sha256"]
            rows[name]["renderSeconds"] = source[name]["renderSeconds"]
        metrics.append({"shard": i, "images": len(names), "renderSeconds": sum(source[n]["renderSeconds"] for n in names),
                        "workerElapsedSeconds": report["elapsedSeconds"], "peakProcessRSSBytes": report["peakProcessRSSBytes"]})
    result["renderShardMetrics"] = metrics
    result["elapsedSeconds"] = max(m["workerElapsedSeconds"] for m in metrics)
    result["peakProcessRSSBytes"] = max(m["peakProcessRSSBytes"] for m in metrics)
    out.mkdir()
    for i,folder in enumerate(folders):
        for name in sorted(assigned(i)):
            shutil.copyfile(Path(folder)/name, out/name)
    (out/"render.json").write_text(json.dumps(result, indent=2, allow_nan=False))
    return result
