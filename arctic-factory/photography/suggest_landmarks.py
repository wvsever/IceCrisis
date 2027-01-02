#!/usr/bin/env python3
"""Suggest, never approve, corresponding photographic landmarks using CPU OpenCV."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

import cv2 as cv
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tests"))
from check_captures import check_captures, read_json, CASE_ID

MAX_PIXELS = 8_500_000
MAX_SIDE = 1600
MAX_FEATURES = 2400
RATIO = 0.75
TOLERANCE = 6.0


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def decode(data):
    image = cv.imdecode(np.frombuffer(data, np.uint8), cv.IMREAD_COLOR)
    require(image is not None, "cannot decode image")
    require(0 < image.shape[0] * image.shape[1] <= MAX_PIXELS, "image too large")
    return image


def detect(image, mask=None):
    h, w = image.shape[:2]
    scale = min(1.0, MAX_SIDE / max(w, h))
    ww, hh = max(1, round(w * scale)), max(1, round(h * scale))
    gray = cv.cvtColor(image, cv.COLOR_BGR2GRAY)
    if (ww, hh) != (w, h):
        gray = cv.resize(gray, (ww, hh), interpolation=cv.INTER_AREA)
        if mask is not None:
            mask = cv.resize(mask, (ww, hh), interpolation=cv.INTER_NEAREST)
    orb = cv.ORB_create(nfeatures=MAX_FEATURES, scaleFactor=1.2, nlevels=8)
    keys, descriptors = orb.detectAndCompute(gray, mask)
    points = np.array([[(k.pt[0] + .5) * w / ww - .5,
                        (k.pt[1] + .5) * h / hh - .5] for k in keys], dtype=np.float64).reshape(-1, 2)
    return points, descriptors


def mutual_matches(a, b):
    if a is None or b is None or min(len(a), len(b)) < 2:
        return []
    matcher = cv.BFMatcher(cv.NORM_HAMMING)
    def directional(x, y):
        return {m.queryIdx: (m.trainIdx, float(m.distance))
                for row in matcher.knnMatch(x, y, k=2) if len(row) == 2
                for m, n in [row] if m.distance < RATIO * n.distance}
    forward, backward = directional(a, b), directional(b, a)
    return sorted([(i, j, d) for i, (j, d) in forward.items()
                   if j in backward and backward[j][0] == i],
                  key=lambda p: (p[2], p[0], p[1]))


def spread(points, shape):
    if len(points) < 3:
        return 0.0
    return float(cv.contourArea(cv.convexHull(points.astype(np.float32)))) / (shape[0] * shape[1])


def suggest(reference, capture, exclusions=()):
    cv.setNumThreads(1)
    cv.setRNGSeed(24)
    mask = np.full(capture.shape[:2], 255, dtype=np.uint8)
    for box in exclusions:
        require(isinstance(box, list) and len(box) == 4 and
                all(type(v) is int for v in box), "invalid exclusion")
        x, y, w, h = box
        require(x >= 0 and y >= 0 and w > 0 and h > 0 and
                x+w <= mask.shape[1] and y+h <= mask.shape[0], "exclusion outside capture")
        mask[y:y+h, x:x+w] = 0
    a, da = detect(reference)
    b, db = detect(capture, mask)
    matches = mutual_matches(da, db)
    result = {"status": "insufficient-correspondence", "referenceKeypoints": len(a),
              "captureKeypoints": len(b), "mutualRatioMatches": len(matches),
              "inliers": 0, "suggestions": [], "manualReviewRequired": True}
    if len(matches) < 8:
        return result
    src = np.array([a[i] for i, _, _ in matches])
    dst = np.array([b[j] for _, j, _ in matches])
    fit, inliers = cv.estimateAffinePartial2D(src, dst, method=cv.RANSAC,
        ransacReprojThreshold=TOLERANCE, maxIters=3000, confidence=.995, refineIters=10)
    if fit is None or inliers is None or not np.isfinite(fit).all():
        return result
    errors = np.linalg.norm(src @ fit[:, :2].T + fit[:, 2] - dst, axis=1)
    keep = inliers.ravel().astype(bool) & (errors <= TOLERANCE)
    # ORB may place several keypoints on one feature. Count spatially distinct pairs.
    chosen = []
    for i in sorted(np.flatnonzero(keep), key=lambda i: (errors[i], matches[i][2], int(i))):
        if all(np.linalg.norm(src[i] - src[j]) >= 12 and np.linalg.norm(dst[i] - dst[j]) >= 12 for j in chosen):
            chosen.append(i)
    scale = float(np.hypot(fit[0, 0], fit[1, 0]))
    rs, cs = spread(src[chosen], reference.shape), spread(dst[chosen], capture.shape)
    ratio = float(keep.sum() / len(matches))
    result.update(inliers=int(keep.sum()), distinctInliers=len(chosen), inlierRatio=ratio,
                  referenceHullShare=rs, captureHullShare=cs, proposedTransform=fit.tolist(),
                  scale=scale, residualRmsPixels=float(np.sqrt(np.mean(errors[keep]**2))) if keep.any() else None)
    if len(chosen) < 8 or ratio < .35 or min(rs, cs) < .02 or not .1 <= scale <= 10:
        result["status"] = "weak-or-clustered-correspondence"
        return result
    # Return spatially distributed proposals, not the verified landmarks field.
    selected = [chosen[0]]
    remaining = set(chosen[1:])
    while remaining and len(selected) < 40:
        i = max(remaining, key=lambda i: (min(np.linalg.norm(src[i]-src[j]) for j in selected), -int(i)))
        selected.append(i)
        remaining.remove(i)
    result["status"] = "candidate-correspondence-review-required"
    result["suggestions"] = [{"pair": [*src[i].tolist(), *dst[i].tolist()],
        "residualPixels": float(errors[i]), "hammingDistance": matches[i][2]} for i in selected]
    return result


def from_spec(path):
    spec = read_json(path.read_bytes())
    require(spec.get("schemaVersion") == 1, "unsupported specification")
    case = spec.get("case", "")
    require(isinstance(case, str) and CASE_ID.fullmatch(case), "invalid case")
    root = path.resolve().parent
    directory = (root / spec["captureDirectory"]).resolve()
    manifest = read_json((directory / "captures.json").read_bytes())
    require(re.fullmatch(r"[0-9a-f]{40}", str(manifest.get("commit"))), "invalid commit")
    require(manifest.get("backend") in ("webgpu", "webgl2"), "invalid backend")
    cases = manifest.get("expected")
    require(isinstance(cases, list) and 0 < len(cases) <= 100 and
            all(isinstance(c, str) and CASE_ID.fullmatch(c) for c in cases) and case in cases, "invalid manifest cases")
    receipt = read_json((directory / (case + ".json")).read_bytes())
    size = (receipt["image"]["width"], receipt["image"]["height"])
    require(all(type(v) is int and v > 0 for v in size) and size[0]*size[1] <= MAX_PIXELS, "invalid size")
    problems = check_captures(directory, commit=manifest["commit"], cases=cases, size=size, backend=manifest["backend"])
    require(not problems, "capture integrity failed: " + "; ".join(problems[:5]))
    capture_bytes = (directory / (case + ".png")).read_bytes()
    require(digest(capture_bytes) == receipt["image"]["sha256"], "capture hash changed")
    ref = spec["reference"]
    require(all(isinstance(ref.get(k), str) and ref[k].strip() for k in ("source", "rights", "date")), "missing reference provenance")
    reference_bytes = (root / ref["path"]).read_bytes()
    require(digest(reference_bytes) == ref.get("sha256"), "reference hash mismatch")
    require(isinstance(spec.get("conditions"), str) and spec["conditions"].strip(), "missing conditions")
    capture, reference = decode(capture_bytes), decode(reference_bytes)
    require((capture.shape[1], capture.shape[0]) == size, "capture size mismatch")
    exclusions = spec.get("exclusions", [])
    require(isinstance(exclusions, list) and len(exclusions) <= 100, "invalid exclusions")
    result = suggest(reference, capture, exclusions)
    return {"schemaVersion": 1, "kind": "unverified-landmark-suggestions",
            "method": "ORB mutual Hamming ratio + RANSAC partial affine", "opencvVersion": cv.__version__,
            "numpyVersion": np.__version__, "ratioThreshold": RATIO, "ransacTolerancePixels": TOLERANCE,
            "case": case, "commit": manifest["commit"], "sceneRevision": manifest["sceneRevision"],
            "backend": manifest["backend"], "captureSha256": digest(capture_bytes),
            "reference": {k: ref[k] for k in ("source", "rights", "date", "sha256")},
            "referenceSize": [reference.shape[1], reference.shape[0]], "captureSize": list(size),
            "conditions": spec["conditions"], "exclusions": exclusions, **result}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("spec", type=Path)
    args = parser.parse_args()
    try:
        print(json.dumps(from_spec(args.spec), indent=2, allow_nan=False))
    except (OSError, ValueError, KeyError, TypeError, cv.error) as error:
        print(error, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
