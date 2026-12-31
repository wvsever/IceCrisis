#!/usr/bin/env python3
"""Compare independently verified original artifacts, not standalone manifests."""
import argparse
import hashlib
import html
import io
import json
from pathlib import Path

from PIL import Image, ImageChops
from vpt_evidence import require_complete_comparison_cases

ENV_KEYS = ("renderer", "threeRevision", "adapter", "device", "environment")
CONFIG_KEYS = {"seed", "quality", "light", "camera", "viewport", "dpr", "tick",
               "hud", "course", "tape", "cameraTransform"}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def index(manifest, originals):
    rows = manifest["cases"]
    require(rows, "empty comparison evidence")
    result = {}
    paths = set()
    for row in rows:
        key = (row["session"], row["caseId"])
        path = row["original"]
        require(key not in result and path not in paths, "duplicate comparison case or original")
        require(path in originals and len(originals[path]) == row["bytes"]
                and digest(originals[path]) == row["sha256"], "original bytes mismatch")
        require(CONFIG_KEYS <= row["config"].keys(), "missing required capture configuration")
        require(row["actualBackend"] == manifest["backend"], "actual backend mismatch")
        result[key] = row
        paths.add(path)
    require(paths == set(originals), "unexpected original")
    require_complete_comparison_cases(manifest["scope"], result)
    return result


def reference(manifest, row):
    return dict(repository=manifest["repository"], checkout=manifest["checkout"],
                workflowHead=manifest.get("workflowHead", manifest["checkout"]),
                selectionVerification=manifest.get("selectionVerification", "NO_EXTERNAL_SELECTION"),
                expectedSelection=manifest.get("expectedSelection"),
                run=manifest["workflowRun"], attempt=manifest["runAttempt"],
                artifactId=manifest["artifactId"], artifactUrl=manifest["artifactUrl"],
                expiresAt=manifest["artifactExpiresAt"], original=row["original"],
                sha256=row["sha256"], bytes=row["bytes"], model=row["model"],
                buildDigest=row["buildDigest"], stateSha256=row["stateSha256"])


def pixel_metrics(a, b):
    with Image.open(io.BytesIO(a)) as ai, Image.open(io.BytesIO(b)) as bi:
        require(ai.format == bi.format == "PNG" and ai.size == bi.size == (1920, 1080),
                "original format or dimensions mismatch")
        ai.load()
        bi.load()
        difference = ImageChops.difference(ai.convert("RGBA"), bi.convert("RGBA"))
        channels = difference.split()
        mask = channels[0]
        for channel in channels[1:]:
            mask = ImageChops.lighter(mask, channel)
        count = sum(mask.histogram()[1:])
        box = mask.getbbox()
        return dict(pixelsEqual=count == 0, changedPixels=count,
                    totalPixels=ai.width * ai.height, changedBounds=list(box) if box else None)


def compare_verified(before, before_bytes, after, after_bytes):
    require(before["schemaVersion"] == after["schemaVersion"] == 1, "unsupported manifest")
    require(before["repository"] == after["repository"] and
            before["scope"] == after["scope"] and before["backend"] == after["backend"],
            "repository/scope/backend mismatch")
    a, b = index(before, before_bytes), index(after, after_bytes)
    require(a.keys() == b.keys(), "missing or unexpected comparison cases")
    results = []
    for key in sorted(a):
        left, right = a[key], b[key]
        differences = sorted(k for k in left["config"].keys() | right["config"].keys()
                             if k not in left["config"] or k not in right["config"]
                             or left["config"][k] != right["config"][k])
        if left["stateSha256"] != right["stateSha256"]:
            differences.append("stateSha256")
        if left["browser"] != right["browser"]:
            differences.append("browser")
        env_a, env_b = left.get("provenanceFrame"), right.get("provenanceFrame")
        if not isinstance(env_a, dict) or not isinstance(env_b, dict) or any(
                k not in env_a or k not in env_b or env_a[k] is None or env_b[k] is None
                for k in ENV_KEYS):
            differences.append("rendererEnvironmentUnavailable")
        else:
            differences.extend("renderer." + k for k in ENV_KEYS if env_a[k] != env_b[k])
        result = dict(session=key[0], caseId=key[1], matched=not differences,
                      mismatchFields=differences, before=reference(before, left),
                      after=reference(after, right),
                      modelChanged=left["model"] != right["model"],
                      pngBytesEqual=left["sha256"] == right["sha256"],
                      metrics=pixel_metrics(before_bytes[left["original"]], after_bytes[right["original"]]))
        results.append(result)
    return dict(schemaVersion=1, scope=before["scope"], backend=before["backend"],
                status="MATCHED_CONFIGURATION_AND_STATE" if all(r["matched"] for r in results)
                else "UNMATCHED_CONFIGURATION_OR_STATE",
                visualInspection="NOT_ATTESTED_BY_TOOL",
                limitations=["Pixel differences are descriptive, not artistic acceptance.",
                             "Model changes are reported separately and may be the intended variable.",
                             "Matching receipts do not prove independent review."], cases=results)


def write_comparison(out, before, before_bytes, after, after_bytes, report):
    out.mkdir(parents=True, exist_ok=False)
    page = ["<!doctype html><meta charset=utf-8><title>VPT comparison</title>",
            "<h1>" + html.escape(report["status"]) + "</h1>",
            "<p>Open both original PNGs. Metrics do not establish artistic acceptance.</p>"]
    for row in report["cases"]:
        page.append("<h2>" + html.escape(row["session"] + " / " + row["caseId"]) + "</h2>")
        page.append("<p>Differences: " + html.escape(", ".join(row["mismatchFields"]) or "none") + "</p>")
        for side, originals in (("before", before_bytes), ("after", after_bytes)):
            ref = row[side]
            relative = side + "/" + ref["original"]
            target = out / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            data = originals[ref["original"]]
            target.write_bytes(data)
            require(digest(target.read_bytes()) == ref["sha256"], "comparison output hash mismatch")
            page.append(f'<p><a href="{html.escape(relative, quote=True)}">{side} original PNG</a> | '
                        f'<a href="{html.escape(ref["artifactUrl"], quote=True)}">Actions artifact</a> | '
                        f'{ref["sha256"]} | expires {html.escape(ref["expiresAt"])}</p>')
    (out / "comparison.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    (out / "index.html").write_text("\n".join(page), encoding="utf-8")


def main():
    from vpt_evidence import read_bundle, selection_args
    parser = argparse.ArgumentParser(description=__doc__)
    for side in ("before", "after"):
        parser.add_argument("--" + side + "-archive", type=Path, required=True)
        parser.add_argument("--" + side + "-metadata", type=Path, required=True)
        parser.add_argument("--" + side + "-selection", type=Path,
                            help="Exact trusted Factory DEV resolution JSON for this side")
    parser.add_argument("--backend", choices=["webgpu", "webgl2"], required=True)
    parser.add_argument("--profile", choices=["targeted", "comprehensive"], default="targeted")
    parser.add_argument("--suite", choices=["engine", "anatomy"], default="engine")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    def load(side):
        return read_bundle(getattr(args, side + "_archive"),
                           json.loads(getattr(args, side + "_metadata").read_text()),
                           args.backend, args.profile, args.suite,
                           **selection_args(getattr(args, side + "_selection")))
    before, before_bytes = load("before")
    after, after_bytes = load("after")
    report = compare_verified(before, before_bytes, after, after_bytes)
    write_comparison(args.out, before, before_bytes, after, after_bytes, report)
    print(report["status"])
    if report["status"] != "MATCHED_CONFIGURATION_AND_STATE":
        raise SystemExit(1)


if __name__ == "__main__":
    main()
