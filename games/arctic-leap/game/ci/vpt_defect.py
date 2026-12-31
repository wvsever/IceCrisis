#!/usr/bin/env python3
"""Create a bounded, reviewer-reported defect reference from verified VPT originals."""
import argparse
import hashlib
import io
import json
import re
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image

REPO = "wvsever/IceCrisis"
MAX_PNG = 16 * 1024 * 1024
HEX40 = re.compile(r"[0-9a-f]{40}\Z")
HEX64 = re.compile(r"[0-9a-f]{64}\Z")
SEVERITIES = {"minor", "major", "critical"}
FIELDS = ("reviewer", "region", "severity", "observed", "expected", "owner", "correction")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False,
                      allow_nan=False).encode("utf-8")


def timestamp(value):
    dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    require(dt.tzinfo is not None, "timestamp requires timezone")
    return dt


def verify_png(data, original):
    require(0 < len(data) <= MAX_PNG and len(data) == original["bytes"]
            and sha(data) == original["sha256"], "original PNG bytes mismatch")
    with Image.open(io.BytesIO(data)) as im:
        require(im.format == "PNG" and im.size == (1920, 1080), "invalid original PNG")
        im.load()


def record_defect(manifest, originals, session, case, issue, observation, now=None):
    """The caller must inspect the original; this does not authenticate a human or agent."""
    now = now or datetime.now(timezone.utc)
    require(manifest["schemaVersion"] == 1 and manifest["repository"] == REPO,
            "unsupported manifest identity")
    require(type(issue) is int and issue > 0, "existing issue or PR number required")
    require(set(observation) == set(FIELDS) and all(isinstance(v, str) and
            0 < len(v.strip()) <= 2000 and len(v) <= 2000 for v in observation.values())
            and observation["severity"] in SEVERITIES, "invalid reviewer observation")
    rows = [r for r in manifest["cases"] if r["session"] == session and r["caseId"] == case]
    require(len(rows) == 1, "missing or ambiguous original case")
    row = rows[0]
    require(row["actualBackend"] == manifest["backend"] and HEX40.fullmatch(manifest["checkout"]),
            "capture identity mismatch")
    require(all(HEX64.fullmatch(row[k]) for k in ("sha256", "stateSha256", "buildDigest")),
            "invalid original identity")
    require(timestamp(manifest["artifactExpiresAt"]) > now, "source artifact expired")
    require(re.fullmatch(r"sha256:[0-9a-f]{64}", manifest.get("artifactDigest") or ""),
            "authenticated archive digest required")
    data = originals[row["original"]]
    original = {k: row[k] for k in ("original", "sha256", "bytes", "stateSha256", "buildDigest", "model", "config")}
    verify_png(data, original)
    run, artifact = manifest["workflowRun"], manifest["artifactId"]
    require(type(run) is int and run > 0 and type(artifact) is int and artifact > 0,
            "invalid artifact identity")
    url = f"https://github.com/{REPO}/actions/runs/{run}/artifacts/{artifact}"
    require(url == manifest["artifactUrl"], "artifact URL mismatch")
    record = dict(schemaVersion=1, type="VPT_REVIEWER_REPORTED_DEFECT", repository=REPO,
                  issue=f"https://github.com/{REPO}/issues/{issue}",
                  recordedAt=now.isoformat(), visualInspection="REVIEWER_REPORTED_NOT_AUTHENTICATED",
                  acceptance="NOT_ASSESSED", checkout=manifest["checkout"], scope=manifest["scope"],
                  workflowHead=manifest.get("workflowHead", manifest["checkout"]),
                  selectionVerification=manifest.get("selectionVerification", "NO_EXTERNAL_SELECTION"),
                  expectedSelection=manifest.get("expectedSelection"),
                  backend=manifest["backend"], session=session, caseId=case,
                  workflowRun=run, runAttempt=manifest["runAttempt"], artifactId=artifact,
                  artifactUrl=url, artifactExpiresAt=manifest["artifactExpiresAt"],
                  artifactDigest=manifest["artifactDigest"], original=original,
                  observation={k: observation[k].strip() for k in FIELDS})
    record["recordSha256"] = sha(canonical(record))
    return record, data


def verify_record(record, data, now=None):
    now = now or datetime.now(timezone.utc)
    require(record["schemaVersion"] == 1 and record["type"] == "VPT_REVIEWER_REPORTED_DEFECT"
            and record["repository"] == REPO, "unsupported record")
    require(record["recordSha256"] == sha(canonical({k: v for k, v in record.items()
            if k != "recordSha256"})), "record digest mismatch")
    verify_png(data, record["original"])
    return dict(localOriginal="VERIFIED_BYTES", recordIntegrity="VERIFIED_DIGEST_NOT_SIGNATURE",
                artifactAvailability="EXPIRED" if timestamp(record["artifactExpiresAt"]) <= now
                else "NOT_EXPIRED_AT_RECORDED_EXPIRY_NOT_LIVE_CHECKED",
                visualInspection="NOT_INDEPENDENTLY_AUTHENTICATED")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    create = sub.add_parser("record")
    create.add_argument("--archive", type=Path, required=True)
    create.add_argument("--artifact-metadata", type=Path, required=True)
    create.add_argument("--backend", choices=["webgpu", "webgl2"], required=True)
    create.add_argument("--profile", choices=["targeted", "comprehensive"], default="targeted")
    create.add_argument("--suite", choices=["engine", "anatomy"], default="engine")
    create.add_argument("--selection", type=Path, help="Exact trusted Factory DEV resolution JSON")
    create.add_argument("--session", required=True)
    create.add_argument("--case", required=True)
    create.add_argument("--issue", type=int, required=True)
    create.add_argument("--observation", type=Path, required=True)
    create.add_argument("--out", type=Path, required=True)
    check = sub.add_parser("verify")
    check.add_argument("--record", type=Path, required=True)
    check.add_argument("--png", type=Path, required=True)
    args = parser.parse_args()
    if args.command == "record":
        from vpt_evidence import read_bundle, selection_args
        manifest, originals = read_bundle(args.archive, json.loads(args.artifact_metadata.read_text()),
                                          args.backend, args.profile, args.suite, **selection_args(args.selection))
        record, data = record_defect(manifest, originals, args.session, args.case, args.issue,
                                     json.loads(args.observation.read_text()))
        args.out.mkdir(parents=True, exist_ok=False)
        (args.out / "original.png").write_bytes(data)
        (args.out / "defect.json").write_bytes(canonical(record) + b"\n")
        print(json.dumps(verify_record(record, (args.out / "original.png").read_bytes()), indent=2))
    else:
        require(args.png.stat().st_size <= MAX_PNG, "local original exceeds byte budget")
        print(json.dumps(verify_record(json.loads(args.record.read_text()), args.png.read_bytes()), indent=2))


if __name__ == "__main__":
    main()
