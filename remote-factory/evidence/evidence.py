"""REF-07: verify downloaded VPT originals, without dispatch or repository writes."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import sys
import tempfile
import zipfile
from concurrent.futures import ThreadPoolExecutor
from time import perf_counter
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "remote-factory" / "contracts"))
sys.path.insert(0, str(ROOT / "remote-factory" / "adapters"))
sys.path.insert(0, str(ROOT / "games" / "arctic-leap" / "game" / "ci"))
from validate import REGISTRY, validate_response, validate_request
from vpt_evidence import read_bundle, compare, MAX_BYTES, MAX_FILES
from vpt_anatomy_slice import SLICE
from visual_capture_evidence import summarize_verified_lanes

REPO = "wvsever/IceCrisis"
WORKFLOW = "arctic-leap-visual-playtesting.yml"
BACKENDS = ("webgpu", "webgl2")
LANES = {(b, s): f"{s}-{'witness' if s == 'engine' else 'slice'}"
         for b in BACKENDS for s in ("engine", "anatomy")}
MODEL = "models/polar-bear-cub"
MAX_TOTAL = 4 * MAX_BYTES


class EvidenceError(ValueError):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def check(ok, code, message):
    if not ok:
        raise EvidenceError(code, message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def canonical(obj):
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=True,
                      allow_nan=False).encode("utf-8")


def unique(pairs):
    out = {}
    for key, value in pairs:
        check(key not in out, "MANIFEST_INVALID", "duplicate JSON key: " + key)
        out[key] = value
    return out


def parse(data):
    return json.loads(data, object_pairs_hook=unique, parse_constant=lambda v: invalid_constant(v))


def invalid_constant(value):
    raise EvidenceError("MANIFEST_INVALID", "non-JSON constant: " + value)


def identity(response, request_bytes, *, allow_queued=False):
    validate_response(response)
    allowed = {"RUNNING", "SUCCEEDED"} | ({"QUEUED"} if allow_queued else set())
    check(response["status"] in allowed, "EXECUTION_INCOMPLETE",
          "only a running or successful trusted projection may be verified")
    request, digest = validate_request(
        request_bytes, "remote-factory/requests/" + response["sessionId"],
        "factory-requests/" + response["requestId"] + ".json")
    check(digest == response["requestSha256"] and
          all(request[k] == response[k] for k in ("requestId", "sessionId", "operation", "parameters")),
          "REQUEST_MISMATCH", "request does not match trusted projection")
    resolved = response["resolved"]
    check(isinstance(resolved, dict), "REQUEST_MISMATCH", "unresolved execution")
    check(all(resolved[k] == v for k, v in request["parameters"].get("selection", {}).items()),
          "MODEL_MISMATCH", "resolution differs from requested selection")
    return resolved


def check_run(response, run, *, allow_in_progress=False):
    """Check exact run binding; only explicitly provisional readers allow an active run."""
    workflow = REGISTRY["operations"][response["operation"]]["workflow"]
    binding = {"workflow": workflow, "runId": run["id"], "attempt": run["run_attempt"]}
    check(response["runs"].count(binding) == 1, "RUN_MISMATCH", "unbound run/attempt")
    check(run["path"] == ".github/workflows/" + workflow and
          run["event"] == "workflow_dispatch" and run["head_branch"] == "main",
          "RUN_MISMATCH", "not a trusted-main dispatch")
    check(re.fullmatch(rf'REF {re.escape(response["requestId"])}:[0-9a-f]{{32}}', run.get("display_title") or ""),
          "RUN_MISMATCH", "wrong REF correlation name")
    completed = run["status"] == "completed" and run["conclusion"] == "success"
    active = allow_in_progress and run["status"] == "in_progress" and run["conclusion"] is None
    check(completed or active, "EXECUTION_INCOMPLETE", "workflow did not finish successfully")
    check(run["repository"]["full_name"] == REPO and
          run["head_repository"]["full_name"] == REPO,
          "RUN_MISMATCH", "wrong repository")


def check_artifact(a, run):
    """Belongs to this run, still exists, and is not too large."""
    check(a["workflow_run"]["id"] == run["id"] and
          a["workflow_run"]["head_sha"] == run["head_sha"] and
          a["workflow_run"]["repository_id"] == run["repository"]["id"] and
          a["workflow_run"]["head_repository_id"] == run["head_repository"]["id"],
          "RUN_MISMATCH", "artifact belongs to a different run")
    expiry = datetime.fromisoformat(a["expires_at"].replace("Z", "+00:00"))
    check(a["expired"] is False and expiry > datetime.now(timezone.utc),
          "ARTIFACT_EXPIRED", a["name"])
    check(type(a["size_in_bytes"]) is int and 0 < a["size_in_bytes"] <= MAX_BYTES,
          "BUDGET_EXCEEDED", a["name"])


def artifact_row(artifact, digest):
    return dict(artifactId=artifact["id"], name=artifact["name"], sizeBytes=artifact["size_in_bytes"],
                expiresAt=artifact["expires_at"].split(".")[0].rstrip("Z") + "Z", sha256=digest)


def single_archive(name, run, artifacts, folder, download, max_files):
    """Fetches the only archive of a run and unpacks its files, which lie in no folder."""
    matches = [a for a in artifacts if a["name"] == name]
    check(len(matches) == 1, "ARTIFACT_MISSING", name)
    artifact = matches[0]
    check_artifact(artifact, run)
    archive, view = folder / "archive.zip", folder / "view"
    download(artifact, archive)
    digest = sha(archive.read_bytes())
    check(archive.stat().st_size == artifact["size_in_bytes"] and
          artifact.get("digest") in (None, "sha256:" + digest), "ARTIFACT_CORRUPT", "ZIP does not match its listing")
    try:
        with zipfile.ZipFile(archive) as z:
            entries = z.infolist()
            check(len(entries) <= max_files and sum(i.file_size for i in entries) <= MAX_BYTES,
                  "BUDGET_EXCEEDED", "expanded ZIP budget")
            names = [i.filename for i in entries]
            check(len(set(names)) == len(names) and all("/" not in n and "\\" not in n for n in names),
                  "ARTIFACT_CORRUPT", "unexpected file names")
            view.mkdir()
            for i in entries:
                (view / i.filename).write_bytes(z.read(i))
    except zipfile.BadZipFile as error:
        raise EvidenceError("ARTIFACT_CORRUPT", str(error)) from error
    return artifact, digest, view


def discover(response, run, listing):
    """Inputs come from the trusted response branch and authenticated Actions API."""
    check_run(response, run)
    rows = listing["artifacts"]
    check(listing["total_count"] == len(rows) and len({a["id"] for a in rows}) == len(rows),
          "INVENTORY_INCOMPLETE", "incomplete or duplicate API inventory")
    head = response["resolved"]["gameCommit"]
    expected = {lane: f"vpt-{head}-comprehensive-{lane[0]}-{suffix}-{run['run_attempt']}"
                for lane, suffix in LANES.items()}
    result = {}
    for lane, name in expected.items():
        matches = [a for a in rows if a["name"] == name]
        check(len(matches) == 1, "ARTIFACT_MISSING" if not matches else "INVENTORY_INVALID", name)
        a = matches[0]
        check_artifact(a, run)
        result[lane] = a
    check(sum(a["size_in_bytes"] for a in result.values()) <= MAX_TOTAL,
          "BUDGET_EXCEEDED", "aggregate archive budget")
    return result


def read_lane(archive, artifact, resolved, backend, suite):
    check(archive.is_file() and not archive.is_symlink(), "ARTIFACT_MISSING", archive.name)
    check(0 < archive.stat().st_size <= MAX_BYTES, "BUDGET_EXCEEDED", "ZIP size budget")
    check(archive.stat().st_size == artifact["size_in_bytes"], "ARTIFACT_CORRUPT", "ZIP size")
    if artifact.get("digest"):
        check(artifact["digest"] == "sha256:" + sha(archive.read_bytes()),
              "ARTIFACT_CORRUPT", "ZIP SHA-256 mismatch")
    # The merged REF-05 reader accepts checkout and selection separately;
    # never rewrite authenticated workflow-run metadata.
    try:
        # Preflight bounded JSON parsing before VPT reads any embedded receipts.
        with zipfile.ZipFile(archive) as z:
            entries = z.infolist()
            check(len(entries) <= MAX_FILES and sum(i.file_size for i in entries) <= MAX_BYTES,
                  "BUDGET_EXCEEDED", "expanded ZIP budget")
            check(len({i.filename for i in entries}) == len(entries), "ARTIFACT_CORRUPT", "duplicate ZIP entry")
            for i in entries:
                if i.filename.endswith(".json"):
                    parse(z.read(i))
        manifest, originals = read_bundle(archive, artifact, backend, "comprehensive", suite,
                                          expected_checkout=resolved["gameCommit"], expected_selection=resolved)
    except EvidenceError:
        raise
    except (ValueError, KeyError, TypeError, OSError, RuntimeError, zipfile.BadZipFile) as exc:
        msg = str(exc)
        code = ("BACKEND_MISMATCH" if "backend" in msg.lower() else
                "MODEL_MISMATCH" if "model" in msg.lower() or "staged identity" in msg.lower() else
                "CAPTURE_INVALID" if "case" in msg.lower() or "receipt" in msg.lower() else
                "ARTIFACT_CORRUPT")
        raise EvidenceError(code, msg) from exc
    check(manifest["workflowHead"] == artifact["workflow_run"]["head_sha"] and
          manifest["workflowRun"] == artifact["workflow_run"]["id"],
          "RUN_MISMATCH", "manifest workflow identity mismatch")
    origin = manifest["origin"]
    check(origin["stage"] == "DEV" and origin["head"] == resolved["gameCommit"] and
          origin["selectionCommit"] == resolved["selectionCommit"] and
          origin["revision"] == resolved["revision"] and origin["modelSha256"] == resolved["glbSha256"],
          "MODEL_MISMATCH", "not the exact resolved Frost DEV selection")
    check(manifest["transportVerification"]["catalogueSlice"] == "adult-dev-initial",
          "CAPTURE_INVALID", "wrong catalogue slice")
    expected = ({(s, c) for s in ("first", "second") for c in ("engine-spawn", "engine-tick-2")}
                if suite == "engine" else {("anatomy", c) for c in SLICE})
    keys = [(r["session"], r["caseId"]) for r in manifest["cases"]]
    check(len(keys) == len(expected) and set(keys) == expected, "CAPTURE_INVALID", "wrong case inventory")
    check(set(originals) == {r["original"] for r in manifest["cases"]},
          "CAPTURE_INVALID", "missing original")
    with zipfile.ZipFile(archive) as z:
        inventory = z.read("ci-build.sha256").decode("utf-8").splitlines()
        for ext, digest in ((".glb", resolved["glbSha256"]), (".levels", resolved["levelsSha256"])):
            check(inventory.count(f"{digest}  dist/{MODEL}{ext}") == 1,
                  "MODEL_MISMATCH", "build inventory model hash mismatch")
        for row in manifest["cases"]:
            check(row["actualBackend"] == backend, "BACKEND_MISMATCH", "observed backend")
            receipt = parse(z.read(row["captureReceipt"]))
            check(receipt["settings"]["model"]["selectionCommit"] == resolved["selectionCommit"],
                  "MODEL_MISMATCH", "capture selection commit mismatch")
            sessions = receipt["runtimeAssets"]["sessions"]
            check(len(sessions) == 1, "MODEL_MISMATCH", "ambiguous runtime sessions")
            for ext, digest in ((".glb", resolved["glbSha256"]), (".levels", resolved["levelsSha256"])):
                for files in (receipt["assets"]["files"], sessions[0]["files"]):
                    matches = [f for f in files if f["path"] == MODEL + ext]
                    check(len(matches) == 1 and matches[0]["sha256"] == digest,
                          "MODEL_MISMATCH", "runtime GLB/levels response mismatch")
            data = originals[row["original"]]
            check(len(data) == row["bytes"] and sha(data) == row["sha256"],
                  "ARTIFACT_CORRUPT", "original readback mismatch")
    return manifest, originals


def verify(response, request_bytes, run, listing, archives, out, *, materialize_originals=True):
    """Publish a local receipt only after all four archives pass; no visual attestation."""
    resolved = identity(response, request_bytes)
    selected = discover(response, run, listing)
    check(not out.exists(), "OUTPUT_EXISTS", "use a fresh output directory")
    out.parent.mkdir(parents=True, exist_ok=True)
    temp = Path(tempfile.mkdtemp(prefix=".ref-evidence-", dir=out.parent))
    try:
        records, manifests, pictures = [], [], []
        for (backend, suite), artifact in sorted(selected.items()):
            aid = artifact["id"]
            archive = archives / f"{aid}.zip"
            manifest, originals = read_lane(archive, artifact, resolved, backend, suite)
            folder = f"{backend}-{suite}"
            if materialize_originals:
                for original, data in originals.items():
                    dest = temp / folder / PurePosixPath(original)
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    dest.write_bytes(data)
                    check(sha(dest.read_bytes()) == sha(data), "ARTIFACT_CORRUPT", "extraction readback")
            manifests.append({"directory": folder, "manifest": manifest})
            records.append(artifact_row(artifact, sha(archive.read_bytes())))
            pictures.extend(dict(artifact=artifact["name"], file=row["original"],
                                 case=f'{row["session"]}/{row["caseId"]}', backend=row["actualBackend"],
                                 width=row["width"], height=row["height"], bytes=row["bytes"],
                                 sha256=row["sha256"]) for row in manifest["cases"])
        count = sum(len(m["manifest"]["cases"]) for m in manifests)
        check(count == 14, "CAPTURE_INVALID", "expected exactly 14 original cases")
        receipt = dict(schemaVersion=1, requestId=response["requestId"], sessionId=response["sessionId"],
                       requestSha256=response["requestSha256"], operation=response["operation"],
                       resolved=resolved, runId=run["id"], attempt=run["run_attempt"],
                       workflowHead=run["head_sha"], workflow=WORKFLOW, repository=REPO,
                       artifacts=records, manifests=manifests, verifiedCaseCount=count,
                       executionConclusion=run["conclusion"], visualInspection="NOT_ATTESTED",
                       visualAcceptance="NOT_ASSESSED", productionApproval="NOT_GRANTED")
        aggregate, summary = summarize_verified_lanes(
            resolved, run["id"], run["run_attempt"], run["head_sha"],
            {(m["manifest"]["backend"], m["manifest"]["suite"]): m["manifest"] for m in manifests})
        summary = {**summary, "pictures": pictures}
        receipt["manifestSha256"] = summary["manifestSha256"]
        if response["status"] == "SUCCEEDED":
            check(response["evidence"] == summary and
                  {a["artifactId"]: a for a in response["artifacts"]} == {a["artifactId"]: a for a in records}
                  and len(response["artifacts"]) == len(records),
                  "MANIFEST_MISMATCH", "terminal projection differs from original evidence")
        (temp / "manifest.json").write_bytes(canonical(aggregate))
        (temp / "receipt.json").write_bytes(canonical(receipt))
        (temp / "receipt.sha256").write_text(sha(canonical(receipt)) + "\n", encoding="ascii")
        (temp / "summary.json").write_bytes(canonical(summary))
        temp.rename(out)
        return summary, records
    finally:
        if temp.exists():
            shutil.rmtree(temp)


def download_lanes(selected, archives, download):
    """Bound concurrent I/O to two independent immutable archives.
    Wait for every worker before returning or letting the caller remove its temp directory.
    Discovery has already enforced per-archive and aggregate size limits.
    """
    def fetch(artifact):
        start = perf_counter()
        download(artifact, archives / f"{artifact['id']}.zip")
        print(f"REF evidence download artifact={artifact['id']} "
              f"bytes={artifact['size_in_bytes']} seconds={perf_counter()-start:.3f}")

    start = perf_counter()
    with ThreadPoolExecutor(max_workers=2) as pool:
        list(pool.map(fetch, selected.values()))
    print(f"REF evidence download wall_seconds={perf_counter()-start:.3f}")


def verify_operation(response, request_bytes, run, artifacts, folder, download):
    """For the gateway: fetch the archives of a finished run and check them.
    Returns the evidence and the artifact rows of the receipt."""
    if response["operation"] == "landscape.capture":
        import landscape
        return landscape.verify(response, request_bytes, run, artifacts, folder, download)
    if response["operation"] == "games.capture":
        import games
        return games.verify(response, request_bytes, run, artifacts, folder, download)
    archives = folder / "archives"
    archives.mkdir()
    listing = {"total_count": len(artifacts), "artifacts": artifacts}
    start = perf_counter()
    selected = discover(response, run, listing)
    print(f"REF evidence discovery seconds={perf_counter()-start:.3f}")
    download_lanes(selected, archives, download)
    start = perf_counter()
    # The gateway discards its temporary directory. read_lane still verifies
    # every original byte, receipt, dimension and digest; only local export is skipped.
    result = verify(response, request_bytes, run, listing, archives, folder / "verified",
                    materialize_originals=False)
    print(f"REF evidence verification_and_manifest seconds={perf_counter()-start:.3f}")
    return result


def load_local_receipt(path):
    receipt = parse(path.read_bytes())
    summary = parse((path.parent / "summary.json").read_bytes())
    check((path.parent / "receipt.sha256").read_text(encoding="ascii").strip() == sha(canonical(receipt)),
          "MANIFEST_MISMATCH", "local receipt digest mismatch")
    aggregate, expected = summarize_verified_lanes(
        receipt["resolved"], receipt["runId"], receipt["attempt"], receipt["workflowHead"],
        {(m["manifest"]["backend"], m["manifest"]["suite"]): m["manifest"] for m in receipt["manifests"]})
    check({k: v for k, v in summary.items() if k != "pictures"} == expected and receipt["manifestSha256"] == expected["manifestSha256"] and
          (path.parent / "manifest.json").read_bytes() == canonical(aggregate),
          "MANIFEST_MISMATCH", "canonical aggregate mismatch")
    for item in receipt["manifests"]:
        folder = item["directory"]
        check(folder in {f"{b}-{s}" for b, s in LANES}, "MANIFEST_INVALID", "unknown lane")
        for row in item["manifest"]["cases"]:
            original = PurePosixPath(row["original"])
            check(not original.is_absolute() and ".." not in original.parts and
                  original.as_posix() == row["original"] and "\\" not in str(original),
                  "MANIFEST_INVALID", "unsafe original path")
            target = path.parent / folder / original
            check(target.is_file() and target.resolve().is_relative_to(path.parent.resolve()) and
                  not target.is_symlink(), "ARTIFACT_MISSING", str(original))
            check(target.stat().st_size == row["bytes"] and row["bytes"] <= MAX_BYTES and
                  sha(target.read_bytes()) == row["sha256"],
                  "ARTIFACT_CORRUPT", "local original digest mismatch")
    return receipt


def matched(before, after):
    """Only matched capture configurations, not a visual quality decision."""
    def lanes(receipt):
        check(receipt["verifiedCaseCount"] == 14, "CAPTURE_INVALID", "incomplete receipt")
        result = {m["directory"]: m["manifest"] for m in receipt["manifests"]}
        check(len(receipt["manifests"]) == len(result) == 4 and
              set(result) == {f"{b}-{s}" for b, s in LANES}, "CAPTURE_INVALID", "missing lanes")
        return result
    a, b = lanes(before), lanes(after)
    result = {}
    for k in sorted(a):
        left, right = a[k], b[k]
        check(left["scope"] == right["scope"], "CAPTURE_INVALID", "catalogue version mismatch")
        # Existing VPT compare supports v2-v6, while the verified anatomy
        # reader accepts v2-v8. Those versions share the exact same slice
        # case IDs. Adapt only the comparison scope after checking equality.
        if re.fullmatch(r"comprehensive-anatomy-slice-v[78]", left["scope"]):
            left = {**left, "scope": "comprehensive-anatomy-slice-v6"}
            right = {**right, "scope": "comprehensive-anatomy-slice-v6"}
        result[k] = compare(left, right)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    p = sub.add_parser("verify")
    for flag in ("response", "request", "run", "listing", "archives", "out"):
        p.add_argument("--" + flag, type=Path, required=True)
    p = sub.add_parser("compare")
    p.add_argument("before", type=Path)
    p.add_argument("after", type=Path)
    args = parser.parse_args()
    try:
        if args.command == "verify":
            result, _ = verify(parse(args.response.read_bytes()), args.request.read_bytes(),
                            parse(args.run.read_bytes()), parse(args.listing.read_bytes()),
                            args.archives, args.out)
        else:
            result = matched(load_local_receipt(args.before), load_local_receipt(args.after))
            if not all(row["matched"] for rows in result.values() for row in rows):
                print(json.dumps({"status": "UNMATCHED", "matches": result}, indent=2))
                return 1
        print(json.dumps({"status": "VERIFIED", "result": result,
                          "visualInspection": "NOT_ATTESTED"}, indent=2))
        return 0
    except Exception as exc:
        print(json.dumps({"status": "FAILED", "code": getattr(exc, "code", "EVIDENCE_INVALID"),
                          "message": str(exc), "visualInspection": "NOT_ATTESTED"}))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
