# GPU-08: spatial brash calibration

The live scenery currently batches by silhouette family. SpatialBrash is an
opt-in alternative, not yet integrated. Do not select a cell size from a
synthetic close-up alone.

`profileBrash` compares the family-only baseline with candidate cell sizes using
the same conservative animated bounds as the instance renderer. It creates no
instance buffers and measures no GPU timings. Each camera contributes potential
main-view batches, instances and triangles; resident batch counts are reported
separately. No occlusion, shadow, reflection or physical GPU claims are implied.

`brashRouteViews` samples the existing follow camera at each authoritative floe
with forward, left, right and backward bearings. These static views do not
replace actual gameplay, camera obstruction, flight/swimming or frame-time
qualification. The regression test logs candidate counts for 8/16/24/32/48 m
cells and the existing low/medium/high quality prefixes. The trial budget of
16 visible draws and 64 resident batches is a test constraint, not an accepted
production performance budget. Selection refuses candidates outside the explicit
limits or increasing total/peak triangles against the original baseline.

Next integration: reconcile pack ice and polar night PRs, select a cell size using
exact-head evidence and agreed budgets, integrate the owner before generic scene
disposal, compare actual render submissions and screenshots, then qualify actual
WebGPU and representative physical laptops. Keep quality thinning, collision,
scenery seed, ice phase and materials unchanged unless explicitly reviewed.
