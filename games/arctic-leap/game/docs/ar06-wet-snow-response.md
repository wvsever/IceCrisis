# AR-06 — wet granular snow response (increment 2)

Pinned main `70ba77696fcb2d68d2ad3308a19d1d3544cf99a6`. PR #800 merged as `d5139869f0dad00e111e315b98aab73f0b25c10c`; its final PR head `e420bcf1067be6b1e05e1f8a995adbf81d224461` passed eight workflows, including [software graphics qualification](https://github.com/wvsever/IceCrisis/actions/runs/52853599662). This is historical exact-head evidence, not current main or physical-device qualification. Open #777 owns shared VPT lighting capture profiles; no overlap with this material change.

## Original baseline inspection

Downloaded native software WebGPU artifact 18285398863 from that run and inspected original PNGs at 480 x 320, including the authored floe, washed/neutral snow coupons and filtered/original strata. Receipt reported requested and actual WebGPU, zero errors, and owner-approved floe SHA-256 `6e73074c028490c200841179f54dfd64c49f31850cbf52c806691febb9e78c88`. Washed coupon has a conspicuously cool gray-blue tint, while the strata difference is subtle under the fixture lighting. Neither coupon establishes photorealism; the model has bright blue sides and strong fracture contrast that require separate matched in-game assessment. Original PNG SHA-256:

| File | SHA-256 |
| --- | --- |
| history-low-7-washed.png | 46067e78c945d3064ea31b1dd41f0f743f573be2eced5d13c46f40d4c0337cf9 |
| history-low-7-washed-neutral.png | 8a8c6150ac834286513d8274b406a1fc22683cd4d798c6ac5d878142504fad58 |
| waterline-low-4-dry-start.png | 85206dfa66d78b1c52874234d298da16ef7428ef285cd25ac9d2129f92378791 |
| waterline-low-4-legacy-strata.png | 075177774f4ad673bc9fbbbf5b4b827383f27788d23b80785593c93aea6fde5b |
| model-high-6.png | b4f49a7212bee1036831aa573986c483bd0581911cb711cdefc722e3ad4d1038 |

## Scoped change

Previously the washed history mixed every affected surface toward a fixed blue-gray color and near-liquid roughness. Reuse the existing snow coverage and wash-history masks to reduce diffuse reflectance relative to the underlying albedo, retain a moderately rough granular wet-snow response, and attenuate dry crystal highlights. Bare ice retains the previous wash response and the wave-driven wall wetness is unchanged. The fixed multipliers and roughness target are bounded artistic proxies for reduced snow-air interfaces, not measured spectral data or a subsurface transport solver. No new texture, draw pass, time input, geometry, random stream, assets or gameplay state. Shared TSL graph for native WebGPU and WebGL 2; no legacy renderer extension.

## Qualification

The existing strict software backend fixture adds a washed-history pair with the wet-snow response disabled and a dry high-quality coupon negative control. Assert actual rendered pixel changes for washed snow, identical draw and triangle counts and exact dry invariance. Existing pressure, waterline, crystal, history and optics assertions remain. Capture and inspect original candidate PNGs, compare matched authored-model and playable captures across daylight, overcast, twilight and polar night, and check landing visibility and motion stability. Do not equate ablation pixel differences with improvement. Collect physical-device timings and resource measurements; extra shader arithmetic is not free, and residency is unmeasured.

True translucency, subsurface transport, persistent accumulation, and independent acceptance remain open. No local typecheck or candidate screenshot/CI verification at submission. No production authorization.
