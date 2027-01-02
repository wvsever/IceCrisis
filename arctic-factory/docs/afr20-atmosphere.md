# AFR-20 — Atmospheric photorealism

DEV iteration 1, 2 January 2027. Read [CPU-first production](cpu-cloud-improvement.md), [shared engine sky](../../arctic-engine/sky/README.md) and [AFR-03 lighting](afr03-photographic-lighting.md). The engine owns interactive weather and rendering; this change adjusts the existing Factory preview sky only. No gameplay, weather simulation, exposure, Cycles lighting or game renderer changes.

## Original baseline requested

Source checkout `a13c2ac21df96e1d50d2b3daa40b108bac4392d1`. [REF request commit](https://github.com/wvsever/IceCrisis/commit/c146ed5d81535d05a90ffbb80938ce5a4434f66c) pins AF-LANDSCAPE-001, fjord-overview and forced WebGPU for three existing lighting recipes.

| Recipe | Request |
| --- | --- |
| clear-daylight | rf-07d9017e-d53a-42cf-9fb0-8d35f4700021 |
| neutral-overcast | rf-07d9017e-d53a-42cf-9fb0-8d35f4700022 |
| golden-hour | rf-07d9017e-d53a-42cf-9fb0-8d35f4700023 |

These are submitted requests, not completed screenshots or evidence of photorealism. The originals have not been opened. No photo comparison has been completed. Do not invent findings. The current REF allowlist cannot request fog, snowstorm, polar night or aurora recipes. Main advanced before implementation; this candidate starts from 544ea441c76ec624a6b43eb6947a43a0f7e9be44. Check scene and dependency equality, or recapture its parent, before attributing image differences to this change.

## Candidate — cloud coverage

The existing projected cloud layer caps its blend at 0.8 even at full overcast. Its threshold also allows nonzero opacity in high-density texels at zero coverage. The candidate remaps the existing normalized noise field through a smoothstep interval of width 0.18, shifting it continuously from entirely above the noise range to entirely below it. Zero coverage is clear; full coverage is opaque above the existing intentional horizon blend; partial coverage preserves density-driven variation. The same skyRadiance path serves the visible sky and PMREM. This is a blend control, not a meteorologically measured cloud fraction or volumetric cloud implementation. Cloud luminance, exposure, sun and CPU/Cycles are unchanged. The horizon fade and the direct sun disc remain as before; evaluate those separately with AFR-03. Do not treat this as shared engine cloud qualification.

Three CPU-only numerical regression tests passed locally (`node --test tests/cloud-coverage.test.mjs`, isolated copy of helper and tests). They verify both endpoints at 101 densities, monotonicity over a 101 by 101 grid, partial coverage and invalid values. Full Vite build, TSL compilation, original renders, browser tests and photographic assessment were not run locally; this session cannot fetch repository dependencies or run Blender. Keep this candidate unmerged until applicable checks run.

## Matched review

Retrieve the three original baseline PNGs via the [REF evidence procedure](../../remote-factory/docs/agent-instructions.md). At the candidate revision, capture the same scene revision, camera, profile, backend and resolution using the existing CPU-first review loop:

```sh
"$AF_BLENDER_PYTHON" arctic-factory/scenes/review_landscape.py \
  --scene AF-LANDSCAPE-001 --out /tmp/afr20-before \
  --cases fjord-overview:clear-daylight,fjord-overview:neutral-overcast,fjord-overview:golden-hour \
  --size 1920x1080 --samples 48
```

Repeat at candidate checkout with a new output directory and `--before /tmp/afr20-before`. Record the original PNG hashes, actual adapter, camera and complete lighting inputs. Inspect each image at full resolution; compare against credited original photographs, matching solar elevation, weather and exposure as closely as possible. Specifically assess overcast holes, cloud-to-horizon transition, contrast of cloud formations and the colour of the distant mountains. Keep Cycles CPU reference renders and software WebGPU screenshots separately identified. No AI-generated or enhanced evidence. Store complete capture sets outside Git per root instructions.

## Remaining work

- Coordinate dedicated sunrise, sunset, polar twilight and polar-night recipes with AFR-03, retaining a single authored lighting contract.
- Reuse the engine atmospheric optics and world-space cloud candidate where integration permits; do not add a parallel renderer. Inspect near-horizontal and sea-level-crossing haze paths and ground/coastal fog against real fjord photography.
- Qualify mountain mist, blowing snow, snowstorms and aurora with fixed camera benchmarks, actual runtime screenshots and CPU reference images. Preserve authoritative weather/gameplay. Add profiles to the existing capture contract only when implemented, not as aliases for unrelated conditions.
- Compare real photographs and matched before/after originals before claiming visual improvement. Physical GPU performance remains unmeasured.

## Iteration 2 — shared height-dependent atmospheric perspective

PR #1337 was merged. All three original REF requests returned REJECTED with DAILY_REQUEST_LIMIT, no artifacts; do not retry until resource admission permits. The preceding cloud candidate has not been photographically qualified.

At parent `ef01bab768e6a75b3675944d8c77b4df9be9009f`, the Factory preview's fog formula took the absolute camera height and clamped the target independently. This incorrectly thinned air below the datum, made a segment depend on its direction, and could suffer cancellation near horizontal rays. Reuse the engine's existing `airBetween` in the viewer, extending its scale-height argument to accept a TSL float node (including the existing validated positive uniform). Existing numeric callers retain their semantics. The shared integral treats below-datum density as constant, integrates exponential density above it and uses a midpoint approximation for shallow segments. Guard the zero-length view direction divisor. Extinction, tint, sky radiance, direct lighting, exposure, scene geometry and gameplay weather remain unchanged. Vite resolves the shared engine's Three.js imports to the viewer's copy, following the existing game configuration.

Add varying-scale and uniform-scale fixtures to the existing dual-backend shader comparison harness. Compare against its independent numerical integration reference. These fixtures and the full Vite build/browser checks were not executed here; no local Three.js dependency installation or Blender is available. The next visual review should compare matched fjord-overview and fjord-waterline cases at parent and candidate, including low viewpoints, distant ridges and coastal transitions. Existing authored lighting profiles are unchanged. This corrects the density integral, not a new fog volume, and does not establish a visually improved result until original screenshots are examined.

## Iteration 3 — controlled fjord fog benchmarks

PR #1356 is merged. At parent `f423d202ef4f69c191635a3de126f12219506f98`, AFR-03 has supplied sunrise, sunset, blue-hour and polar-night profiles; retain those rather than duplicating their lighting work. The original REF captures remain rejected due to DAILY_REQUEST_LIMIT, so no additional requests were submitted in this iteration.

Add three named photographic DEV profiles to AF-LANDSCAPE-001 using its existing descriptor haze and engine airBetween integration. The overcast control's sun, sky, exposure and haze tint are identical in all cases; only density and scale height change. Values are authored experiments, not local meteorological observations.

| Profile | Sea-level extinction (m^-1) | Exponential scale height (m) | Intended effect |
| --- | ---: | ---: | --- |
| ground-fog | 0.006 | 15 | Shallow fog around low cameras and shoreline |
| coastal-fog | 0.003 | 85 | Deeper marine fog masking distant coast |
| mountain-mist | 0.0007 | 650 | Broad height-dependent mountain haze |

Mountain-mist is broad valley-to-mountain haze, not an elevated or terrain-following cloud bank. Ground fog is relative to sea-level datum, not arbitrary ground elevation. The existing Cycles surface-haze approximation uses half the hit height rather than the actual view segment, so these profiles are accepted as input by both render paths but their images are not equivalent, especially from elevated cameras. Future work should align the Cycles path and investigate localized fog banks using the engine's existing atmosphere architecture. No changes to renderer, simulation, sky energy or existing profiles.

Use the existing review command with `--scene AF-LANDSCAPE-001 --cases fjord-waterline:neutral-overcast,fjord-waterline:ground-fog,fjord-waterline:coastal-fog,fjord-ridge:neutral-overcast,fjord-ridge:mountain-mist --size 1920x1080 --samples 48`. These are deliberately changed-lighting-input comparisons against the control, not matched-input renderer comparisons; later renderer revisions must use the exact same profile and camera. Also compare overhead and shoreline views to original credited photographs. REF still needs the actual profile allowlist extended separately; do not mislabel unrelated captures. No generated image evidence.

Extend the existing Python/JavaScript lighting parity test to the fjord layout and assert extinction, scale height and isolation from the neutral-overcast control. The layout JSON was parsed and the new profile count verified during preparation. Full repository tests, Cycles rendering and WebGPU screenshots were not executed here; no visual qualification claimed.
