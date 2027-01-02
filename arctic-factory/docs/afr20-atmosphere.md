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
