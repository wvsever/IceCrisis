# PB-09 — grazing self-occlusion and footprint-filtered highlights

Base: `13cb7af34dfc942be3c0c2f56161f4a9620d8086` (merged #533). Exact-head Game QA rerun 52594735773 passed (771 unit tests, including the expanded PB-09 WebGL node witness). The regular PB-09 WebGPU test skipped; software graphics QA 52594735599 passed independently. These facts do not establish native PB-09 fixture or physical GPU qualification.

## Optical model

The existing live shader uses depth-dependent local openness (strand mass, layer depth and variation), ambient scattering, a bounded forward transmission mix and two directional specular lobes. Direct attenuation previously had no additional grazing path-length dependence. Reuse the already computed openness and depth: multiply openness by one minus the product of buried depth, blocked fraction, squared grazing incidence and a footprint-filtered artistic coefficient. Exposed tips and frontal light retain prior openness; the direct diffuse scattering polynomial and both specular lobes consume the result. Backlit transmission retains its existing bound and independent snow/wetness attenuation. Indirect lighting, exposure and scene lighting remain unchanged.

Reduce fine directional glints at large pixel footprints by interpolating the primary lobe power toward a broader wet/dry response. Compensate its peak by the square root of the power ratio, an approximate one-dimensional lobe-width normalization, not exact energy conservation. Close-up lobe and secondary lobe remain unchanged. The shared constants are artistic dimensionless approximations. No claim of per-strand volumetric shadow tracing.

## Evidence

Same source coefficients in TSL and legacy GLSL; no additional texture sample, uniform binding, geometry, draw or pass. Extra scalar ALU is unbenchmarked. Unit tests check limits, monotonicity and GLSL wiring. Existing live synthetic browser test now captures grazing dry/wet, distant grazing and matched repeat after intervening profiles, with explicit backend, errors, draw/triangle counts and wall-clock measurements. Repeatability is not a measurement of temporal flicker in motion. No new test execution or visual captures verified during submission; actual approved bear, close-up and gameplay motion comparisons and physical GPU timings remain outstanding. Coordinate canonical visual review with PB-10 and grooming with PB-08; no change to assets, gameplay or global light.
