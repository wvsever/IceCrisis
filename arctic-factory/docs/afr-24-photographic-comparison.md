# AFR-24 — photographic comparison (DEV)

Use the existing [capture pipeline](../runtime/capture.mjs), [capture integrity checker](../tests/check_captures.py) and [matched render review loop](../scenes/review_landscape.py). The new offline photographic comparison command consumes capture artifacts; it does not render, modify originals, promote assets or replace the existing render-to-render repetition/contrast checks.

## First benchmark: Aguilonius headquarters

See [existing photo review](aguilonius-photo-review.md) for owner-supplied restricted Street View references and original capture run IDs. Do not put these photographs, derived imagery or full capture sets in Git. Keep them in authorized project storage. The office is an Arctic interpretation; compare fixed architectural features first, not Belgian summer vegetation to Arctic snow. The photos are not survey drawings.

1. Produce actual original captures using the existing AFR-10 route. Run check_captures.py for the full artifact, exact commit, camera cases, size and backend. Prefer office-front, office-street, office-gable and office-chargers where present in the descriptor; confirm the camera actually matches the photo.
2. Select at least three widely separated corresponding stable landmarks in the **orientation-corrected** reference and original capture, in pixel coordinates. Avoid using the feature under investigation as an alignment anchor. Record viewpoint, lighting, snow/season, occlusion and exposure. Exclude unrelated objects and borders explicitly. Do not use a flexible warp to conceal geometry defects.
3. In runtime/, run npm ci with the existing lockfile, then node photo-compare.mjs /path/spec.json /path/new-review-dir. The parent of the output must exist. No browser, GPU, paid API or network at comparison time. The existing pinned sharp dependency decodes ordinary photos and produces derived PNG views; original bytes remain untouched.

Example specification (replace all placeholders with measured values; not actual evidence):

```json
{
  "schemaVersion": 1,
  "captureDirectory": "/project/captures",
  "case": "office-front--clear-daylight",
  "reference": {
    "path": "/project/private/front.jpg",
    "sha256": "<actual SHA-256>",
    "source": "<reference origin or internal receipt ID>",
    "date": "<capture date or explicitly unknown>",
    "rights": "<usage restrictions>"
  },
  "conditions": "Describe camera perspective, lighting, season, occlusions and exposure.",
  "landmarks": [[100,100,120,110],[400,100,420,110],[100,300,120,310]],
  "maxResidualPixels": 8,
  "exclusions": []
}
```

The landmarks above are illustrative only. Exclusions are capture-space [left,top,width,height] rectangles. A poor fit or less than 25% valid coverage fails the comparison rather than silently stretching the photo. The fixed tolerance and coverage are exploratory safeguards, not acceptance thresholds. Images over 8.5 megapixels are rejected. For cameras with significant parallax, use unaligned original side-by-side review instead.

## Outputs and assessment

Open index.html: unaligned previews, aligned reference, 50% overlay, amplified RGB difference, and paired crops of the twelve highest absolute-error windows. valid-mask.png marks overlap and exclusions. photo-report.json records source and receipt hashes, exact capture revision/backend/camera/lighting, provenance, landmarks/residuals, coverage, color/contrast/edge diagnostics and region coordinates. PNG previews and overlays are derivatives, never original evidence. The report does not certify that the supplied source is authentic or legally reusable.

Review the original images, silhouette and proportions, relative opening positions, material and texture scale, surface detail, shadow and illumination separately. For each confirmed defect, attach a region, observed discrepancy, hypothesized cause (geometry/material/lighting/camera/season/occlusion/exposure/unknown), confidence and proposed next capture. A high difference is not a defect; a low difference is not photorealism. Use matched render-to-render comparisons for before/after, LOD and repeatability; use photographic diagnostics only to inform independent AFR-12 visual judgement. Do not compare numerical scores across changed masks, landmarks, photos or capture settings.

## CPU techniques evaluated

- Existing sharp/libvips and a constrained least-squares 2D similarity fit: selected for this increment, no new dependency. Preserves relative proportions better than unconstrained projective warping but cannot remove parallax or lens distortion.
- OpenCV ORB/Hamming feature matches, ratio or mutual filtering, RANSAC partial-affine estimation: promising next increment for assisted landmarks; repeated windows, snow and render/photo appearance can yield false matches. Require spatial spread, residuals, inlier statistics and independent holdout points before adoption. See https://docs.opencv.org/4.x/dc/dc3/tutorial_py_matcher.html .
- Structural similarity: scikit-image provides sliding-window SSIM with explicit data range (https://scikit-image.org/docs/stable/api/skimage.metrics.html). This increment reports a transparent non-overlapping 64-pixel luminance SSIM-style statistic and RGB byte/gradient differences, not canonical SSIM, a perceptual model or calibrated material color. Evaluate canonical SSIM and CPU perceptual methods against actual references before introducing dependencies or thresholds.

Synthetic unit tests run under existing npm test; they are not photographs. Automatic feature detection, silhouette segmentation, calibrated color, robust perspective matching, actual headquarters benchmark and additional vehicle/ship/environment benchmark datasets remain follow-ups. No original screenshot was generated or inspected by this implementation increment.
