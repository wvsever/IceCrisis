# AR-06 — dry powder diffusion approximation (increment 3)

Pinned main: `048a92ec59b1f801585a3364fb02a6eb79e93556`. #827 merged as `8761de539ec0c0bbe157b8b5f323f6088056906a`. All eight workflows succeeded on its exact final PR head `34544aa8155bbbd180cfce03e32d8f24c7d3eb00`, including [software graphics qualification](https://github.com/wvsever/IceCrisis/actions/runs/52906552472). No overlapping material PR was open at inspection (only #849, repository execution tooling).

## Baseline visual review

Downloaded and visually inspected original 480 x 320 PNGs from software WebGPU artifact 18305839643. Receipt confirms actual WebGPU, exact head, zero errors and approved floe SHA-256 `6e73074c028490c200841179f54dfd64c49f31850cbf52c806691febb9e78c88`. Washed snow has a subtly less blue/more neutral dark surface than its previous comparison; neither coupon proves realism. Dry powder shows angular, locally high-contrast normal shading; the authored floe still has strongly saturated blue sides and fracture contrast. These observations refer to the isolated fixture, not a playable scene or physical GPU.

| Original PNG | SHA-256 |
| --- | --- |
| history-low-7-washed.png | b9b533fbe9dd5661e9d3701f018f08fce8d08a3947c5796b5c074d46cbbf98ec |
| history-low-7-legacy-wet-snow.png | 46067e78c945d3064ea31b1dd41f0f743f573be2eced5d13c46f40d4c0337cf9 |
| pressure-high-4.png | a080ce655be73df29f22019f8dae06a701443744d15a9337aee710a782f430e4 |
| model-high-6.png | 0ed3cf99099cd02a53dc394157c48eeb414b891cd63a487e89b874356a53a41c |

## Implementation

Use the existing snow coverage, hard-snow, glaze, wash, dirt and contact-compression masks to form a bounded dry powder weight. Reduce mesoscopic slope contrast by up to 30%, fine slope contrast by up to 60% and layer-cut slope contrast by up to 35% at maximum weight; retain broad drift relief, bare-ice edges and paw rim. Interpolate the base roughness toward at least 0.92 with at most 35% weight, before existing crystal and compression responses. This approximates spatial averaging associated with multiple scattering in powder, but is a normal/roughness proxy affecting both diffuse and specular shading, **not** a subsurface transport solver or a calibrated snow BRDF. Coefficients are conservative artistic choices to be reviewed, not measured optical constants. No emissive contribution or view-dependent albedo; no additional texture sample, allocation, geometry, draw pass, time input or random stream. No change to albedo, collision, gameplay or asset bytes. Native WebGPU and WebGL 2 share the TSL material; no new legacy shader.

## Verification

Add bounded comparisons to the existing strict actual-backend GPU-05 fixture: identical dry snow coupon with feature on/off under standard and low-angle directional light, plus a camera at wall height viewing only vertical box faces as a bare-ice negative control. Lighting resets for each case and is recorded in the receipt. Each positive comparison requires a changed raw pixel hash with unchanged draw and triangle counts; the wall pair requires exact invariance. All existing controls remain. These assertions establish visible influence and isolation, not artistic acceptance. Candidate typecheck/CI and PNG inspection not yet performed; verify both backends and inspect actual original captures, then request exact-revision matched playable VPT lighting and motion captures. No claim of stable temporal appearance, physical GPU timings, resident memory or independent acceptance. Additional arithmetic must be measured, even with no new texture allocation.

Remaining: true snow subsurface light transport or qualified diffuse lighting model (requires shared renderer coordination), thickness-dependent ice transmission, crystal stability, accumulation and independent integrated acceptance. Do not equate fixture success with release qualification.
