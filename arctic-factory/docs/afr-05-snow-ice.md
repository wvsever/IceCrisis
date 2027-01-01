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
