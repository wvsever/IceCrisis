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

## Independent geometric measurements (second AFR-24 increment)

Add an optional `features` array to the same specification. These are **not** alignment landmarks. Use stable independent holdouts to check camera compatibility, then annotate the feature under investigation separately. Example coordinates are illustrative:

```json
[
  {"id":"roof-corner-check","kind":"holdout","reference":[[180,90]],"capture":[[200,100]]},
  {"id":"front-window-width","kind":"segment","reference":[[210,180],[250,180]],"capture":[[230,190],[275,190]]},
  {"id":"entrance-outline","kind":"contour","reference":[[310,200],[350,200],[350,280],[310,280]],"capture":[[330,210],[370,210],[370,295],[330,295]]}
]
```

All points use original orientation-corrected image pixels, ordered correspondingly. A point or holdout has one pair, a segment two endpoints, and a contour 3–128 ordered matching vertices with no repeated closing point or self-intersections. The fit is never recalculated using these measurements. Reported offsets point from the aligned reference to the capture. Segment and projected contour area changes are relative to the aligned photo, not real-world dimensions; the contour vertex centroid is not the polygon's area centroid. Holdout errors beyond the alignment tolerance flag viewpoint/anchor review without suppressing the evidence; missing holdouts are explicitly unverified. These diagnostics cannot distinguish camera parallax from an actual geometry change. Do not mark a feature as defective based on a threshold alone.

For the office, nominate stable roof/eave corners outside the feature of interest as holdouts; annotate window center positions, widths, roof openings, and gable panel outlines. For a ship use hull outline, bridge height and porthole spacing. For vehicles use wheel centres, wheelbase and body outline. This is manual annotation support, not automatic segmentation or feature detection. No actual reference coordinates were available for this increment.

## Assisted landmark proposals (third increment)

The optional [CPU OpenCV helper](../photography/README.md) consumes the same specification before manual landmarks are supplied. It checks capture and reference integrity, suggests ORB mutual-ratio matches filtered by RANSAC and spatial spread, and writes separate JSON evidence. Inspect candidates and independently annotate holdouts before using the existing comparison command. No automatic fit or photographic acceptance is applied. Actual headquarters qualification remains outstanding.

## Masked perceptual diagnostics (fourth increment)

The separate perceptual section preserves older tile statistics and adds Gaussian-weighted luminance SSIM (11×11 window, sigma 1.5, population covariance, data range 255, K1=.01/K2=.03), CIEDE2000 (sRGB to CIELAB D65, unit weighting), and central-difference luminance gradient vector error. The fixed stride-4 grid bounds CPU work; this is sampled rather than dense SSIM. Every support pixel must be valid; no padding or excluded-pixel leakage. Global and 64px tile means include separate valid sample counts; no valid samples means null, not zero. Tiles are assigned by sample centre. Thin defects may be missed. Compare only under identical mask, grid, alignment and camera conditions. Pixel colour is not calibrated material reflectance; shadows, exposure and perspective can affect all three measures. None is a causal classifier or quality gate.

Methods: Wang et al. (2004), DOI 10.1109/TIP.2003.819861; Sharma, Wu and Dalal (2005), DOI 10.1002/col.20070. Tests include published Lab pairs and synthetic masked/shifted images. No additional dependencies. Actual headquarters comparison remains unverified.

## Revision-to-revision defect history (fifth increment)

The existing comparison command now records the raw valid-mask SHA-256, scene ID, actual backend receipt, browser, environment, capture mode and water optical profile. Generate fresh reports for earlier and later original captures with the same exact reference, camera, lighting, landmarks, exclusions and independent holdouts. Legacy reports without this identity remain readable but cannot produce longitudinal numerical deltas.

Use `node photo-history-cli.mjs /project/history-spec.json` in runtime/ and redirect stdout to a **new** file in private project storage. The specification is an ordered list of report references and stable defect definitions; preserve it across revisions and append observations rather than rewriting the old evidence. Example (all hashes and paths are placeholders):

```json
{
  "schemaVersion": 1,
  "runs": [
    {"id":"before","path":"before/photo-report.json","sha256":"<actual report SHA-256>"},
    {"id":"after","path":"after/photo-report.json","sha256":"<actual report SHA-256>"}
  ],
  "defects": [{
    "id":"office-window-width","description":"Compare front window width",
    "cause":"geometry","featureId":"front-window-width",
    "observations":[{"run":"before","status":"open","reviewer":"AFR-04","note":"Inspect original front elevation."}]
  }]
}
```

Choose a named independent feature or exact existing 64px perceptual tile box (including partial border tiles), not both. Feature errors are nonnegative; segment/contour size errors are absolute percentage errors. Tile metrics are raw SSIM, Delta E and gradient vector difference. Report before, after, signed delta and count; do not conflate their units or direction. Missing targets, changed reference annotations, unequal sample counts and null measurements are not zero. Changes in camera, backend context, reference, alignment, mask, sampling method, or unverified holdouts suppress all deltas; strict equality deliberately favors false negatives over misleading comparisons. Older receipts missing water optical profile or other identity fields require recapture or remain incomparable. No approximation or auto-resampling is attempted.

Review statuses: open, improving, regressed, resolved, uncertain, not-inspected. Cause is a hypothesis: geometry, material, lighting, camera, season, occlusion, exposure or unknown. Each observation requires reviewer and note. A missing latest observation is not-inspected, not carried-forward resolution. A numeric delta never changes review status. Keep original screenshots and report hashes with the history; do not publish restricted reference derivatives. AFR-12 should independently inspect the current originals and record its actual findings. This tool neither authenticates reviewers nor proves chronological ancestry. It is not a second capture pipeline, defect authority or PR gate. Actual photographic benchmark remains outstanding.

## Matched LOD regression assessment (sixth increment)

The isolated local viewer and capture command accept `--review-lod INSTANCE=LEVEL` to override **one** scene instance's level, including fixed descriptor policies. This is DEV review only; the normal descriptor selection and game adapters are unchanged. The instance must exist exactly once and the requested level must exist. Actual selected level and override are recorded in the existing capture receipt. Use the same clean source commit and immutable package for both captures:

```sh
# from runtime/, use actual scene instance ID, camera/profile and package revision
xvfb-run -a node capture.mjs --package PACKAGE --out /tmp/lod0 --cases office-front:clear-daylight --review-lod INSTANCE=0
xvfb-run -a node capture.mjs --package PACKAGE --out /tmp/lod1 --cases office-front:clear-daylight --review-lod INSTANCE=1
node photo-lod-cli.mjs /tmp/lod0 /tmp/lod1 office-front--clear-daylight INSTANCE X,Y,W,H > /tmp/lod-review.json
```

The ROI is a manually chosen target bounding rectangle in the fixed camera (at least 16×16 pixels). The comparator calls the existing full capture checker, verifies original image and receipt hashes and requires exact matching camera, light, scene package, source, backend, sampling, reflection/shadows, time and every other instance's LOD. It requires explicitly verified adjacent levels, not different cameras or changed source revisions. It reports masked MAE, sampled SSIM, Delta E, gradient differences, highest-error tiles and full-resolution edge candidates (threshold 20, central differences). Edge loss can indicate missing window frames, cladding seams or silhouette detail, but is not a segmentation or proof of a geometry defect. Inspect originals; no automatic acceptance threshold. Reuse AFR-10 captures and AFR-12 review. Compare LOD1→2 separately. This does not measure continuous camera movement or transition timing, and no new REF operation is exposed. Actual office LOD rendering and benchmark remain unverified in this increment.

## Actual headquarters benchmark (seventh increment)

See the [first real-photo qualification trial](../evidence/afr24-office-benchmark.md) and its machine-readable result. Five automatic matching attempts failed the correspondence floor, and the actual gable landmark fit exceeded the alignment tolerance. Original photos and historic captures were recovered; no numerical similarity or photorealism verdict was forced. The next step is a reference-matched camera and private architectural ROI, not loosening the alignment threshold.
