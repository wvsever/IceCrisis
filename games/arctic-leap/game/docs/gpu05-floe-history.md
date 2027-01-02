# GPU-05 — deterministic floe history on the node renderer

The playable WebGPU SceneView already installs SnowNodeMaterials through NodeEnvironment (#401). This increment closes a material parity gap introduced by #429: the same shared snowPatterns history parameters now drive both renderers. No changes are made to the active scene composition, authoritative floe geometry, gameplay, or the legacy shader.

The TSL graph follows the recipe of the legacy shader in `snow`: wind-swept lanes, washed rims, dust, filled cracks, the refrozen seam, healed cracks in bare ice, and normals from the slopes of the relief texture on every quality level. Keep the two alike. The remaining snow coverage controls pressure and crystal detail. This is purely visual; there are no new holes, physics inputs, asset files or render passes.

The strict existing actual-backend fixture retains its optical and pressure ablations with history disabled for those controlled coupons. The canonical model uses production defaults. A full-size snow coupon independently compares drifted, swept, soiled and washed histories with neutral controls at the same seed, view, geometry and quality; the shared pastsOf generator chooses reproducible seeds. Pixel hashes must change while draw and triangle counts remain unchanged. The fixture checks actual WebGPU and WebGL2 rendering, not artistic acceptance or physical GPU timings.

The default WebGL2 material remains unchanged. The experimental playable WebGPU path automatically receives these histories via its existing material owner. GPU-01's scene/coat integration, GPU-02's shader diagnostics and VQ-06's relief ownership remain independent.

## Clear ice in the swept lanes

Bare ice is drawn as clear ice instead of pale blue paint, with the same recipe in `snow` and `snow-node`:

- Healed cracks run in three directions. Each is a white line on the surface with a sheet that fades downwards. Where the line of sight meets the sheet follows from the distance to the line, so the depth itself takes no texture samples.
- Clouds of frozen bubbles are sampled where the line of sight reaches them inside the ice, so they shift against the surface as the camera moves.
- The ice is smooth and level; the snow beside it ends in a low, wind-cut edge that is shading only.
- Only broad lanes are dark. Near an edge and in small openings the ice stays pale, or it would look like a hole.

The outline, the support height and the collision of a floe are as before. The WebGPU material works this out only for floes with swept lanes; the WebGL shader does so for every floe.

## Snow patches with an edge (2 January 2027)

- The relief was drawn out up to seven times as long as it was wide, which looked like brush strokes. `SNOW_LAYERS.across` now holds scales that are at most one and a half times as long as wide.
- Plates and ridges of the snow come from `snowPicture` of the engine, the same as on the floes of Last Bear Standing.
- The place inside a bare patch is a distance in metres (`windswept.w`), so snow ends in a sharp, ragged edge a few centimetres thick and no longer fades into the ice.
- Texture reads at most for one point of a swept floe: 17, before 19. Snow without bare ice: 4, as before.
