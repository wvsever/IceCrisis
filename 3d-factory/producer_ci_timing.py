"""Exact-head producer run timing, and a controlled sequential/sharded comparison.

Offline over saved GitHub API answers and the retained scene evidence; it never
starts a run. Observations only: no required-check verdict and no acceptance.

    gh api repos/OWNER/REPO/actions/runs/RUN > run.json
    gh api 'repos/OWNER/REPO/actions/runs/RUN/jobs?per_page=100' > jobs.json
    producer_ci_timing.py observe --run run.json --jobs jobs.json --scene review/scene --out a.json
    producer_ci_timing.py compare --sequential a.json --sharded b.json

Both observations of a comparison come from one run with scene_layout=compare:
generated masters and the bear are not byte-reproducible between runs.
"""
import argparse
from datetime import datetime
import hashlib
import json
import math
from pathlib import Path
import re

from scene_render_profile import profile, validate_profile
from scene_render_shards import NAMES, SHARD_COUNT, image_rows

STAGES = (("build", "Generate canonical assets ("), ("assemble", "Assemble exact-head canonical assets"),
          ("review", "Producer review ("), ("produce", "produce"))


def require(ok, message):
    if not ok:
        raise ValueError(message)


def seconds(start, end):
    def stamp(value):
        require(isinstance(value, str) and re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ", value),
                "Missing or invalid job timestamp")
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    value = (stamp(end) - stamp(start)).total_seconds()
    require(value >= 0, "Job timestamps are reversed")
    return value


def stage_of(name):
    found = [stage for stage, prefix in STAGES
             if name == prefix or (prefix.endswith("(") and name.startswith(prefix))]
    require(len(found) == 1, "Unexpected producer job: " + str(name))
    return found[0]


def observe(run, listing, review):
    """Summarize one completed successful run and the scene evidence it retained."""
    head = run["head_sha"]
    require(isinstance(head, str) and re.fullmatch(r"[a-f0-9]{40}", head)
            and run["status"] == "completed" and run["conclusion"] == "success",
            "A completed successful exact-head run is required")
    jobs = listing["jobs"]
    require(0 < len(jobs) == listing["total_count"] and len({j["id"] for j in jobs}) == len(jobs),
            "Incomplete job listing")
    rows = []
    for job in jobs:
        require(job["run_id"] == run["id"] and job["head_sha"] == head
                and job["run_attempt"] == run["run_attempt"] and job["conclusion"] == "success",
                "Job belongs to another run, attempt or head, or did not pass")
        rows.append({"name": job["name"], "stage": stage_of(job["name"]),
                     "queueSeconds": seconds(job["created_at"], job["started_at"]),
                     "wallSeconds": seconds(job["started_at"], job["completed_at"])})
    stages = {}
    for stage, _ in STAGES:
        members = [(j, r) for j, r in zip(jobs, rows) if r["stage"] == stage]
        require(members, "Missing producer stage: " + stage)
        stages[stage] = {"jobs": len(members), "maxQueueSeconds": max(r["queueSeconds"] for _, r in members),
                         "wallSeconds": seconds(min(j["started_at"] for j, _ in members),
                                                max(j["completed_at"] for j, _ in members)),
                         "runnerSeconds": sum(r["wallSeconds"] for _, r in members)}
    require(review["head"] == head and review["synthetic"] is False
            and review["artisticAcceptance"] is False and review["runtimeAcceptance"] is False,
            "Scene evidence head or acceptance mismatch")
    render = review["render"]
    validate_profile(render["renderProfile"], profile(render["renderProfile"]["name"]))
    views = {name: row["renderSeconds"] for name, row in image_rows(render).items()}
    require(all(type(v) in (int, float) and math.isfinite(v) and v >= 0 for v in views.values()),
            "Invalid per-view render time")
    names = {row["name"] for row in rows}
    shards = {f"Producer review (scene-{i})" for i in range(SHARD_COUNT)}
    # A comparison run has the jobs of both layouts; the evidence says which one this is.
    sequential = "renderShardMetrics" not in render
    own = {"Producer review (scene)"} if sequential else shards
    known = shards | {"Producer review (scene)", "Producer review (source)"}
    require(own <= names and {n for n in names if n.startswith("Producer review (")} <= known
            and (not shards & names or shards <= names), "Jobs and scene evidence disagree on layout")
    scene_jobs = [(j, r) for j, r in zip(jobs, rows) if r["name"] in own]
    return {"version": 1, "head": head, "runId": run["id"], "runAttempt": run["run_attempt"],
            "event": run["event"], "sceneLayout": "sequential" if sequential else "sharded",
            "firstJobStartToLastJobEndSeconds": seconds(min(j["started_at"] for j in jobs),
                                                        max(j["completed_at"] for j in jobs)),
            "totalRunnerMinutes": round(sum(r["wallSeconds"] for r in rows) / 60, 3),
            "stages": stages, "jobs": sorted(rows, key=lambda r: r["name"]),
            "scene": {"wallSeconds": seconds(min(j["started_at"] for j, _ in scene_jobs),
                                             max(j["completed_at"] for j, _ in scene_jobs)),
                      "runnerSeconds": sum(r["wallSeconds"] for _, r in scene_jobs),
                      "sceneInputSHA256": render["sceneInputSHA256"], "renderProfile": render["renderProfile"],
                      "workerElapsedSeconds": render["elapsedSeconds"],
                      "peakProcessRSSBytes": render["peakProcessRSSBytes"],
                      "renderSecondsTotal": sum(views.values()), "viewRenderSeconds": dict(sorted(views.items()))},
            "requiredCheckVerdict": "not-verified", "artisticAcceptance": False, "runtimeAcceptance": False}


def compare(sequential, sharded):
    """Difference between both layouts of one run's package; one sample each, not a distribution."""
    require(sequential["sceneLayout"] == "sequential" and sharded["sceneLayout"] == "sharded",
            "One sequential and one sharded observation are required")
    require(all(sequential[k] == sharded[k] for k in ("head", "runId", "runAttempt")),
            "Observations are from different revisions or runs")
    a, b = sequential["scene"], sharded["scene"]
    require(a["sceneInputSHA256"] == b["sceneInputSHA256"] and a["renderProfile"] == b["renderProfile"],
            "Layouts rendered different assets or profiles")
    require(set(a["viewRenderSeconds"]) == set(b["viewRenderSeconds"]) == {n + ".png" for n in NAMES},
            "Layouts rendered different views")
    # Scene jobs only: build, source review and the final job are shared by both layouts.
    measures = {name: lambda r, key=key: r["scene"][key] for name, key in (
        ("sceneStageSeconds", "wallSeconds"), ("sceneRunnerSeconds", "runnerSeconds"),
        ("sceneWorkerElapsedSeconds", "workerElapsedSeconds"), ("renderSecondsTotal", "renderSecondsTotal"),
        ("peakProcessRSSBytes", "peakProcessRSSBytes"))}
    return {"version": 1, "head": sequential["head"], "sceneInputSHA256": a["sceneInputSHA256"],
            "renderProfile": a["renderProfile"]["name"],
            "runId": sequential["runId"], "runAttempt": sequential["runAttempt"],
            "measures": {name: {"sequential": get(sequential), "sharded": get(sharded),
                                "shardedMinusSequential": get(sharded) - get(sequential)}
                         for name, get in measures.items()},
            "interpretation": "One observation per layout on shared hosted runners; includes "
                              "runner differences and queueing between shards, and is not a performance guarantee."}


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest="command", required=True)
    one = commands.add_parser("observe")
    for name in ("--run", "--jobs", "--scene", "--out"):
        one.add_argument(name, type=Path, required=True)
    two = commands.add_parser("compare")
    for name in ("--sequential", "--sharded"):
        two.add_argument(name, type=Path, required=True)
    args = parser.parse_args()
    def load(path):
        return json.loads(path.read_text())
    if args.command == "compare":
        print(json.dumps(compare(load(args.sequential), load(args.sharded)), indent=2))
        return
    result = observe(load(args.run), load(args.jobs), load(args.scene / "scene-review.json"))
    # The timing refers to the images that were actually retained by this run.
    for name, row in image_rows(load(args.scene / "scene-review.json")["render"]).items():
        require(hashlib.sha256((args.scene / "frames" / name).read_bytes()).hexdigest() == row["sha256"],
                "Retained image digest mismatch: " + name)
    args.out.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
