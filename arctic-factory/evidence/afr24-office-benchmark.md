# AFR-24 — first actual headquarters photographic benchmark (DEV)

## Scope and evidence

Recovered the private owner-supplied reference ZIP from the project file library and downloaded [historical run 53302832375, artifact 18468653487](https://github.com/wvsever/IceCrisis/actions/runs/53302832375/artifacts/18468653487). Both archives passed ZIP CRC; all 12 reference JPEG sizes and SHA-256 values matched the reference pack manifest. All 11 original capture PNG and case receipt SHA-256 digests matched captures.json; decoded PNG dimensions were 1920×1080. The archive digest matches the GitHub artifact metadata. The manifest reports a clean source/package, actual WebGPU, exact checkout 05b966f85e26bde12d132c81dc488b3467c94349, scene r-18d1e51d1cf125ead0343e19863949db; gable receipt reports Google SwiftShader. These are historical original outputs, not captures of latest main. No new render or REF request.

See [machine-readable evidence](afr24-office-benchmark.json) for exact identities and measured results. Original third-party photographs and derived previews are intentionally excluded from Git. The reference files are 710×1536 phone screenshots with Street View UI, mixed July 2024/April 2026 weather and foliage. They are not calibrated photography or survey drawings. The Arctic adaptation is intentionally different.

## Actual correspondence trial

Inspected contact sheets of both sets and the gable reference and render at larger display sizes. Selected plausible elevation/feature pairs, not calibrated camera matches. Independently reproduced the optional helper's ORB detection and mutual Hamming ratio filter (2400 features, 1600px longest side, ratio .75, no exclusions; OpenCV 4.13.0, NumPy 2.3.5) locally against the original bytes. All five pairs failed the minimum eight matches before RANSAC; no transform was proposed. This executed the matching method, not the repository helper's complete command or provenance validation.

| Photo | Historical capture | Mutual matches | Result |
| --- | --- | ---: | --- |
| IMG_1114 | office-gable | 3 | Insufficient |
| IMG_1115 | office-west | 2 | Insufficient |
| IMG_1111 | office-street | 2 | Insufficient |
| IMG_1116 | office-west | 2 | Insufficient |
| IMG_1120 | office-front | 1 | Insufficient |

Manually selected four approximate gable panel outline landmarks, then ran the exact repository `fitSimilarity` implementation from main. The reference is nearly frontal; the rendered eaves slope down towards the right in image space and the gable outline has different apparent proportions. Fit: scale 2.5106, rotation 1.3813°, RMS residual 39.69px, maximum residual 49.03px, withheld roof apex error 10.78px. The existing default maximum is 8px; even the allowed 32px ceiling would reject this fit. Coordinates are approximate, derived from display previews scaled to original pixels. This indicates unsuitable correspondence/alignment, **not** a measured geometry error. No pixelwise comparison was forced and no SSIM, Delta E or material scores were reported.

## Visual findings and next capture requirements

The larger gable views show the recognizable staggered white rectangular cladding, slit window, pipe cluster, flat lower extension and terrace rails. The reference has much brighter diffuse cladding and foliage; the original render has dark flashing and hard directional shadows with different apparent projection, and a snow-covered foreground. These are review hypotheses and contextual differences; do not infer real dimensions or change a shared material from them. Other views are only inspected as contact sheets and trial inputs, not independently accepted.

- AFR-10: create a **new** near-frontal reference-matched gable camera, approximately level with the target panel and farther away, with framing tuned to the reference's apparent outline. Preserve existing inspection camera IDs/transforms for historical regression. Reference phone focal length and camera pose are unknown; calibrate by iterative original captures, not asserted physical coordinates.
- AFR-03/04: use comparable diffuse light for material review; check gable corners and panel joint topology separately from projection. Avoid correcting geometry to compensate for an incorrect camera.
- AFR-24: record a private reference-side architectural ROI, excluding phone UI/vegetation, then rerun the match and independent landmarks. A cropped reference must retain its original hash and coordinate mapping; no flexible warp to hide defects. Rejection remains acceptable. Prefer original side-by-side assessment when perspective cannot be matched.
- AFR-12: independently inspect matched originals and retain any unresolved findings. No defect is closed by this trial.

This is the first actual negative benchmark: original photographs and screenshots were recovered and checked, matching was attempted and correctly remained unqualified. Full end-to-end CLI, exact-main capture, LOD pairs, and quantitative photographic qualification remain pending. No new dependency, asset, stage, GPU requirement or acceptance gate.
