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
