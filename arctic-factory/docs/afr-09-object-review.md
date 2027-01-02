# AFR-09 — Environmental object photographic review

## Iteration 1: charging stations

Baseline: `01e98b0d3157df5b2ad52fc6856b3cc368484f9c`, AF-LANDSCAPE-006, `office-chargers`, `clear-daylight`, WebGPU. [Original capture receipt](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-12a6d508-8943-4f3c-a779-c8e3058bfb72.json). At the time of this change the request was ACCEPTED with no artifacts; no original PNG has been inspected. This is not a photographic quality result.

Source inspection identifies the existing cuboid enclosure, procedural cable loops and simple holster as candidates for refinement. Before editing these generators, inspect the original capture and compare with real charger photographs. Preserve the three existing charger states, foundation, scene placements, game collision and interaction contracts. Use the same camera, lighting and backend for the first matched comparison. Keep original screenshots and provenance; do not substitute generated reference imagery.

### Regression preparation

`ChargerTest` in `producer/af_producer/tests/test_structures.py` checks all three LODs for finite geometry, stable foundation extents, illuminated versus damaged status rings, upright body proportions and ring position. The existing producer CI executes this module. The tests are structural, not an assessment of appearance. No generator, runtime or collision change is included in this iteration. Local execution was unavailable in the connector-only environment; check the PR's producer job before accepting results.

### Follow-up

Inspect the baseline, document reference photographs and defects, then refine the charger enclosure, connectors and cable routing using reusable components. Capture matched originals at the exact candidate revision. Repeat for fences, gates, lights, outdoor equipment and maritime objects, coordinating architecture, materials and vegetation with AFR-04, AFR-02 and AFR-06. Keep CPU-only production and software WebGPU compatibility.


## Iteration 2: manufactured enclosure and tethered connector

The original baseline request succeeded (run [53221016755](https://github.com/wvsever/IceCrisis/actions/runs/53221016755), artifact 18433663100). The downloaded archive matched SHA-256 `ab8fa956beface8c6c5675e31e945ecfdf4e72680a5aaa50e7247bf48822b1cb`; its original 1920x1080 PNG matched `4054f613028741a353a9f3d5801625de9815b5993dae24036cebe5ae22c5f68e` and was opened for review. The post looks like an angular cuboid, the cable loops lack an identifiable plug, and mounting hardware is not visible. The previously documented headquarters photographic review calls for a gray charger; retain its unbranded silhouette. The [Smappee EV One](https://www.smappee.com/eu/products/ev-one) and [Alfen Eve Single Pro-Line](https://alfen.com/en-be/ev-charging/home/eve-single-pro-line) manufacturer product pages provide generic design references for slim freestanding housings and tethered charging equipment, not proof of the actual headquarters charger model. The original owner reference photographs were not available to inspect directly in this session; the dimensions are artistic estimates.

Changes: close-LOD chamfered enclosure corners, mounting flange with visible bolt heads, a single gravity-sagging lead joining a gland and docked connector, a shaped plug grip and strain relief ribs. The existing dark body, status ring, sloped cap, foundation and damaged-state logic remain. LOD1 uses simplified connector geometry; LOD2 retains the original simple post. No game code or collision changes.

The existing producer CI runs the extended charger tests. The exact-head landscape workflow is triggered by the landmark generator change and includes office-chargers. Its camera position, target, FOV and exposure match the first baseline, but main now specifies sky groundAlbedo 0.5. To avoid comparing different sky settings, a refreshed pre-change capture was requested at `14873f64ea1810ad08be3d98987e105b80849966`: [matched baseline request commit](https://github.com/wvsever/IceCrisis/commit/470b28ca2f3b59bfff48386f977abf3807c72ab2). Compare its original with the candidate PR capture. Neither refreshed baseline nor candidate has yet been inspected, and local unit tests were not run. No photographic improvement or acceptance is claimed until the matched originals are available.
