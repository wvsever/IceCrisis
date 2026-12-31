# AR-07.2 — differential solar-disc transmittance

Baseline: 70ba77696fcb2d68d2ad3308a19d1d3544cf99a6. AR-07.1 #807 merged; all eight exact-head workflows reported success. Original matched landscape captures and physical GPU evidence remain unreviewed. Preserve #823's independent aurora optimization; no aurora/noise changes here.

## Runtime
The authored golden-hour disc was previously attenuated only by clouds. A finite spherical-shell geometric path now supplies a differential spectral Beer–Lambert factor relative to the daylight source elevation. The residual optical depths use wavelength^-4 molecular and wavelength^-1 aerosol proxies in three representative RGB bands. These are artistic residuals, not measured optical depths or a calibrated atmosphere integral. No spectral brightening above the reference. The sun's actual profile elevation, not camera orientation, controls the constant. Existing cloud transmission multiplies the corrected direct radiance.

Only the visible golden-hour disc changes in the shared node path; daylight, overcast, lunar disc, neutral Frost inspection, indirect environment map, authored direct lighting, clear-air glow and legacy renderer are retained. The source palette already contains coloration, so a modest differential correction avoids reapplying a full atmosphere model. There is intentionally no new direct-light attenuation or claim of calibrated sky/source energy consistency. No new texture, pass, ray march, temporal state or per-fragment transcendental computation; the RGB coefficients are evaluated on the CPU during graph construction. GPU timings are not measured.

## Qualification
- Unit tests: finite tangent path, zenith normalization, monotonic path, geometric reference, RGB order, reference normalization, unchanged profiles.
- Existing shader foundation fixture: actual WebGPU and WebGL2; white unit source isolates RGB attenuation, opaque cloud eliminates it, no unexpected shader modules on steady update. Retain ar07-solar-disc-witness.
- Match baseline/candidate VPT landscape-golden-hour-medium and high (seed 20261227, exact bear and profile, wide camera, tick 0 and 2, both actual backends). The wide camera does not guarantee disc visibility: record missing disc as unverified, use direction-anchored sky inspection if needed. Retain original hashes and check horizon/glow, color clipping through film, cloud occlusion, water and character readability. Daylight, overcast, aurora and neutral controls must retain previous appearance. Legacy WebGL2 remains compatibility-only.
- No visual claim or performance qualification until actual images and timings are reviewed. Keep AR-13 #802 independent.

Next: bounded volumetric cloud approximation with stable sampling, shared sky/environment conventions and adaptive cost; avoid modifying active aurora work or adding a separate rendering architecture.
