#!/usr/bin/env python3
"""Verify and index an original VPT targeted capture artifact; never publish artwork."""
import argparse
import hashlib
import html
import io
import json
import re
import stat
import zipfile
from datetime import datetime
from pathlib import Path, PurePosixPath

from PIL import Image, ImageDraw

from vpt_transport import verify_transport, verify_provenance
from vpt_anatomy_slice import SLICE, anatomy_plan, verify_anatomy_case

MAX_FILES = 200
MAX_BYTES = 100 * 1024 * 1024
REPO = "wvsever/IceCrisis"
CASE_IDS = {"engine-spawn", "engine-tick-2"}
HEX40 = re.compile(r"[0-9a-f]{40}\Z")
HEX64 = re.compile(r"[0-9a-f]{64}\Z")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def validate_selection(selection):
    """Validate an explicit DEV resolution from the trusted Factory selector, not the ZIP."""
    fields = {"gameCommit": HEX40, "selectionCommit": HEX40, "revision": HEX64,
              "glbSha256": HEX64, "levelsSha256": HEX64}
    require(isinstance(selection, dict) and set(selection) == set(fields),
            "invalid explicit DEV selection fields")
    require(all(isinstance(selection[k], str) and pattern.fullmatch(selection[k])
                for k, pattern in fields.items()), "invalid immutable DEV selection")
    return selection


def selection_args(path):
    if path is None:
        return {}
    selection = validate_selection(json.loads(path.read_text(encoding="utf-8")))
    return dict(expected_checkout=selection["gameCommit"], expected_selection=selection)


def read_bundle(archive, artifact, expected_backend, profile='targeted', suite='engine', *,
                expected_checkout=None, expected_selection=None):
    """Metadata must originate from the authenticated Actions run artifact listing."""
    run = artifact["workflow_run"]
    workflow_head = run["head_sha"]
    require(HEX40.fullmatch(workflow_head), "invalid workflow head")
    head = expected_checkout if expected_checkout is not None else workflow_head
    if expected_selection is not None:
        validate_selection(expected_selection)
        require(expected_checkout == expected_selection["gameCommit"], "admitted game checkout mismatch")
        require(re.fullmatch(r"sha256:[0-9a-f]{64}", artifact.get("digest") or ""),
                "admitted selection requires an authenticated-source archive digest")
    require(HEX40.fullmatch(head), "invalid checkout")
    require(type(artifact["id"]) is int and artifact["id"] > 0 and
            type(run["id"]) is int and run["id"] > 0, "invalid IDs")
    require(artifact["expired"] is False, "artifact expired")
    expiry = datetime.fromisoformat(artifact["expires_at"].replace("Z", "+00:00"))
    require(expiry.tzinfo is not None, "missing expiry timezone")
    require(expiry > datetime.now(expiry.tzinfo), "artifact expiry passed")
    require(expected_backend in {"webgpu", "webgl2"}, "unsupported backend")
    require((profile, suite) in {('targeted', 'engine'), ('comprehensive', 'engine'),
                                 ('comprehensive', 'anatomy')}, 'unsupported evidence profile/suite')
    case_scope = 'slice' if suite == 'anatomy' else 'witness'
    suffix = f'-{suite}-{case_scope}' if profile == 'comprehensive' else ''
    match = re.fullmatch(r'vpt-' + head + '-' + profile + '-' + expected_backend + suffix +
                         r'-([1-9][0-9]*)', artifact['name'])
    require(match, "artifact name mismatch")
    attempt = int(match.group(1))
    require(0 < archive.stat().st_size <= MAX_BYTES, "ZIP size budget")
    require(archive.stat().st_size == artifact["size_in_bytes"], "ZIP size mismatch")
    if artifact.get("digest"):
        require(artifact["digest"] == "sha256:" + sha(archive.read_bytes()), "archive digest mismatch")
    with zipfile.ZipFile(archive) as z:
        entries = z.infolist()
        require(len(entries) <= MAX_FILES and sum(i.file_size for i in entries) <= MAX_BYTES,
                "archive budget exceeded")
        files = {}
        for entry in entries:
            name = entry.filename
            p = PurePosixPath(name)
            require(not entry.is_dir() and not p.is_absolute() and p.as_posix() == name
                    and ".." not in p.parts and "\\" not in name
                    and not any(ord(ch) < 32 or ord(ch) > 126 for ch in name)
                    and not stat.S_ISLNK(entry.external_attr >> 16)
                    and name not in files, "unsafe or duplicate archive path")
            files[name] = z.read(entry)
    origin = json.loads(files["ci-build-origin.json"])
    require(origin["head"] == head and int(origin["producerRun"]) == run["id"]
            and int(origin["producerAttempt"]) == attempt, "build origin mismatch")
    for field in ("revision", "modelSha256", "inventoryDigest"):
        require(HEX64.fullmatch(origin[field]), "invalid origin " + field)
    transport = verify_transport(files, origin, expected_backend, REPO, profile, suite, case_scope)
    if profile == 'comprehensive':
        require(origin.get('diagnosticCamera') is True, 'missing diagnostic build identity')
    require(not any(p.endswith('/capture-failure.json') for p in files), 'capture failure evidence present')
    anatomy_index, anatomy_cases = anatomy_plan(files, origin, expected_backend) if suite == 'anatomy' else (None, {})
    rows, originals, receipts, hashes = [], {}, {}, set()
    for path in sorted(files):
        if not path.endswith("/capture-run.json"):
            continue
        receipt = json.loads(files[path])
        receipt_key = PurePosixPath(path).parent.name
        if suite == 'anatomy':
            require(path in anatomy_cases, 'unexpected anatomy receipt')
            spec, result = anatomy_cases[path]
            session = 'anatomy'
            require(receipt_key == spec['id'], 'anatomy receipt directory mismatch')
        else:
            session = receipt_key
            require(session in {'first', 'second'}, 'unexpected engine session')
        require(receipt_key not in receipts, 'duplicate receipt')
        receipts[receipt_key] = path
        require(receipt["captureProtocol"] == 1 and receipt["status"] == "captured"
                and receipt["checkout"] == head and receipt["commit"] == head
                and receipt["build"]["commit"] == head, "capture checkout or status mismatch")
        settings = receipt["settings"]
        model = settings["model"]
        require(model["sha256"] == origin["modelSha256"], "model bytes mismatch")
        require(HEX64.fullmatch(model["revision"]), "invalid capture model revision")
        if origin["stage"] == "legacy":
            require(model["stage"] == "legacy-approved" and origin["revision"] == origin["modelSha256"]
                    and not origin["selectionCommit"], "legacy identity mismatch")
        else:
            require(origin["stage"] in {"DEV", "TST"}
                    and model["stage"].upper() == origin["stage"]
                    and model["revision"] == origin["revision"]
                    and HEX40.fullmatch(origin["selectionCommit"])
                    and receipt["stageManifestSha256"] == origin["stageManifestSha256"],
                    "staged identity mismatch")
        if expected_selection is not None:
            require(origin["stage"] == "DEV" and model.get("selectionCommit") == expected_selection["selectionCommit"]
                    and origin["selectionCommit"] == expected_selection["selectionCommit"]
                    and model["revision"] == expected_selection["revision"]
                    and model["sha256"] == expected_selection["glbSha256"],
                    "wrong admitted Frost selection")
            for ledger in (receipt["assets"]["files"], receipt["runtimeAssets"]["sessions"][0]["files"]):
                levels = [f for f in ledger if f["path"] == "models/polar-bear-cub.levels"]
                require(len(levels) == 1 and levels[0]["sha256"] == expected_selection["levelsSha256"],
                        "wrong or missing admitted levels bytes")
        require(settings["backend"] == expected_backend, "requested backend mismatch")
        loaded = [f for f in receipt["assets"]["files"] if f["path"] == "models/polar-bear-cub.glb"]
        require(len(loaded) == 1 and loaded[0]["sha256"] == model["sha256"], "observed model receipt mismatch")
        require(receipt["runtimeAssets"]["status"] == "response-bytes-matched", "missing runtime response witness")
        require(HEX64.fullmatch(receipt["build"]["digest"]), "missing capture build digest")
        provenance = verify_provenance(receipt, expected_backend, origin)
        captures = receipt["captures"]
        required_cases = {spec['id']} if suite == 'anatomy' else CASE_IDS
        require(len(captures) == len(required_cases) and {c['id'] for c in captures} == required_cases,
                'missing, duplicate or unexpected capture case')
        if profile == 'comprehensive':
            require(provenance.get('schemaVersion') in (3, 4, 5, 6, 7), 'missing comprehensive served-build provenance')
        for c in captures:
            case = c["id"]
            require(c["file"] == case + ".png", "unexpected screenshot filename")
            png = str(PurePosixPath(path).parent / c["file"])
            require(png not in originals and png in files, "missing or duplicate original")
            data = files[png]
            require(len(data) == c["bytes"] and sha(data) == c["sha256"], "PNG hash or size mismatch")
            frame = c["frame"]
            require(frame["graphics"]["backend"] == expected_backend
                    and frame["context"] == expected_backend
                    and frame["graphics"]["phase"] == "ready", "actual backend mismatch")
            require((c["width"], c["height"]) == (1920, 1080), "not full review resolution")
            with Image.open(io.BytesIO(data)) as im:
                require(im.format == "PNG" and im.size == (1920, 1080), "PNG format or dimensions mismatch")
                im.load()
            originals[png] = data
            hashes.add(c["sha256"])
            config = {k: settings[k] for k in ("seed", "quality", "light", "camera", "viewport", "dpr")}
            config.update(tick=c["tick"], hud=c["hud"], course=receipt["courseSha256"],
                          tape=receipt["tapeSha256"], cameraTransform=frame["camera"]["resolved"])
            if suite == 'anatomy':
                config.update(verify_anatomy_case(receipt, c, spec, result, anatomy_index))
            rows.append(dict(caseId=case, session=session, original=png, sha256=c["sha256"],
                             bytes=len(data), width=c["width"], height=c["height"],
                             config=config, captureReceipt=path, model=model,
                             buildDigest=receipt["build"]["digest"], browser=receipt["browser"],
                             actualBackend=frame["graphics"]["backend"],
                             provenanceStatus=provenance["status"],
                             provenanceFrame=next((f for f in provenance.get("frames", []) if f["id"] == case), None),
                             provenanceLimitations=provenance.get("limitations", []),
                             stateSha256=c["stateSha256"], limitations=receipt.get("limitations", [])))
    expected_receipts = {s['id'] for s, _ in anatomy_cases.values()} if suite == 'anatomy' else {'first', 'second'}
    require(set(receipts) == expected_receipts, 'missing required capture receipt')
    copies = []
    for path, data in files.items():
        if path.lower().endswith(".png") and path not in originals:
            require("/attachments/" in path and sha(data) in hashes, "unexpected original or diagnostic PNG: " + path)
            copies.append({"path": path, "sha256": sha(data)})
    scope = f'{profile}-{suite}-{case_scope}-v{anatomy_index["catalogueVersion"] if anatomy_index else 1}'
    manifest = dict(schemaVersion=1, scope=scope, repository=REPO,
                    captureProfile=profile, suite=suite, catalogueCase=case_scope,
                    catalogueLimitations=anatomy_index['limitations'] if anatomy_index else [],
                    checkout=head, workflowHead=workflow_head, workflowRun=run["id"], runAttempt=attempt,
                    artifactId=artifact["id"], artifactName=artifact["name"],
                    artifactExpiresAt=artifact["expires_at"], artifactDigest=artifact.get("digest"),
                    artifactUrl=f"https://github.com/{REPO}/actions/runs/{run['id']}/artifacts/{artifact['id']}",
                    origin=origin, backend=expected_backend, cases=rows, reporterCopies=copies,
                    transportVerification=transport,
                    selectionVerification="EXPECTED_DEV_SELECTION_MATCHED" if expected_selection is not None
                    else "NO_EXTERNAL_SELECTION",
                    expectedSelection=expected_selection,
                    visualInspection="NOT_ATTESTED_BY_TOOL")
    return manifest, originals


def write_review(out, manifest, originals):
    out.mkdir(parents=True, exist_ok=False)
    for path, data in originals.items():
        dest = out / path
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)
        require(sha(dest.read_bytes()) == sha(data), "output readback mismatch")
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    page = ["<!doctype html><meta charset=utf-8><title>VPT evidence</title>",
            f"<h1>{html.escape(manifest['scope'])} (not artistic acceptance)</h1>",
            f"<p>Checkout: {manifest['checkout']} | {manifest['backend']} | expiry {html.escape(manifest['artifactExpiresAt'])}</p>",
            f'<p><a href="{manifest["artifactUrl"]}">Original Actions artifact</a></p>']
    sheet = Image.new("RGB", (960, 304 * len(manifest["cases"])), "white")
    draw = ImageDraw.Draw(sheet)
    for index, row in enumerate(manifest["cases"]):
        label = f"{row['session']} / {row['caseId']}"
        path = row["original"]
        page.append(f'<h2>{html.escape(label)}</h2><p>{row["sha256"]}</p><a href="{html.escape(path, quote=True)}">Original PNG (1920 x 1080)</a>')
        with Image.open(io.BytesIO(originals[path])) as im:
            im.thumbnail((480, 270))
            sheet.paste(im.convert("RGB"), (0, index * 304))
        draw.text((490, index * 304 + 12), label, fill="black")
        draw.text((490, index * 304 + 32), row["sha256"][:24], fill="black")
        draw.text((0, index * 304 + 275), "Preview only; see index.html for original", fill="black")
    sheet.save(out / "contact-sheet.png")
    (out / "index.html").write_text("\n".join(page), encoding="utf-8")


def require_complete_comparison_cases(scope, keys):
    """Match the authoritative catalogue, not merely two mutually equal subsets."""
    if scope in {"targeted-engine-witness-v1", "comprehensive-engine-witness-v1"}:
        expected = {(session, case) for session in ("first", "second") for case in CASE_IDS}
    elif re.fullmatch(r"comprehensive-anatomy-slice-v[2-8]", scope):
        expected = {("anatomy", case) for case in SLICE}
    else:
        raise ValueError("unsupported comparison scope")
    require(set(keys) == expected, "missing or unexpected comparison cases: incomplete catalogue")


def compare(before, after):
    """No pixel acceptance claim; only match equivalent capture configurations."""
    require(before["schemaVersion"] == after["schemaVersion"] == 1, "unsupported manifest")
    require(before["scope"] == after["scope"] and before["backend"] == after["backend"], "scope/backend mismatch")
    def indexed(m):
        result = {(r["session"], r["caseId"]): r for r in m["cases"]}
        require(len(result) == len(m["cases"]), "duplicate case")
        require_complete_comparison_cases(m["scope"], result)
        return result
    a, b = indexed(before), indexed(after)
    require(a.keys() == b.keys(), "missing or unexpected comparison cases")
    return [dict(session=k[0], caseId=k[1], matched=a[k]["config"] == b[k]["config"],
                 before=dict(artifact=before["artifactUrl"], original=a[k]["original"], sha256=a[k]["sha256"]),
                 after=dict(artifact=after["artifactUrl"], original=b[k]["original"], sha256=b[k]["sha256"]))
            for k in sorted(a)]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    inspect = sub.add_parser("inspect")
    inspect.add_argument("--archive", required=True, type=Path)
    inspect.add_argument("--artifact-metadata", required=True, type=Path)
    inspect.add_argument("--backend", required=True, choices=["webgpu", "webgl2"])
    inspect.add_argument('--profile', choices=['targeted', 'comprehensive'], default='targeted')
    inspect.add_argument('--suite', choices=['engine', 'anatomy'], default='engine')
    inspect.add_argument('--selection', type=Path, help='Exact trusted Factory DEV resolution JSON')
    inspect.add_argument("--out", required=True, type=Path)
    comparison = sub.add_parser("compare")
    comparison.add_argument("before", type=Path)
    comparison.add_argument("after", type=Path)
    args = parser.parse_args()
    if args.command == "inspect":
        manifest, originals = read_bundle(args.archive, json.loads(args.artifact_metadata.read_text()),
                                          args.backend, args.profile, args.suite, **selection_args(args.selection))
        write_review(args.out, manifest, originals)
        print("Originals verified and decoded; visual inspection still requires an agent.")
    else:
        matches = compare(json.loads(args.before.read_text()), json.loads(args.after.read_text()))
        print(json.dumps(matches, indent=2))
        if not all(m["matched"] for m in matches):
            raise SystemExit(1)


if __name__ == "__main__":
    main()
