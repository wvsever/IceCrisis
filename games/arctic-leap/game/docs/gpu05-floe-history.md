# GPU-05 — deterministic floe history on the node renderer

The playable WebGPU SceneView already installs SnowNodeMaterials through NodeEnvironment (#401). This increment closes a material parity gap introduced by #429: the same shared snowPatterns history parameters now drive both renderers. No changes are made to the active scene composition, authoritative floe geometry, gameplay, or the legacy shader.

The TSL graph follows the recipe of the legacy shader in `snow`: wind-swept lanes, washed rims, dust, filled cracks, the refrozen seam, healed cracks in bare ice, and normals from the slopes of the relief texture on every quality level. Keep the two alike. The remaining snow coverage controls pressure and crystal detail. This is purely visual; there are no new holes, physics inputs, asset files or render passes.

The strict existing actual-backend fixture retains its optical and pressure ablations with history disabled for those controlled coupons. The canonical model uses production defaults. A full-size snow coupon independently compares drifted, swept, soiled and washed histories with neutral controls at the same seed, view, geometry and quality; the shared pastsOf generator chooses reproducible seeds. Pixel hashes must change while draw and triangle counts remain unchanged. The fixture checks actual WebGPU and WebGL2 rendering, not artistic acceptance or physical GPU timings.

The default WebGL2 material remains unchanged. The experimental playable WebGPU path automatically receives these histories via its existing material owner. GPU-01's scene/coat integration, GPU-02's shader diagnostics and VQ-06's relief ownership remain independent.
