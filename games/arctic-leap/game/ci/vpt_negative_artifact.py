#!/usr/bin/env python3
"""VPT-01J: opt-in negative qualification of an actual targeted VPT ZIP.

Never modifies the source archive, approved assets or production builds.
Mutation metadata is LOCAL TEST DATA, not an authenticated Actions receipt.
"""
import argparse
import copy
import hashlib
import io
import json
import re
import tempfile
import traceback
import zipfile
from pathlib import Path, PurePosixPath

from PIL import Image
from vpt_evidence import read_bundle, compare

VERSION = 2
BAD = "0" * 64


def sha(data):
    return hashlib.sha256(data).hexdigest()


def encode(obj):
    return (json.dumps(obj, indent=2) + "\n").encode()


def mutate_receipt(files, path, fn):
    receipt = json.loads(files[path])
    fn(receipt)
    files[path] = encode(receipt)


def repack(files, path, metadata, *, reindex=True):
    """Rebind only test-local outer envelopes to exercise inner validators."""
    files = dict(files)
    if reindex:
        index = json.loads(files["ci-evidence-index.json"])
        index["files"] = [
            {"path": p, "bytes": len(data), "sha256": sha(data)}
            for p, data in sorted(files.items()) if p != "ci-evidence-index.json"
        ]
        # Remove stale omitted-copy claims affected by mutations. This allows
        # the consumer to reach inner PNG/receipt checks, rather than stopping
        # at a redundant copy mapping. Unaffected claims remain intact.
        index["deduplicatedAttachments"] = [
            row for row in index["deduplicatedAttachments"]
            if all(p in files and len(files[p]) == row["bytes"]
                   and sha(files[p]) == row["sha256"]
                   for p in row["identicalOriginals"])
        ]
        files["ci-evidence-index.json"] = encode(index)
    with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED) as z:
        for name, data in sorted(files.items()):
            z.writestr(name, data)
    meta = copy.deepcopy(metadata)
    meta["size_in_bytes"] = path.stat().st_size
    meta["digest"] = "sha256:" + sha(path.read_bytes())
    return meta


def verify_baseline(archive, metadata, backend):
    """Require the same positive control during discovery and fault execution."""
    baseline, originals = read_bundle(archive, metadata, backend)
    if baseline["transportVerification"]["status"] != "verified":
        raise ValueError("A current transport-indexed baseline is required")
    if not all(row["provenanceStatus"] == "verified-crossbound-scene-asset-provenance"
               for row in baseline["cases"]):
        raise ValueError("Schema 7 crossbound scene-asset provenance baseline required")
    if len({sha(data) for data in originals.values()}) < 2:
        raise ValueError("Baseline needs two distinct original screenshot byte streams")
    return baseline, originals


def run(archive, metadata, backend, out):
    out.mkdir(parents=True, exist_ok=False)
    report = {"catalogueVersion": VERSION, "qualification": "NEGATIVE_TEST_ONLY",
              "sourceArchiveSha256": sha(archive.read_bytes()),
              "sourceArtifactId": metadata["id"], "backend": backend,
              "checkout": metadata["workflow_run"]["head_sha"], "results": []}
    try:
        baseline, originals = verify_baseline(archive, metadata, backend)
        with zipfile.ZipFile(archive) as z:
            files = {name: z.read(name) for name in z.namelist()}
        row = next(r for r in baseline["cases"]
                   if r["session"] == "first" and r["caseId"] == "engine-spawn")
        receipt_path = row["captureReceipt"]
        png_path = row["original"]
        original = originals[png_path]
        alternative = next((v for v in originals.values() if sha(v) != sha(original)), None)
        if alternative is None:
            raise ValueError("Baseline needs two distinct original screenshot byte streams")
        receipt = json.loads(files[receipt_path])
        target_case_id = row["caseId"]
        other_backend = "webgl2" if backend == "webgpu" else "webgpu"

        def capture(r):
            return next(c for c in r["captures"] if c["id"] == target_case_id)

        def frame(r):
            return next(f for f in r["provenance"]["frames"] if f["id"] == target_case_id)

        def rec(fn):
            return lambda f: mutate_receipt(f, receipt_path, fn)

        def replace_png(data, rebind=False):
            def edit(f):
                f[png_path] = data
                if rebind:
                    def bind(r):
                        capture(r).update(bytes=len(data), sha256=sha(data))
                        frame(r)["pngSha256"] = sha(data)
                    mutate_receipt(f, receipt_path, bind)
            return edit

        def change_witness(edit):
            """Rebind both copies of a live witness, not just one receipt field."""
            def mutate(r):
                witness = capture(r)["frame"]["bearProvenance"]
                edit(witness)
                frame(r)["bearInstance"] = copy.deepcopy(witness)
            return rec(mutate)

        def lose_readiness(witness):
            if backend == "webgpu":
                witness["readiness"]["completedFrames"] = 0
            else:
                witness["readiness"]["texturePreparation"]["initialized"] = 0

        def remove_served_model(r):
            ledger = r["provenance"]["servedBuild"]
            target = "models/polar-bear-cub.levels"
            rows = ledger["responses"]
            matches = [row for row in rows if row["path"] == target]
            if len(matches) != 1:
                raise ValueError("Baseline lacks unique levels response")
            rows.remove(matches[0])
            ledger["responseCount"] = len(rows)
            ledger["responseLedgerSha256"] = sha(json.dumps(
                rows, separators=(",", ":"), ensure_ascii=False).encode())

        def change_case_set(mode):
            def edit(r):
                if mode == "missing":
                    r["captures"].pop()
                    r["provenance"]["frames"].pop()
                elif mode == "duplicate":
                    r["captures"].append(copy.deepcopy(r["captures"][0]))
                    r["provenance"]["frames"].append(copy.deepcopy(r["provenance"]["frames"][0]))
                else:
                    capture(r)["id"] = "injected-extra-case"
                    frame(r)["id"] = "injected-extra-case"
            return rec(edit)

        small = io.BytesIO()
        with Image.open(io.BytesIO(original)) as im:
            im.resize((64, 36)).save(small, format="PNG")
        cases = [
            ("J-A01", "checkout receipt mismatch", rec(lambda r: r.update(checkout="0"*40)), "capture checkout or status mismatch", True),
            ("J-A02", "model bytes mismatch", rec(lambda r: r["settings"]["model"].update(sha256=BAD)), "model bytes mismatch", True),
            ("J-A03", "observed GLB mismatch", rec(lambda r: next(f for f in r["runtimeAssets"]["sessions"][0]["files"] if f["path"] == "models/polar-bear-cub.glb").update(sha256=BAD)), "missing or wrong observed GLB response", True),
            ("J-A04", "requested backend mismatch", rec(lambda r: r["settings"].update(backend=other_backend)), "requested backend mismatch", True),
            ("J-A05", "actual frame backend substitution", rec(lambda r: capture(r)["frame"]["graphics"].update(backend=other_backend)), "actual backend mismatch", True),
            ("J-A06", "missing case", change_case_set("missing"), "missing, duplicate or unexpected capture case", True),
            ("J-A07", "duplicate case", change_case_set("duplicate"), "provenance case set mismatch", True),
            ("J-A08", "unexpected case", change_case_set("unexpected"), "missing, duplicate or unexpected capture case", True),
            ("J-A09", "missing original", lambda f: f.pop(png_path), "missing or duplicate original", True),
            ("J-A10", "truncated original", replace_png(original[:24]), "PNG hash or size mismatch", True),
            ("J-A11", "corrupt original", replace_png(b"not a PNG"), "PNG hash or size mismatch", True),
            ("J-A12", "substituted valid original", replace_png(alternative), "PNG hash or size mismatch", True),
            ("J-A13", "rebound wrong PNG dimensions", replace_png(small.getvalue(), True), "PNG format or dimensions mismatch", True),
            ("J-A14", "incorrect screenshot hash", rec(lambda r: capture(r).update(sha256=BAD)), "provenance frame mismatch", True),
            ("J-A15", "manipulated provenance checkout", rec(lambda r: r["provenance"].update(checkout="0"*40)), "provenance header mismatch", True),
            ("J-A16", "unrebound transport mutation", replace_png(b"not a PNG"), "transport file digest mismatch", False),
            ("J-A17", "explicit capture failure", lambda f: f.update({str(PurePosixPath(receipt_path).parent / "capture-failure.json"): encode({"status":"failed","error":"negative fixture"})}), "capture failure evidence present", True),
            ("J-A18", "unrecognized model stage", rec(lambda r: r["settings"]["model"].update(stage="PRD")), "legacy identity mismatch|staged identity mismatch", True),
            ("J-A19", "model revision substitution", rec(lambda r: r["settings"]["model"].update(revision=BAD)), "provenance model mismatch|staged identity mismatch", True),
            ("J-A23", "wrong independently planned scene roster digest", rec(lambda r: r["provenance"]["scenePlan"].update(sha256=BAD)), "scene roster mismatch", True),
            ("J-A24", "detached scene asset in both witness copies", change_witness(lambda w: w["sceneAssets"].pop()), "scene roster mismatch", True),
            ("J-A25", "wrong attached scene derivative identity in both witness copies", change_witness(lambda w: w["sceneAssets"][0].update(levelsSha256=BAD)), "scene asset witness mismatch", True),
            ("J-A26", "actual backend readiness tampered in both witness copies", change_witness(lose_readiness), "native readiness mismatch|legacy readiness mismatch", True),
            ("J-A27", "crossbound runtime inventory digest substituted", rec(lambda r: r["provenance"].update(runtimeAssetInventorySha256=BAD)), "runtime inventory digest mismatch", True),
            ("J-A28", "served derivative omitted with rebound response ledger", rec(remove_served_model), "served and runtime asset ledgers disagree", True),
            ("J-A29", "truncated original with rebound PNG digests", replace_png(original[:len(original)//2], True), "image file is truncated|Truncated File Read|cannot identify image file", True),
            ("J-A30", "invalid original PNG signature with rebound PNG digests", replace_png(b"\\x00" + original[1:], True), "cannot identify image file", True),
        ]

        def evaluate(case_id, description, expected, invoke, evidence=None):
            result = {"id": case_id, "fault": description, "expected": expected,
                      **(evidence or {})}
            try:
                invoke()
            except Exception as exc:
                result.update(observedType=type(exc).__name__, observed=str(exc),
                              diagnostic=traceback.format_exc(limit=5),
                              outcome="rejected-as-expected" if re.search(expected, str(exc)) else "wrong-failure")
            else:
                result.update(outcome="unexpected-acceptance", observed="consumer returned successfully")
            report["results"].append(result)

        with tempfile.TemporaryDirectory(prefix="vpt-negative-") as tmp:
            for case_id, desc, edit, expected, reindex in cases:
                changed = dict(files)
                edit(changed)
                variant = Path(tmp) / (case_id + ".zip")
                meta = repack(changed, variant, metadata, reindex=reindex)
                evaluate(case_id, desc, expected,
                         lambda: read_bundle(variant, meta, backend),
                         {"mutatedArchiveSha256": sha(variant.read_bytes()),
                          "outerTransportRebound": reindex})
                variant.unlink()

            expired = copy.deepcopy(metadata)
            expired["expired"] = True
            evaluate("J-A20", "expired artifact", "artifact expired",
                     lambda: read_bundle(archive, expired, backend))
            past = copy.deepcopy(metadata)
            past["expires_at"] = "2000-01-01T00:00:00Z"
            evaluate("J-A21", "elapsed expiry", "artifact expiry passed",
                     lambda: read_bundle(archive, past, backend))
            evaluate("J-A22", "inaccessible local artifact", "No such file",
                     lambda: read_bundle(Path(tmp) / "missing.zip", metadata, backend))

        missing = copy.deepcopy(baseline)
        missing["cases"].pop()
        empty = copy.deepcopy(baseline)
        empty["cases"] = []
        evaluate("J-C01", "asymmetric incomplete comparison", "missing or unexpected comparison cases",
                 lambda: compare(baseline, missing))
        evaluate("J-C02", "equally empty comparison (#680)", "empty|missing|incomplete",
                 lambda: compare(empty, empty))
        evaluate("J-C03", "equally incomplete comparison (#680)", "missing|incomplete|case count",
                 lambda: compare(missing, missing))
        report["baselineVerified"] = True
    except Exception as exc:
        report["baselineOrHarnessError"] = {"type": type(exc).__name__, "message": str(exc),
                                           "diagnostic": traceback.format_exc()}
    finally:
        report["sourceArchiveUnchanged"] = sha(archive.read_bytes()) == report["sourceArchiveSha256"]
        report["passed"] = (report.get("baselineVerified") is True
                            and report["sourceArchiveUnchanged"]
                            and len(report["results"]) == 33
                            and all(r["outcome"] == "rejected-as-expected" for r in report["results"]))
        (out / "negative-results.json").write_bytes(encode(report))
        print(json.dumps({k: v for k, v in report.items() if k != "results"}, indent=2))
        for result in report["results"]:
            print(result["id"], result["outcome"], result["observed"])
    return report["passed"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", required=True, type=Path)
    parser.add_argument("--artifact-metadata", required=True, type=Path)
    parser.add_argument("--backend", required=True, choices=["webgpu", "webgl2"])
    parser.add_argument("--out", type=Path)
    parser.add_argument("--baseline-only", action="store_true",
                        help="Verify a candidate positive baseline without injecting faults")
    args = parser.parse_args()
    metadata = json.loads(args.artifact_metadata.read_text())
    if args.baseline_only:
        verify_baseline(args.archive, metadata, args.backend)
        return 0
    if args.out is None:
        parser.error("--out is required unless --baseline-only is used")
    return 0 if run(args.archive, metadata, args.backend, args.out) else 1


if __name__ == "__main__":
    raise SystemExit(main())
