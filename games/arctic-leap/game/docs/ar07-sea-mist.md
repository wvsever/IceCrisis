# AR-07 — overcast marine mist (increment 1)

Source baseline: c8bdf2e26c285190f280a2d653c3a8221e1142d3. Prior work retained: VQ-07 #414/#456/#476, WG-04 #509/#531/#555/#599/#623 and shared haze #594. The existing sky already has bounded Rayleigh/Mie-inspired phase response, cloud transmission and animated aurora. Do not duplicate those graphs.

## Runtime scope
Medium/high overcast on the node scene adds a bounded sea-level aerosol layer to existing scene fog. The exponential height profile is integrated analytically along clamped endpoint heights; view depth is retained as the distance convention. Multiplication of transmittances avoids opacity overshoot. Parameters are provisional artistic controls, not measured meteorology. A small-delta midpoint limit avoids cancellation. The reflected camera height is mirrored above water. Water and sky retain their own existing horizon shading; inspect consistency before expanding scope. Neutral inspection, daylight, golden hour, aurora, low quality, and legacy WebGLRenderer compatibility retain prior fog. The same TSL graph is intended for native WebGPU and the shared node WebGL backend, not a new legacy GLSL path.

No changes to gameplay, timing, light profiles, materials, approved assets, or environment maps. No extra pass, textures, history, ray marching or allocated GPU buffers. Added per-fragment arithmetic only; actual frame/GPU cost and pipeline behavior are not measured yet.

## Evidence contract
- Run typecheck, unit tests including sea-mist.test.ts, and existing shader foundation browser coverage on actual WebGPU and WebGL2; retain the new ar07-sea-mist-shader-witness attachment. Synthetic graph tests are not gameplay screenshots.
- VPT-01E: capture landscape-overcast-medium and landscape-overcast-high, matched baseline and candidate exact builds, same registered bear, seed 20261227, camera wide, clean/HUD spawn and tick 2. Capture landscape-overcast-low, landscape-daylight-medium, landscape-golden-hour-medium, landscape-aurora-medium and the existing VPT neutral inspection for unchanged controls. Reuse existing bounded selective capture infrastructure, actual backend and provenance receipts.
- Inspect low horizon, iceberg bases, reflected scenery, fish/floe readability, shore transitions and neutral anatomy. Do not claim a visual improvement until original matched images are reviewed. Capture a fixed camera motion sequence if seams or flicker appear.
- AR-09/10: compare matched frame distributions and GPU timings where supported, separate software from physical hardware. No additional pass or resource allocation is intended; measure rather than infer memory or frame performance.
- AR-05/06/08: reconcile water, ice and landscape horizon shading before broader mist or clouds. FR2-10: neutral inspection is unaffected by this opt-in. AR-10: keep qualification open until exact-head evidence.
- Future increments: calibrated sky transmittance/LUT if justified, volumetric cloud integration, weather profiles, light shafts and adaptive sampling. Existing aurora quality tiers should remain until comparison demonstrates benefit. No temporal history introduced for a static analytic layer.

Status: source implementation submitted; CI, matched visual evidence and physical GPU qualification outstanding.
