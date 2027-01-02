# AFR-21 — Surface imperfections and ageing, iteration 1

DEV only. Read root and factory agent instructions, the CPU-first programme,
and AFR-02's architectural material review. No artistic acceptance or release.

## Baseline and scope

Existing AF-MATERIAL-002 recipes already generate fine scratches, weld and
edge wear, concrete pores, chipped paint and runoff. The ranked paint map is
interpreted by the shared structure runtime; `_aftint.a` is numeric wear
and `_afmask` carries surface, wetness, snow and occlusion. Preserve this
contract and the base recipes owned by AFR-02. Do not introduce a competing
shader or duplicate baked masks. In particular glass alpha is interior
illumination, not ageing.

A fresh original WebGPU baseline was requested before editing:
[office terrace request](https://github.com/wvsever/IceCrisis/blob/remote-factory/requests/afr21-ageing-baseline-0102/factory-requests/rf-f8eb6b29-d82e-4aa3-9c2a-0d5f3c474d21.json).
Its target commit is a13c2ac21df96e1d50d2b3daa40b108bac4392d1; admission
and original PNG inspection are not yet established. Main advanced before
the implementation branch was pinned. Repeat on the exact candidate parent
for a strictly matched comparison. No original close-ups or reference photo
bytes were inspected in this session; no photographic improvement is claimed.

## Implementation

`WeatheringProfile` maps age, exposure, maintenance, salt and contact to
the existing wear severity. Material response coefficients are deliberately
conservative artistic estimates. Use the existing asset seed and
surface-keyed variation; there is no dependence on draw order or LOD.
The producer uses the existing PBR recipes, ranked masks and vertex layout.
Opt in for an individual component or region:

```python
from af_producer.structures.weathering import WeatheringProfile

with k.using(weathering=WeatheringProfile(
        age_years=12, exposure=.8, maintenance=.7, salt=.6)):
    k.box((0, 1, 0), (2, 2, 2), "painted-steel", wear=.3)
```

With a profile, hand-authored wear is interpreted as local susceptibility.
Without a profile every existing asset is unchanged. Set different profiles
for sheltered and exposed components rather than applying a universal rust
layer. Glass, snow, ice and foliage retain their existing channel semantics.
No new textures, assets, renderer, geometry, collision or simulation changes.
The helper is not a physical corrosion-rate model. Non-painted surfaces may
not respond to every existing runtime wear operation; verify them separately
in both renderers before adopting the profile. Driven vehicle integration is
owned by the 3D Factory; do not make it depend on this producer.

## Matched photographic review (not yet executed)

Use existing scene review and capture routes; do not add another capture
pipeline. Coordinate fixed close/medium/distant cameras with AFR-10,
buildings with AFR-04, automotive with AFR-13, ships with AFR-14.
Compare a new, maintained and naturally aged candidate on identical
geometry, material IDs, seed, camera, lighting and backend. Inspect original
full-resolution images for localized wear around seams, contact points and
runoff paths; check scratches, paint, dents, concrete, salt, rust and dirt
without exaggeration. Use licensed reference photographs with provenance;
do not infer exact damage on the real office without evidence. Use the
existing CPU Cycles and software WebGPU routes separately. Keep full capture
sets outside Git and retain hashes. The REF allowlist currently offers
office terrace but not a general close-up material matrix; extend existing
fixed cameras in coordination with AFR-10.

Regression: from `arctic-factory/producer`, run
`python -m unittest af_producer.tests.test_weathering` and the existing
structure suite. These tests are submitted, not run in this connector
session. The session lacks a local repository checkout and Blender.
Do not merge on a claim of local checks or photographic validation.
