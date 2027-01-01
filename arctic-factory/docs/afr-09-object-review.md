# AFR-09 — Environmental object photographic review

## Iteration 1: charging stations

Baseline: `01e98b0d3157df5b2ad52fc6856b3cc368484f9c`, AF-LANDSCAPE-006, `office-chargers`, `clear-daylight`, WebGPU. [Original capture receipt](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-12a6d508-8943-4f3c-a779-c8e3058bfb72.json). At the time of this change the request was ACCEPTED with no artifacts; no original PNG has been inspected. This is not a photographic quality result.

Source inspection identifies the existing cuboid enclosure, procedural cable loops and simple holster as candidates for refinement. Before editing these generators, inspect the original capture and compare with real charger photographs. Preserve the three existing charger states, foundation, scene placements, game collision and interaction contracts. Use the same camera, lighting and backend for the first matched comparison. Keep original screenshots and provenance; do not substitute generated reference imagery.

### Regression preparation

`ChargerTest` in `producer/af_producer/tests/test_structures.py` checks all three LODs for finite geometry, stable foundation extents, illuminated versus damaged status rings, upright body proportions and ring position. The existing producer CI executes this module. The tests are structural, not an assessment of appearance. No generator, runtime or collision change is included in this iteration. Local execution was unavailable in the connector-only environment; check the PR's producer job before accepting results.

### Follow-up

Inspect the baseline, document reference photographs and defects, then refine the charger enclosure, connectors and cable routing using reusable components. Capture matched originals at the exact candidate revision. Repeat for fences, gates, lights, outdoor equipment and maritime objects, coordinating architecture, materials and vegetation with AFR-04, AFR-02 and AFR-06. Keep CPU-only production and software WebGPU compatibility.
