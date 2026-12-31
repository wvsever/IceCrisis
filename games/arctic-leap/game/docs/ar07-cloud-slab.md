# AR-07.3 — bounded overcast volumetric cloud approximation

Baseline: 048a92ec59b1f801585a3364fb02a6eb79e93556. #832 merged; all eight exact-head workflows reported success. Original matched screenshots and physical GPU timings are not yet independently reviewed.

## Runtime scope
The overcast middle cloud layer on medium/high shared node rendering samples a finite sheared density slab along the view direction instead of one projected plane. Three or four fixed midpoint samples with a normalized vertical envelope integrate optical coverage. The two broad octaves of the projected layer are integrated through the slab; its finer octaves are read once at mid-height, and the cloud edge is applied to the integrated density, so the overcast sky keeps its cloud structure; this is a bounded volumetric approximation, not a meteorologically calibrated 3D fluid field. A capped slant-path multiplier feeds Beer–Lambert-inspired extinction. Existing cloud radiance, cloud transmission and sky composition remain in place. The same graph is used by the visible dome and indirect environment bake, with static world-direction sampling and no temporal jitter. Water's cheaper analytic reflection retains its existing low-detail sky path; compare horizon and reflected scenery before broader integration.

Medium uses seven noise evaluations per eligible ray and high ten, replacing the previous three/four middle-layer evaluations. Outside the existing elevation band the new density work is skipped. These are source-level counts, not measured GPU timings. Low, daylight, golden hour, polar night, neutral inspection and legacy WebGLRenderer retain their existing paths. No new texture, buffer, pass, history, authoritative state or asset. No volumetric light-ray shadowing or weather simulation claimed.

## Qualification
- Unit tests cover bounded selection, interior quadrature, optical monotonicity and strength/coverage gates.
- Existing shader foundation checks both actual backends: density/opacity witness with two sample counts, horizon gate and zero strength, plus integrated overcast sky strength toggle; collect generated shader and steady pipeline evidence.
- VPT-01E matched baseline/candidate: landscape-overcast-medium/high/low, seed 20261227, exact bear selection and camera, ticks 0/2. Compare cloud shapes, horizon, snow and water readability, indirect light and glare. Daylight, golden hour, aurora and neutral controls should retain their previous appearance. Capture original PNGs with actual backend and provenance; compare moving frames for flicker.
- AR-12/14: compare exact-build CPU/GPU timings, shader cost and frame distributions on representative physical hardware. Static source counts do not establish frame or GPU memory performance.
- AR-05/06/08: compare water and ice response; AR-09: motion stability; AR-10: weather coordination; FR2-10: neutral inspection preserved. AR-13 #802 remains independent.

CI, original visual review and physical performance qualification are pending. Next: bounded light-shaft approximation only after checking existing lighting integration and overlapping work.
