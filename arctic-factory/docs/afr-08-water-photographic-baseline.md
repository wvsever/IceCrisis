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

Status: baseline requested; source audit only. No rendering code changed, no test execution or visual improvement claimed.
