# AFR-20 — Iteration 7: opt-in auroral curtains

DEV, 2 January 2027. Parent `650ede8d41f9d1c28a1231708b54b523786a059c`. [AFR-20 overview](afr20-atmosphere.md). [Shared aurora](../../arctic-engine/sky/aurora.ts). PR #1498 is merged.

The existing shared engine draws folded curtains with a precomputed line map and angular radiance map, including a green body, violet hem and coloured crown. Extract an independently owned creation function while retaining the existing cached game entry point. The Factory opt-in instance owns its targets and materials and disposes them with the runtime. No changes to game weather, authored lighting profiles or default rendering.

The new capture option selects frozen, north-facing curtains at time zero with a provisional strength of 0.1 in the Factory's pre-exposure radiance convention; this is not calibrated to a measured auroral event. The existing camera exposure is applied once to the aurora term. Both projected and volume clouds composite over the aurora, and the same radiance is supplied to the visible sky and PMREM. The existing planar mirror uses the scene sky; no separate mirror dome is added. Direct sun remains zero at night. CPU analytic sky illuminance and haze are unchanged. Only the polar-night recipe with a geometric solar elevation at most -12 degrees is accepted; no daytime curtain override. Actual WebGPU, including software adapters, is required.

## Matched review

From arctic-factory/runtime, using one verified scene package and identical checkout, camera, lighting and cloud model:

```sh
xvfb-run -a node capture.mjs --package "$PACKAGE" --out /tmp/afr20-aurora-off --aurora-model off --cases fjord-overview:polar-night --size 1920x1080
xvfb-run -a node capture.mjs --package "$PACKAGE" --out /tmp/afr20-aurora-curtain --aurora-model curtain --cases fjord-overview:polar-night --size 1920x1080
```

Receipts and manifests identify the selected aurora model; mismatches fail capture verification. Inspect originals for the fine lower edge, folds, crown colour, cloud occlusion, horizon fade, reflections, exposure and plausible lighting of the scene against credited real photographs. Record setup/frame timing and adapter; do not claim CPU software or physical GPU performance without measurements. Added CLI validation and a browser capture regression using a synthetic polar-night fixture. The browser test, build and actual renders were not run here. Existing REF admission limit prevented previous captures; no additional REF request was submitted. Direct capture CLI only; no new cache or REF contract option. No Cycles aurora parity, star field, animated advection, observed radiometric calibration or multi-scattered auroral illumination is delivered. No visual qualification or production promotion.
