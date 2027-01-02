# AFR-02 — Architectural material review

DEV only; extends [AF-MAT](../workstreams/af-mat.md) and the [CPU-first programme](cpu-cloud-improvement.md). This is an initial source audit and review plan, not an implemented material revision or a photographic assessment.

## Baseline

- Source checkout: `01e98b0d3157df5b2ad52fc6856b3cc368484f9c`.
- Existing assets: AF-MATERIAL-002, AF-LANDMARK-001 and AF-LANDSCAPE-006.
- Original software WebGPU front-view capture: [request](https://github.com/wvsever/IceCrisis/blob/remote-factory/requests/afr02-material-baseline-0102/factory-requests/rf-8b519762-4bdb-4af7-839a-4f90ad5d4c61.json), [receipt](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-8b519762-4bdb-4af7-839a-4f90ad5d4c61.json), [run](https://github.com/wvsever/IceCrisis/actions/runs/53214776388).
- Last observed: capture admitted, build in progress; original PNG and its digest not yet inspected. The connector session cannot clone the repository or invoke Blender locally. No reference photograph bytes were inspected in this session. Do not infer a visual defect, improvement or measured material property from source inspection alone.

## Source findings and candidate corrections

| Surface | Existing route | Candidate direction |
| --- | --- | --- |
| Anthracite brick and mortar | `brick` uses a light neutral texture multiplied by a common dark tint; joints are darkened and relief is baked | Calibrate separate face and mortar reflectance, shallow recessed mortar, bounded per-brick variation and fine pores; preserve bond and geometry |
| White cladding | `moulded` with light tint; panel seams already modeled | Clean satin coated facade recipe with restrained microtexture; no second baked panel grid |
| Black entrance | `moulded` with dark tint | Neutral low-reflectance coating, not a rubber classification; avoid bright stains |
| Window frames | `moulded` | Identify coating/anodization from original photographs; distinguish dielectric coating from exposed conductor |
| Concrete paving | `concrete` contains vertical board marks, tie holes and runoff | Paving-specific aggregate and pores; keep modeled slab joints and elevations |
| PV modules | `solar` has cell and conductor pattern, low roughness | Review cell spacing against roof module geometry; avoid double pattern, blue saturation and excessive film; coordinate glazing |
| Painted and stainless steel | `painted-steel` and generic galvanized `metal` | Keep paint dielectric; use directional fine roughness for exposed brushed steel, without zinc spangle or invented corrosion |

The candidates are artistic hypotheses until comparison with authorized photographs. Do not embed proprietary photos as textures or publish them without permission. Keep the existing generic surfaces for their other consumers.

## Matched review

On the exact baseline checkout, use the existing CPU setup and review tool, from `arctic-factory/scenes`:

```sh
source ~/.local/share/arctic-factory/env.sh
CASES=office-front:neutral-overcast,office-gable:clear-daylight,office-yard:clear-daylight,office-terrace:golden-hour
"$AF_BLENDER_PYTHON" review_landscape.py --scene AF-LANDSCAPE-006 --out /tmp/afr02-before --cases "$CASES" --size 1280x720 --samples 64 --renderers cycles,webgpu
# On the candidate checkout, using the same interpreter, renderer settings and cases:
"$AF_BLENDER_PYTHON" review_landscape.py --scene AF-LANDSCAPE-006 --out /tmp/afr02-after --before /tmp/afr02-before --cases "$CASES" --size 1280x720 --samples 64 --renderers cycles,webgpu
```

These commands are proposed, not executed here. Use full producer quality for close-up judgments. Inspect original images at native resolution, not just the comparison sheet. If these fixed cameras cannot resolve a material, coordinate additional fixed close-up cameras with AFR-04 before recording the matched baseline. Keep camera, geometry, seed, lighting and renderer settings unchanged between a pair. Review each renderer separately; never compare a Cycles baseline to a WebGPU candidate. Record source and dependency revisions, camera/light, actual backend, original image hashes and reference provenance. Keep large image sets outside Git per root instructions.

## Implementation and regression scope

Use the existing structure surface order, PBR map producer, runtime structure material and Cycles importer. Append new surface IDs rather than renumbering existing IDs; coordinate the producer, manifest, renderer and material selector together. Check the encoding limit and all fixed texture arrays before adding IDs. Prefer a scoped recipe revision over changing generic materials used by unrelated ships and settlements. Keep glazing with AFR-01, lighting with AFR-03 and geometric seams and UV layout with AFR-04.

For each material change, add tests for deterministic output, finite normals and physically bounded linear albedo/roughness/metalness, metre-scale tiling and correct color-space tagging. Check surface-index compatibility across producer and both renderers, unchanged structure positions/indices, and the existing OfficeTest geometry regressions. Use matched original renders to assess relief, colour, repetition, weathering and transitions; do not make automated brightness metrics a substitute for inspection. Run the affected producer, scene and runtime tests and verify actual software WebGPU initialization without fallback. No physical GPU or external paid service is required.

No recipe or geometry changes are included in this preparation. Resume material correction after the original baseline and real reference photographs have been inspected.

## Iteration 1 — brick and mortar

The original software WebGPU front-view capture completed. Archive SHA-256 `f232eb795685563fcb402042a1c243a7148fc5c4ece2a012db46dd4a66f96aec`; original PNG (1920 × 1080) SHA-256 `f6f08a70961e4ae9efec9d3667c72dbf47aaed484122e19c273696041d8ec5b2`. Both digests were independently verified and the PNG inspected. The facade shows conspicuously regular dark joints and uniform-looking relief. This is a visual observation of the baseline, not a measured photographic match. Authorized reference photograph bytes were unavailable in this session.

Candidate: preserve the 18 × 60 staggered brick lattice, tile size, material IDs, vertex tint, geometry and renderer contracts. Reduce nominal brick relief from 8.5 mm to 4.2 mm, replace darkened joints with separate neutral mineral mortar colour and roughness, reduce broad mottling and salt runs, and add sampling-bounded microtexture. These are artistic estimates. All consumers of the existing brick recipe will receive the refinement when regenerated; unrelated surfaces are unchanged. Add regression coverage to SurfaceTest. The full local repository suite and candidate matched capture have not been run in the connector session. Compare original matched images before declaring photographic improvement.

## Iteration 2 — clean architectural coating

A matched post-brick front-view capture was requested at `14873f64ea1810ad08be3d98987e105b80849966`: [receipt](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-d5a7f543-b31c-46c0-a15d-2108a4904d93.json), [run](https://github.com/wvsever/IceCrisis/actions/runs/53262520588). Last observed running; no candidate PNG inspected yet. Intervening geometry/layout revisions mean the historical image pair is not an isolated material experiment.

Append `facade-coating` at index 16, preserving existing IDs and old immutable package tables. The same tintable dielectric recipe serves white cladding and the black entrance wall. Keep existing seams, glazing, frames, shutter and collision unchanged. Use very small relief and neutral albedo with satin roughness, no baked panel seams or rust. Reduce broad colour variation, dirt and algae on the finish in WebGPU, and dirt in Cycles. Old tables without a layout marker retain their original texture order; new marked tables must include the complete set. These are artistic estimates, not measured coating properties. The new full surface arrays require one additional layer each (8 MiB total at 1024 px before mipmaps). Added regression tests; full repository tests and matched candidate capture remain outstanding.

## Iteration 3 — architectural metals

Post-brick screenshot [run 53262520588](https://github.com/wvsever/IceCrisis/actions/runs/53262520588), checkout `14873f64ea1810ad08be3d98987e105b80849966`, original 1920 × 1080 PNG SHA-256 `db0db4186f07e46c91e239904ea3111448a19fc3f688d58d6d9708b97e16235e`. Archive and PNG hashes independently verified. Inspection of both originals shows a noticeably less pronounced mortar grid; intervening changes preclude attributing the complete image difference to brick materials. PV remains visibly pale. The coating gable view has been requested at `ef01bab768e6a75b3675944d8c77b4df9be9009f` ([receipt](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-2e4a654a-2862-4c7f-8aa3-9940dbb26529.json)); this is a new view, not a matched before/after pair.

Append coated-aluminium (17) and brushed-stainless (18); retain all old IDs and both historical table layouts. Assume coated aluminium for window frames and exposed brushed stainless for railing bars and posts, pending source photography; leave galvanized stair treads and painted structural beams unchanged. Preserve geometry and glazing. Dielectric coating metalness 0; exposed stainless metalness 1 before contamination/snow, with directional baked microtexture but no claim of anisotropic BRDF. Both Cycles and WebGPU use the new maps. Extra two layers per packed array: 16 MiB at 1024 before mipmaps. Regression tests updated; full build and runtime captures not run here. No claim of verified photographic match.

## Iteration 4 — photovoltaic cover and cell material

The coating gable request was rejected with `DAILY_REQUEST_LIMIT`; [trusted receipt](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-2e4a654a-2862-4c7f-8aa3-9940dbb26529.json). No new original screenshot was obtained. The prior post-brick screenshot remains the visual basis for the hypothesis that the PV roof appears too pale; illumination, reflections and snow may also contribute. Do not retry around the factory quota.

Candidate at base `3ab6135ce71083660de36b3898d5d70cd651caea`: replace the existing solar recipe, retaining surface ID 13, 4 m tile and 24 × 24 cells, module geometry and existing snow masks. Reduce linear silicon cell colour from (.060,.078,.120) to (.025,.033,.047), narrow conductors, mute cell gaps and pale film, and reduce cover relief. The map is a dielectric approximation of encapsulated cells, not a transmissive multilayer simulation. Use reduced generic weathering in both renderers and a 0.23 roughness estimate in the simplified WebGPU LOD. Existing Fresnel response and physically plausible highlights are retained. The values are artistic estimates for dark modules, not measured panel data. Existing solar consumers will change upon regeneration; no additional textures or surface IDs. Tests cover three resolutions, determinism, reflectance, roughness, smoothness and dielectric metalness. Full tests and matched screenshot not executed in this session. Compare under overcast and clear daylight before visual acceptance.

## Iteration 5 — architectural concrete paving

Base `f423d202ef4f69c191635a3de126f12219506f98`. The quota-blocked capture remains unavailable; no new screenshot evidence in this session. The current concrete recipe is intended for cast structural walls (formwork, tie holes, vertical runoff). Add an append-only `concrete-paving` surface 19, with a neutral cement matrix, small mineral aggregate, restrained pores and resolution-faded fine detail. Dry roughness varies with matrix density; this is not a measured wetness map. Keep the existing AFR-16 snow/parking film and AFR-21 ageing model rather than introducing competing environmental masks. Assign only the HQ paving, paving-joint and terrace-floor finishes in the existing definition and generator defaults; driveway, kerbs, asphalt, structural concrete, geometry and clearance stay unchanged. Both renderers consume the maps; reduce generic staining and retain compacted snow treatment in WebGPU. Preserve all prior table layouts; new table layout includes the appended layer. Added one layer per packed texture array (8 MiB total at 1024 before mipmaps). Regression tests cover three resolutions, map determinism and dielectric channels, existing paving geometry/clearance and historical table compatibility. Full tests and matched original screenshots remain unexecuted. Verify with the same camera/light/backend under dry and winter conditions; do not claim measured materials or photorealistic acceptance.

## Iteration 6 — integrated review and bounded texture loading

Reviewed authenticated PR #1417 landscape artifact 18469085547, run 53302526353, exact clean checkout `5a1bbe78087dfa1a3969bb3f327c8e3ddf93a8ef`, scene revision `r-6a8162167ab7b5263dbc8b2e9b50c3c8`. Archive SHA-256 `c261ca15539fb0c952ded105a26201c0bdcaa7f51d25e6a77d790da4fa0ee248`, CRC clean, six original PNG digests matched captures.json. Eleven clear-daylight cases passed in the manifest. Front, gable, entry, roof, terrace and street inspected: muted mortar, clean rectangular cladding and dark PV cells are visible. Railings remain bright; entrance paving mostly snow-covered. This is not a matched overcast comparison, source photograph comparison, REF terminal receipt or Cycles validation. No new capture requested around the quota. PR producer and contract jobs passed; runtime failed one obsolete layout unit test (97 passed, one failed), now updated in main; rerun not established.

The 17-layer structure library at 1024 px requires 136 MiB of base packed RGBA arrays (about 181 MiB with a full mip chain). Previously all 68 RGBA map decodes were started together (up to 272 MiB decoded pixel data alone). Bound concurrent decoding to two surfaces/eight maps (32 MiB logical decoded data in flight, excluding browser internals and GC). No pixel resampling or quality/profile change; exact channels and layer order preserved. Close image bitmaps on failure as well as success. Measure mean roughness while packing; distant non-painted surfaces now use their actual map mean rather than a generic 0.88, while windows, snow, ice and painted surfaces retain their special handling. This is a theoretical bound, not a measured RSS or GPU performance result. Synthetic tests verify packed bytes, determinism, order, mean roughness and maximum in-flight decodes. Actual browser, full suite and visual transition testing remain required. No geometry, collisions or gameplay changed.

## Iteration 7 — satin stainless and distant reflection consistency

PR #1447 CI [run 53316004121](https://github.com/wvsever/IceCrisis/actions/runs/53316004121) succeeded: producer regression and deterministic fixture, contracts and independent PNG checks, runtime unit/browser tests and synthetic fixture evidence validation. These are not new photographic comparisons or browser RSS measurements.

At base `88d7ef7914932b0dfb7b57fc057df01235a8ecec`, the shared stainless recipe still used a relatively polished .32 roughness centre. The earlier integrated HQ views showed bright railings; without reference photographs, separate lighting/snow contributions cannot be established. Change only the satin roughness centre to .46, restrict variation to the authored .38–.54 range, and retain the exact conductor albedo, metalness, normal texture, colour tint and geometry. Both Cycles and detailed WebGPU read the same generated roughness map. Distant WebGPU stainless uses the same fully unresolved normal-variance term as the detailed shader, evaluated from measured mean roughness and variance; this is a mean-material approximation. No change to other surface IDs, texture allocations, geometry or collisions. Existing stainless assets adopt the finish on regeneration; no claim that the real HQ uses this finish or that the image is fixed. Add deterministic material-range and distant-filter tests. New candidate CI and matched original render comparison remain outstanding; do not bypass capture quotas. Review under direct daylight and overcast, including snow-free railing views and close/distant transitions. 

## Iteration 8 — water exposure and layered frost/snow

PR #1494 [Arctic Factory run 53326643174](https://github.com/wvsever/IceCrisis/actions/runs/53326643174) passed producer, runtime and contracts jobs. No new matched photographic evidence was established.

At `c9da83b2a881c36e852744890d30579191a0e18e`, the detailed WebGPU renderer interpreted the packed blue mask's raw byte as wetness on shallow marine surfaces. Decode the seven-bit water exposure separately from the low land bit, before interpolation. The simple WebGPU path now approximates the same exposed-surface colour attenuation (1 to .7) and roughness (.25 at full exposure), and preserves galvanized metal's existing .8 factor as well as stainless metalness. Cycles derives a float POINT attribute from the unchanged packed mesh contract; glass, ice, snow, land and upright faces do not interpret their overloaded masks as water exposure. Its exposed shader uses the same base wetness endpoints; detailed WebGPU still adds existing tide/slime and damp-wall logic, not reproduced in Cycles or simple LOD. Existing land parking film is untouched: this does not introduce rain or land wetness. Apply detailed wetness before rime, and multiply sequential uncovered fractions for metallic reflectance after the final snow blend rather than using max(rime, snow). Cycles already uses separate snow closures; WebGPU remains a single-BRDF approximation. No textures, geometry, release or collision changes. Add exhaustive packed-byte and overloaded-mask regression tests; full CI, browser compilation and matched captures are outstanding. In particular inspect wet harbour decks, dry land paving, glazed solar, and snow/rime on railings; coefficients are artistic approximations rather than calibrated optics.

## Iteration 9 — specular filtering and distant material moments

PR #1532 [Arctic Factory run 53335774418](https://github.com/wvsever/IceCrisis/actions/runs/53335774418) completed successfully across producer, runtime and contracts. This does not constitute a matched photographic comparison.

At base `1cf636e9e2640050cd73d25be79687b589fef11e`, the detailed shader used a product of screen-space UV derivative lengths for its broad material fade and roughness compensation. Long narrow footprints at grazing angles can be missed by that estimate. Preserve the existing area-based fade for paint, stains and relief, but compute specular compensation separately using the longest actual sampled derivative (including board stretch), with a logarithmic ramp from one to 64 texels. This is a footprint proxy, not an exact anisotropic filter or measured temporal improvement. Keep existing hardware mipmaps, gradients and anisotropy.

The packed normal statistic previously measured a second moment about zero. Use central variance to avoid artificially broadening constant tilted normals. Accumulate the fourth moment of perceptual roughness during existing bounded packing, then use that moment plus normal variance in the simplified unpainted materials; this approximates the GGX alpha-squared response. Painted, glass, ice and snow special paths remain unchanged. No additional texture allocation, texture resolution change, mesh change or Cycles material edit. Synthetic tests cover tilted and opposing normals, roughness moments and elongated footprint endpoints. New CI, frame-time measurements and matched moving-camera evidence remain outstanding; inspect distant metal, brick, paving and PV under grazing daylight and compare identical camera paths before asserting reduced shimmer.
