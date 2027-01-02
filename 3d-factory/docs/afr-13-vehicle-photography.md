# AFR-13 — Photographic pickup inspection

Drivable vehicle production belongs to the 3D Factory (decision 0009), not the Arctic Factory. The current NumPy producer is `3d-factory/producer/vehicle.py`. Preserve its vehicle anchors, open cabin, game-owned collision and simulation. The Arctic Factory supplies the environmental context and the Arctic Engine supplies shared rendering.

## First increment: original runtime evidence

The existing four-view capture is retained. The additional front, nearly overhead, front-detail and low front-quarter wheel-detail cameras use the same fixed debug camera interface, deterministic seed and existing WebGPU-first capture route. They are explicitly selected by the REF pickup profile and do not increase the default game smoke check's view count. They are camera-only experiments; framing and visibility require inspection of actual captures.

Baseline requested at main `a13c2ac21df96e1d50d2b3daa40b108bac4392d1`: [original REF request](https://github.com/wvsever/IceCrisis/blob/remote-factory/requests/afr13-pickup-baseline-20270102/factory-requests/rf-3d34197c-53d1-4c8f-9ea1-a7b780c4b8c2.json). This is a submission, not a successful receipt or an inspected screenshot. Four historical camera definitions remain unchanged for matched comparisons; the new views require their own baseline before mesh changes.

Local capture from the built Charge Rage development game:

```sh
node e2e/check.mjs OUT --build=dist-development --size=1280x720 --backend=webgpu --only=truck,side,rear,rear-above,pickup-front,pickup-overhead,pickup-front-detail,pickup-wheel-detail
```

Run from `games/charge-rage` after building the intended revision. For hosted capture use `games.capture`, part `charge-rage-pickup` and stage DEV. Inspect original PNGs with the actual backend, exact revision and receipt hashes. Use CPU software WebGPU for gameplay evidence and Blender Cycles CPU separately for offline material inspection. Never substitute generated or enhanced pictures.

## Next vehicle increment

Compare the originals with appropriately sourced real unbranded off-road pickup photographs: silhouette and stance, panel gaps, arches and tread, suspension/rims, glazing, mirrors, lighting assemblies, grille, bumpers, paint, plastics and weathering. Keep third-party references outside public Git unless licensed for redistribution. Coordinate glass/materials/environment interfaces with AFR-01, AFR-02 and AFR-09.

Prioritize observed defects; extract reusable procedural components without a parallel generator. Introduce validated configurable vehicle descriptions without changing existing defaults, anchor contracts or simulation. Each mesh revision must regenerate the actual GLB and update the exact descriptor/hash and consuming game pin; the existing producer test compares bytes against the registered asset. Capture matched originals before and after each meaningful change. No photographic acceptance or performance claim follows merely from the camera changes.
