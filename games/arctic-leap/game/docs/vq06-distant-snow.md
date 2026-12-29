# VQ-06 — distant snow and firn (increment 2)

Pinned base: `06513c1465ef077b9e0e9233d71fc799dd238315`, includes merged #418. Coordinate with #429 (floe variation), #424 (contact compression), #432 (node scenery), #437 (pack geometry), #416 (pressure imprints). No active PR changed panorama.ts at inspection. #432 converts the already painted panorama map, so both rendering paths can reuse these baked improvements without a separate shader or texture.

Previously the mountain reflectance formula added the rock noise term even at full snow coverage. The new bounded linear blend separates deposited snow and wind-compacted snow from the exposed rock. Glacier caps use a related firn reflectance approximation. Fine ledge and grain contributions fade toward their mean as the angular panorama texel footprint approaches their characteristic scale, reducing undersampling rather than attempting to render physical snow crystals kilometres away. The existing broad gullies, slope masks, lighting, haze, silhouette, geometry, texture dimensions, mipmaps, render order and seed remain intact. These are artistic diffuse reflectance proxies, not measured spectral scattering or BRDFs.

## Verification

- Exact-head GitHub Actions typecheck, unit and applicable graphics tests; existing panorama seam and glacier-arc tests remain mandatory. New tests cover monotonic detail fading, bounded snow reflectance and removal of rock noise at full snow coverage.
- Match base/candidate panorama and full game camera captures under daylight, golden hour (if available) and moonlight with identical seed, actual backend, loaded models, quality, resolution, camera and game tick. Inspect distant snow contrast, glacier cap transitions, seam, haze, camera movement and texture minification. Distinguish baked panorama evidence from close-up snow and physical GPU evidence.
- No new draw, sampler, texture, asset or resolution changes. CPU bake time and hardware frame time are unmeasured; compare matched runs. The existing panorama stores an RGBA8 map with width columns and height columns/32 before mipmaps.
- No authoritative collision/support heights or simulation changes. No exclusive engineering lease or independent artistic acceptance claimed. Fresh/wet/frozen response on actual floe/berg/pack surfaces and physical snow scattering remain separate coordinated increments.

Status: proposed implementation, exact-head CI and matched visual/performance evidence pending.

## Merge reconciliation

Reconciled main `134bfd0cfb7d29fc9688a9bd5a33dbc3a23703d5`: retain the world-kilometre mountainFaceDetail field and sunward sample (no folded/mirrored bearing), apply the shared snow detail fade to both samples using the maximum horizontal/vertical texel footprint, and retain main's seam and geological independence tests. The more conservative fade completes at two texels per characteristic feature, with ledge/grain frequencies of 24/74 per km. Snow/rock reflectance and firn cap changes remain. Exact-head tests and visual evidence required after reconciliation.
