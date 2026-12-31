# AR-08 — Roughness-aware playable ocean reflection filtering

Base: `70ba77696fcb2d68d2ad3308a19d1d3544cf99a6`. PR #803 is merged. This candidate affects the playable `NodeOcean` scene-reflection path, not the separate analytical `createOceanWaveMaterial` proxy reflection slice. Existing low-quality sky-only policy, reflection pass culling, invalidation, clip plane, transparent clear, Fresnel, sky/aurora, and simulation remain unchanged.

The existing mipmapped scene reflection had a constant 0.4 texture bias even as unresolved wave slope sigma increased from 0.10 to 0.20. Reuse sigma to interpolate the bias from 0.4 to 1.4 and widen the existing edge fade by up to 2x. These are bounded review coefficients, not measured physical roughness or a calibrated reflection convolution. The single premultiplied object-color/coverage sample and analytic sky fallback remain unchanged; no added samples, targets, mip generation, allocations or passes. More distant or unresolved detail should be less sharp, not dimmed indiscriminately. No SSR, ray tracing or GI is claimed.

CPU witnesses cover endpoints, monotonic intermediate response, clamping, and bounded edge width. Extend the existing strict-native-WebGPU WG-05 pixel readback fixture to cover the widened fade, unchanged interior and zero exterior coverage. This tests the edge graph, not the actual mip filtering. Existing playable scene tests still exercise the actual ocean material. Exact-head test execution and screenshots are outstanding.

## Acceptance and ownership

Request matched originals at the same build configuration, camera, tick, model, weather, resolution and quality: daylight and polar night, medium/high, near and distant ice silhouettes and camera pans. Include low-quality sky-only negative control, reflection pass count, actual adapter/backend, original PNG hashes and state hashes. Assess temporal shimmer, object/sky seams, dark halos, overblur, preservation of recognizable reflected ice and aurora. Compare against pinned baseline and record actual GPU timings separately from software CI. No hardware budget is declared. Independent acceptance remains with AR-13 and relevant VPT reviewers.

The shared node fallback uses the same graph if qualified; the separate legacy WebGL2 material and alternate analytical reflection owner remain unchanged. AR-05 owns ocean simulation and AR-09 temporal reconstruction; do not extend either in this PR. No new required workflow or dependencies.
