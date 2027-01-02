# AFR-05 — Snow and ice photographic iteration

## Baseline

The unmodified baseline scene commit is `01e98b0d3157df5b2ad52fc6856b3cc368484f9c`. Both requests use the existing DEV landscape capture operation, neutral overcast and actual software WebGPU (requested; actual backend must be confirmed from the receipt).

| Scene | Camera | Request |
| --- | --- | --- |
| AF-LANDSCAPE-001 | fjord-glacier | [rf-3d685014-fc93-4f82-a394-d45eac3f6411](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-3d685014-fc93-4f82-a394-d45eac3f6411.json) |
| AF-LANDSCAPE-006 | office-yard | [rf-20b785ec-fac0-42a3-b311-96a2d4d56e0a](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-20b785ec-fac0-42a3-b311-96a2d4d56e0a.json) |

Both receipts were ACCEPTED when inspected. No original PNG was available for visual assessment. Do not interpret admission as capture success.

## First regression increment

The existing `houses_snow.drifts` applies a height limit to a sampled heightfield, then emits separate trodden path meshes. A possible remaining issue is that those path meshes do not receive the height limit or hole mask. This is a source-level finding, not a confirmed visual defect. Inspect the office-yard original and a matched close view before changing geometry. Existing office clearance tests remain authoritative; add an emitted-geometry check for the specific path/clearance intersection when implementing the correction.

The new CPU regression exercises drift geometry under a constant height cap at each LOD, mesh finiteness and non-degenerate triangles, deterministic footprint generation, seed variation and deliberate omission of footprints at coarse LODs. This does not change generator output, material recipes, collision or runtime shading.

Run from `arctic-factory/producer`:

```sh
python -m unittest af_producer.tests.test_snow_mesh
```

Local execution was unavailable in the connector session; CI results must be checked before merging. No claim of photographic improvement is made by this test-only increment.

## Subsequent corrections

1. Retrieve the original receipt-verified PNGs, compare with attributable real photographs and log defects.
2. Resolve drift/trail clearance and snow-to-ground transitions where evidence supports the changes.
3. Assess powder, compacted, wet and melting snow in the existing material pipeline, retaining scanned slope references and avoiding new runtime material authority.
4. Evaluate sea-ice and glacier optical variation against photographs; coordinate vegetation, terrain and water interfaces with AFR-06/07/08.
5. Regenerate matched views with exact changed revisions, verify PNG hashes and inspect the originals. Add further cases for roads, vegetation and sea ice using existing capture infrastructure where supported.

CPU-only production remains mandatory; software WebGPU and Cycles CPU are permitted. No generated or enhanced image is photographic evidence. See [CPU-first programme](cpu-cloud-improvement.md).

## 2 January 2027 — original baseline inspection and parking film correction

Both original 1920 × 1080 captures were retrieved and the archive and PNG SHA-256 values independently matched their successful REF receipts:

- Office yard: [run 53218233782](https://github.com/wvsever/IceCrisis/actions/runs/53218233782), PNG `c7962a9a72dd8c03cbd29d7781c715e8ae7171122134965d7ae3a055079f8a91`.
- Glacier: [run 53218552419](https://github.com/wvsever/IceCrisis/actions/runs/53218552419), PNG `dec7bd17812f6175ce625b8cad51e21e8778f4b5e592a316be0772ecf6aa3460`.

Visual inspection: the office-yard capture shows broad angular asphalt openings with abruptly contrasting white snow; the camera looks away from the office, so it cannot establish entrance or window clearance. The glacier has recognizable fractured geometry but a pale, relatively uniform front. Water reflection is outside this increment's scope.

Photographic reference selected: [Tire tracks in new snow at a parking lot, Gåseberg, Sweden (CC0)](https://commons.wikimedia.org/wiki/File:Tire_tracks_in_new_snow_at_a_parking_lot.jpg). This is a reference for a subsequent visual comparison, not a texture input or a claim that the original photograph was inspected in this session.

Correction candidate: sample the existing snow coverage field at 0.36 m and 1.3 m rather than 0.55 m and 1.9 m in close and middle LOD, retaining the distant grid. Widen the smooth compacted-snow fringe while retaining the same midpoint (-0.1125 m). Paint markings use the same function and field. Retain the existing accumulated snow geometry, wheel paths, runtime material, gameplay and collision. The nominal close paved-grid triangle count increases by about 2.3 times; measure actual asset generation and renderer cost before further refinement.

The regression checks the monotone bounded transition and matching sampled paint/asphalt masks. The original renders establish the defect, but the candidate still needs CPU tests, regeneration of the DEV parking asset, and the same office-yard capture at the exact candidate revision. No visual improvement is claimed until the new original is inspected. No PRD change.

## 2 January 2027 — localized glacier fracture optics

Inspected the original glacier screenshot again (run 53218552419, unchanged PNG hash above). The fracture structure is present but sheltered breaks have relatively weak local contrast. Reference: [Raudfjordbreen glacier front, Svalbard](https://commons.wikimedia.org/wiki/File:Raudfjordbreen_glacier_front,_Svalbard.jpg), AWeith, 2 August 2015, CC BY-SA 4.0; inspected the 960 × 540 photographic preview. Deep cracks and blue ice are visible; the photograph has different lighting and exposure, so this is not a calibrated colour comparison. No photograph is imported into an asset.

The solid-front painter now combines existing near and wide enclosure measurements to reduce the ambient-occlusion mask by up to 0.12 in sheltered clefts (floor 0.08), and lengthen the existing relative ice light-path mask by up to 0.13. Open faces retain their previous mask equations; the path remains above the debris threshold. These increments are artistic estimates for DEV evaluation, not measured physical transmission. The existing WebGPU shader interprets both masks; no new renderer, geometry, collision or simulation changes are introduced.

Regression: `python -m unittest af_producer.tests.test_front_optics` from producer/. Full repository execution was unavailable in the connector session. Regenerate AF-GLACIER-001 through the existing pipeline and inspect matched fjord-glacier and fjord-crevasse captures before claiming visual improvement. Compare the earlier parking correction with the original office-yard view separately.

## 2 January 2027 — dry, compacted and wet snow response

The existing packed snow tile and its measured slope references remain unchanged. The shared runtime snow function accepts optional compaction and wetness inputs: compaction reduces albedo, perceptual roughness, relief and crystal glints; wetness suppresses relief/glints while the existing wet-albedo and wet-roughness recipe remains responsible for those properties. Dedicated snow geometry uses its existing wetness mask and a reduced scattering weight when wet. Thin snow films on horizontal concrete/asphalt use partial coverage as a visual compaction proxy; this is not snow density or a temperature simulation. The structure B channel is packed metadata, not liquid water, and is not passed as wetness. Untouched deep/dry surfaces retain the original factor values. No additional texture or geometry, new catalogue entries or gameplay state.

The coefficients are artistic DEV estimates. Scalar regression cases cover identity, monotonic compaction response and suppression of wet glints without double attenuation. Run `node --test tests/snow-optics.test.mjs` from runtime/. A matched WebGPU capture and full CI are required to evaluate the integrated shader and the appearance of slush/compacted snow. This is not a complete meltwater or powder simulation. The prior parking capture receipt was not available at inspection time; do not infer success or resubmit the same request.

## 2 January 2027 — melting snow and sea-ice slush transition

The sea-ice shader previously created pale slush clods from its wetness, elevation and procedural grain fields even on surfaces without snow. The existing snow coverage mask now bounds the surviving snow-grain share; the remainder of the visual slush field is liquid film. Liquid film drives the existing wet darkening and roughness response, while surviving grains retain a subdued relief instead of exaggerated dry-snow bump. Dry ice, shore wetting, absorption, geometry and authoritative environmental simulation remain unchanged. The partition conserves the original visual slush coverage, not physical mass. Artistic DEV coefficients; no new textures or shader pipeline.

Added scalar regression checks for bare wet ice, dry surfaces, full snow and bounded continuous partitioning. Run `node --test tests/snow-optics.test.mjs` from runtime/. Integrated shader execution and original matched screenshots are still required. The three prior parking/glacier follow-up capture commits were refused with INVALID_REQUEST_CONTRACT: their createdAt fields contained milliseconds, which the request schema disallows. Retry with fresh IDs and whole-second UTC timestamps; no duplicate admitted jobs.

## 2 January 2027 — dry sea-ice optical variation

PR #1410 merged. The schema-corrected parking, glacier and crevasse requests (commit 537cda3e6bf0375edde7fa17822523ffb5bc0261) were each rejected with DAILY_REQUEST_LIMIT, not a rendering failure. Preserve the configured budget; no additional requests submitted in this increment. Their receipts are on remote-factory/responses. The existing original screenshots remain the only reviewed evidence.

Source-level candidate: use the existing sea-ice recipe's low-roughness clear windows and high-roughness frost as an optical proxy, only on exposed dry upper surfaces. Vary the existing relative light path from 0.80 to 1.35 and scattering weight from 1.05 to 0.72, continuously blended toward identity under snow, on wet surfaces and on walls. Existing wavelength-dependent absorption creates colour variation instead of an arbitrary blue tint. No new texture taps, geometry, masks, runtime authority or simulation. This is an artistic scattering approximation, not physical refraction or true volumetric transmission. Internal fracture geometry and white fracture veils are unchanged.

Three new scalar regressions verify masked identity, bounded monotone response and wavelength-dependent absorption. Run `node --test tests/snow-optics.test.mjs` from runtime/. Integrated shader and photographic validation remain outstanding; prioritize original matched parking/glacier views and a sea-ice waterline/pack-ice view when capture capacity is available. Do not claim photographic improvement without inspecting the original images.

## 2 January 2027 — refrozen fracture boundaries and trapped air

PR #1440 merged. Existing sea-ice recipe used the same cell lattice for fracture lines and white internal veils, but the latter ignored the fracture reach mask. Thus an omitted crack could still leave an unrelated bright internal line. Gate both veil families using the same continuous reach response as their associated crack; preserve the existing one-sided decay and periodic seed streams. Trapped bubble visibility now also follows refrozen margins and decreases under frost rather than showing through an opaque crust. The correction only changes optical albedo terms: height, normals, roughness, geometry, material catalogue and simulation remain unchanged. No additional noise evaluation or texture maps. Coefficients are artistic DEV estimates, not measured bubble concentrations or volumetric transmission.

Added CPU regressions for absent/partial/full fracture reach, periodic wrapping and bounded bubble visibility in clear, refrozen and frosted ice. Run `python -m unittest af_producer.tests.test_materials` from producer/. Source-level candidate; integrated material regression and original photographic comparison still required. Capture quota was exhausted in the previous iteration, so no additional requests were submitted.

## 2 January 2027 — anchored architectural icicles

PR #1482 merged. The shared Kit.icicles generator previously translated each entire icicle sideways to represent lean; its attachment therefore moved away from the specified eave. It also left the broad root open and could produce ice with zero cover when called directly. The candidate keeps the root on the eave axis, leans only the hanging tip, closes the root, and varies the shoulder and collar width using stable keyed random streams. Zero cover, non-positive length/spacing and coarse LODs emit no icicles. Existing roof parameters, cluster selection, ice shader, and gameplay remain unchanged. The five-sided profile adds at most five cap triangles per icicle at close LOD; tiny triangles may be removed by the existing mesh filter. No additional texture maps or runtime shader cost.

CPU regression checks cover absence, determinism, finite vertices/normals, and eave attachment bounds. Run `python -m unittest af_producer.tests.test_snow_mesh` from producer/. Full repository tests and an original close architectural capture remain outstanding. This is a source-level geometry correction, not a confirmed photographic improvement. Capture quota was exhausted in the previous iterations; no further requests submitted here.

## 2 January 2027 — refrozen architectural runoff

PR #1520 merged. Existing structure weathering already supplies rime, edge runoff, streaks and a decoded land flag. The candidate combines those fields to add a localized dielectric glaze on eligible metal below edges. Existing local rime is the frost cue; without it or without runoff, the response is exactly zero. Shaded runoff can be more visible than sun-facing runoff. Glaze darkens the substrate slightly, reduces roughness toward 0.19 and attenuates metallic response, with existing pale rime layered over it. The glaze is limited to 0.45 before rime blending. These are artistic optical approximations, not a temperature or melt simulation. Glass, solar, paving and marine surfaces are excluded from the new treatment; no mask encoding, geometry, texture assets or noise samples change.

Two scalar regressions verify gating and bounded continuous coverage. Run `node --test tests/snow-optics.test.mjs` from runtime/. Integrated shader tests and original matched architectural close views remain outstanding; capture quota was previously exhausted. No new capture requests submitted.
