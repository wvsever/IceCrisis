# AFR-08 — Water and coastal photographic baseline (DEV)

Scope: Factory environmental content and existing isolated preview, not a second game ocean renderer. Follow [CPU-first production](cpu-cloud-improvement.md), [fjord reference scene](greenland-fjord.md), [runtime capture](../runtime/README.md) and [shared water](../../arctic-engine/water/README.md). AFR-03 owns lighting, AFR-05 ice, AFR-07 terrain. Preserve game-owned water heights and collisions.

## Original baseline requests

Pinned main: `01e98b0d3157df5b2ad52fc6856b3cc368484f9c`. Both requests use AF-LANDSCAPE-001, DEV, clear-daylight, WebGPU.

| Camera | REF request | State at submission |
| --- | --- | --- |
| fjord-waterline | [rf-983c6a5e-bd32-4e16-a4cf-270b8e4a9d11](https://github.com/wvsever/IceCrisis/blob/9329cf62db4caf35c7f326c3dadbb8c7f8efefe2/factory-requests/rf-983c6a5e-bd32-4e16-a4cf-270b8e4a9d11.json) | Submitted; original not retrieved |
| fjord-coast | [rf-f31b7b63-ccdb-46aa-8d75-f5e30ac076d2](https://github.com/wvsever/IceCrisis/blob/d640b18f1da7233d676c6ebaf168cf5844de851f/factory-requests/rf-f31b7b63-ccdb-46aa-8d75-f5e30ac076d2.json) | Submitted; original not retrieved |

Retrieve terminal receipts and verify original PNG hashes before inspecting. Do not equate submission with a successful render. Repeat identical scene, camera, light, dimensions, phase/time and actual backend on a candidate revision; preserve both originals. For additional local views use the existing capture CLI, not a new renderer. Select neutral-overcast and golden-hour cases after inspecting daylight. Harbour, storm and underwater viewpoints are separate coverage gaps: the current REF landscape allowlist does not expose them as distinct cases. The existing preview is above-water and requires a camera above sea level.

## Real-photo comparison sources

Links only; no external photographs are embedded in assets. Verify licence and attribution before any reuse beyond viewing.

- [Ilulissat Icefjord, photographed from water level](https://commons.wikimedia.org/wiki/File:Iceberg_in_the_Ilulissat_Icefjord,_Greenland_(54066381102).jpg): waterline, ice contact and reflection breakup.
- [Ilulissat Icefjord, cloudy conditions](https://commons.wikimedia.org/wiki/File:Ilulissat_Icefjord.jpg): overcast water/ice relationship and tonal range.
- [Nuuk fjord, European Commission photograph](https://commons.wikimedia.org/wiki/File:Nuuk,_Greenland_(P-070650-00-31).jpg): mixed floating ice and open water.
- [Longyearbyen harbour](https://commons.wikimedia.org/wiki/File:Harbour_of_Longyearbyen.jpg): harbour water context.

These are qualitative references, not calibrated radiometric measurements or exact scene matches. No image-to-image findings yet.

## Source audit and candidate sequence

The existing Factory preview `runtime/src/water.js` already contains a planar mirror, Fresnel weighting, multiscale slope textures, height-map-derived depth and contact, and a sampled submerged-ice approximation. The engine provides shared surface, reflection and ice-water contracts. The following are hypotheses to test, not observed visual defects:

1. Check reflection sampling at capture boundaries: clamped mirror coordinates may repeat edge radiance. Compare with the engine's existing confidence and sky fallback contract before proposing reuse.
2. Check water body colour: fixed deep/shallow colours and scalar depth attenuation may not describe different optical water types or viewing-angle-dependent path lengths. Prefer shared or reusable optical parameters; no gameplay height change.
3. Check contact foam and submerged ice: verify shoreline masks, distance fade, and localized ice contact at waterline and coast. Do not treat all solid geometry as a breaking shoreline.
4. Check calm/storm differentiation: the existing Factory preview uses spatial wind variation but no separately selected sea state in its createWater options. Use existing engine wave contracts where compatible; keep generated content independent of the interactive renderer.
5. Establish regression coverage for any changed math (finite values, bounded reflectance, monotonic transmittance with path length, zero foam outside contact where applicable), plus the existing browser capture and package checks. Add only tests relevant to the chosen change.

After each meaningful code change, build and test in CPU-only Linux, capture the same views, open originals and record concrete defects improved or regressed. Actual software WebGPU is valid for functional and visual evidence, not physical-GPU performance. CPU Cycles may provide an additional reference but is not a substitute for an actual runtime frame. Keep images original and no AI enhancement. No TST/PRD or release claim.

Status at first submission: baseline requested; source audit only.

## Original baseline inspection — 2 January 2027

Both terminal REF receipts succeeded. Both original archive SHA-256 values and original PNG SHA-256 values were independently checked; PNGs were opened and inspected at 1920 × 1080. Scene revision `r-3970916adce99a79c1fa2667420bef66`; software WebGPU; pinned checkout above. No physical GPU claim.

| View | Original run | Original PNG SHA-256 |
| --- | --- | --- |
| Waterline | [53220483703](https://github.com/wvsever/IceCrisis/actions/runs/53220483703) | `9173d1d1ba6fbc88ed3ebb4c899590fd7b5d2726d1e217b5e0d65dd6285bcf6a` |
| Coast | [53220699369](https://github.com/wvsever/IceCrisis/actions/runs/53220699369) | `3117588ab89ece1184e9a87730ba9abac236c3d4b0327deaac85b65ab839e9bd` |

Observed: clear mountain reflections are coherent over much of both views; foreground water is low-contrast with relatively uniform fine detail. The coastline has a sharp dry-looking rock/water boundary with little visible localized foam. The waterline has limited near-field optical variation. Real photographic comparisons include [Scoresby Sound calm reflections](https://en.ponant.com/cruises/going-through/scoresby-sound-glssg) and [Northwest Fjord coastal water](https://www.chimuadventures.com/en-us/arctic/northern-lights-explorer-2026-sylvia-earle): mirror-like water can be natural; preserve calm patches and test locally variable short chop rather than indiscriminate blur. These are qualitative references, not matched sea states.

### Candidate 03 — spatial wind and short waves

The existing preview TSL material samples a second, smaller wind field, retains low-wind patches, and increases the finest normal and reflection slopes. Local wind also affects highlight roughness, following the shared engine's principle of representing unresolved slopes through roughness. Uses existing deterministic CPU textures and mirror pass, without another renderer or additional render target. No change to gameplay water heights, scene geometry or simulation. Existing two-view WebGPU regression covers both cameras and provenance; no new tests were executed in this session. Matched candidate renders and inspection are required before claiming improvement. Remaining coastline foam, absorption, submerged optics and storm coverage are separate changes.

### Increment 04 — controlled comparison blocked

PR #1316 merged as `544ea441c76ec624a6b43eb6947a43a0f7e9be44`, with first parent `4b33f49eb8d034ecece5ce44130da1d283cc09ab`. The latter pair isolates the water change; comparison against the older initial scene is confounded by other agents' changes. All four requests (current waterline/coast and isolated before/after waterline) were rejected with DAILY_REQUEST_LIMIT. No automatic retries or quota bypass; capture the isolated pair once capacity returns. Original baseline PNG and archive hashes were checked again locally on 2 January.

### Increment 05 — CPU optical recipe reference

`runtime/src/water-optics.js` defines illustrative clear, fjord and harbour RGB effective extinction coefficients in inverse metres. The fjord starting coefficients are consistent with Arctic Leap's existing water-extinction values, not a measured site. The other recipes are provisional artistic parameters, not measured water types. With air-side viewing cosine c and IOR n = 1.333, the flat-interface two-leg approximation uses path = depth + depth / sqrt(1 - (1 - c*c)/(n*n)), then exp(-extinction * path) per channel. This estimates submerged surface transmission, not in-scattering, surface Fresnel or sunlight geometry. Runtime integration should reuse Arctic Engine's existing absorptionTransmission node function rather than create a separate ocean renderer. The reference intentionally does not affect visible output yet: compare the previous wind candidate first.

Local Node 22.16.0 CPU execution of the standalone source and test files passed all four tests (normal/grazing path, bounds and monotonic extinction, profile ordering, invalid inputs). Full repository tests and browser captures not executed; no new photographic claim. Future runtime wiring needs matched capture evidence.

### Increment 06 — opt-in spectral DEV capture

The existing Factory water material now supports an explicit optical profile: `legacy` (default), `clear`, `fjord` or `harbour`. Only the water body depth tint changes in the experimental profiles. The shallow contribution is attenuated channel by channel using the two-leg optical path, with the original deep colour as an approximate in-scattering floor. This is not a measured seabed or volume renderer. The original submerged-ice approximation, wind, foam, reflection and gameplay remain unchanged.

The shared Arctic Engine absorption expression is extracted without altering its arithmetic; both the engine's existing typed TSL wrapper and the Factory use it. No additional pass or texture is needed. The Factory capture CLI accepts `--water-optical-profile fjord`; the selected profile is reported by the runtime and checked against the requested profile before a capture counts as evidence. The default remains legacy until the candidate is photographed and evaluated.

For an isolated A/B comparison, use the same verified package, exact runtime commit, dimensions, time, backend, camera and lighting, but separate empty output directories, with `--water-optical-profile legacy` and `--water-optical-profile fjord`. Prioritize the coast and waterline. Do not mix the profiles in the same comparison or infer a photo-quality improvement from arithmetic tests.

Added CPU scalar-interpreter parity and selection tests plus a WebGPU browser capture test for the opt-in profile. Full repository tests, shader compilation and new matched photographs remain unverified in this session. Earlier wind comparison still requires its isolated REF captures; do not retry quota-rejected requests until capacity is available.

### Increment 07 — spectral submerged ice candidate

PR #1425 merged at `fff16cda094f094c645bd26d491b007418dcf2dd`; all 21 final check runs on PR head `fabefac64248bf503e8f05c6d0a0328941893470` succeeded, including Factory software WebGPU and Engine shader tests. These are technical results, not photographic acceptance.

The experimental clear/fjord/harbour profiles now use their extinction coefficients for the existing six sampled submerged-ice sections. Flat-interface refraction and two-leg path length use the same IOR as the seabed optics. Each hit blends a provisional diffuse ice colour toward the local water body using the shared absorption expression, then composites it over the body. Mask strength is separate from optical transmission; displaced samples fade at the baked map boundary. This avoids applying transmission twice or fading premultiplied colour toward black at the outer boundary. No new texture, render pass, underwater camera, geometry or gameplay change. Legacy profile retains its original algorithm.

Added a scalar regression for radiance endpoints, convex blending and depth convergence; extended software WebGPU coverage to coast and waterline using one shared scene. The new tests and original candidate screenshots have not been executed in this session. Keep foam as a separate subsequent candidate to isolate the visual effect. Prioritize a matched comparison with the same profile at the before/after revision as well as a same-revision legacy comparison when capture capacity permits.

### Increment 08 — independent coastal foam candidate

PR #1444 merged at `a6151b9a7736bb377ffe62562ff1801709b3f8ce`. All four reported check runs on final head `9e0353bdc4d6ddf818e74fdd5c63404f9ab0d4e8` succeeded (Factory software WebGPU, canonical Blender producer, contracts and large-file guard). This is technical validation only.

The existing water material now has an independent DEV foam selector, `--shore-foam-profile coastal`, defaulting to `legacy`. The candidate combines two cross-oriented drifting fields sampled from the existing deterministic noise texture. The rock wash is limited by the existing blurred contact mask, shallow depth (fading to zero at 2.4 m), map coverage and a non-ice mask. Wind controls patch probability and coverage, capped at 0.48. Existing localized ice rime is retained separately. The envelope is an artistic approximation, not a breaking-wave or fluid simulation; the contact mask is not metric distance and the baked depth can miss fine geometry. No new render target, texture, gameplay change or terrain wetness implementation.

Compare `--shore-foam-profile legacy` and `--shore-foam-profile coastal` at the same revision, package, optics profile, time, camera, light and backend, in separate output directories. Both the capture manifest and runtime receipt identify the foam profile. Review fjord-coast first, followed by waterline and available harbour cameras; no full-resolution candidate evidence was generated this session. Added bounded-mask, monotonic-response, profile-validation and actual WebGPU capture regression tests, not yet executed here. Earlier REF quota rejection remains unresolved.

### Increment 09 — reflection coverage and directional sky fallback

PR #1488 merged as `2fd89ca0b9e107e8378188e284a5fbf2cecf6421`; all four reported checks on final head `b9fe563c6cff9f39ad5aa5b5c3e24cbac903669a` succeeded. These include software WebGPU, not photographic acceptance.

The new independent DEV selector `--reflection-profile confidence` retains the eight existing mirror taps. Each tap's confidence is evaluated before coordinate clamping and fades across its mip-dependent filter footprint. Reuse the same scalar confidence expression as the Engine's reflectionProjection; its cubic smoothstep formula is unchanged mathematically. Sum the confidence-weighted mirror radiance and fill missing weighted coverage with one directional atmosphere.skyRadiance evaluation. This projected-sky approximation intentionally does not ray-march the volume cloud model, recover off-screen terrain, or introduce a sun-disc lobe. It adds no render target or pass but adds confidence arithmetic and one analytic sky evaluation to the candidate shader. Actual CPU rendering overhead is unmeasured.

The default `legacy` reflection remains unchanged. Compare `legacy` against `confidence` with identical package, revision, camera, time, backend, optical and foam profile, cloud model, lighting and dimensions. Review the waterline and coastline at the original 1920 × 1080 resolution, including image-edge reflections. The runtime and capture receipt record the independent reflection selector. Added scalar tests for the shared confidence expression and a software WebGPU capture regression; new tests and original candidate screenshots are not executed in this session. Previous REF quota rejection remains unresolved.

### Increment 10 — independently selectable sea states

PR #1525 merged at `16e24e1290e7020019d24b59f5ec10da52c1dbd5`. On final head `f775a651cd222b0f153c240b87655a32f764dd92`, 14 reported checks succeeded and six were skipped; no failures. Factory software WebGPU and Engine shader checks succeeded. This is technical validation only.

The existing preview water material now accepts `--sea-state legacy|calm|moderate|storm` independently of optical, shoreline foam and reflection selections. Recipes adjust the existing local wind amplitude interval and wave texture drift rate; moderate and storm introduce bounded offshore whitecap coverage using the existing froth signal, local depth and contact masks. Legacy retains its original wind interval, speed and no offshore whitecaps. All coefficients are artistic starting values, not measured sea states or Beaufort calibrations. This is a surface shading approximation; there is no displaced storm geometry, wave-height simulation, breaking-wave hydrodynamics or gameplay change. No extra texture, pass or render target is introduced; performance has not been measured.

The selected state is reported and validated in original capture receipts. Compare calm, moderate and storm with identical runtime revision, package, camera, lighting, time, backend, optical/foam/reflection settings and resolution. A clear-daylight capture isolates the sea state from atmospheric changes before comparing overcast or storm-weather scenes. Added CPU scalar tests for state bounds and whitecap response, plus an integrated software WebGPU fixture case with all experimental water profiles enabled. New tests and full-resolution photographic evidence have not been executed in this session. Earlier REF quota rejection remains unresolved.
