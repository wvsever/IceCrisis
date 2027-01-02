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


## Iteration 2 — generator condition witness

The first REF request was [rejected with DAILY_REQUEST_LIMIT](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-f8eb6b29-d82e-4aa3-9c2a-0d5f3c474d21.json).
No original PNG was produced. Do not retry or bypass the daily limit.

Apply the existing profile to the fictional AF-STATION-001 generator only.
The existing item keeps its identity and opts into the maintained condition.
Its family now accepts legacy (default for existing callers), new,
maintained and aged. New is zero age; maintained is a hypothetical
12-year unit with regular upkeep; aged is a hypothetical 35-year unit
with heavier exposure and less upkeep. These are authored scenarios,
not reference-derived facts. The same seed, part name and draw calls
preserve geometry, UVs and snow. Local authored wear makes the skid more
susceptible than the painted hood. Glass light-state semantics stay intact.

The existing producer can generate all four conditions by calling the
registered generator family with the selected condition, keeping the
same seed, name, colour and running state. Compare the skid, panel edges,
exhaust, fasteners and enclosure from the existing photographic camera
route (or AFR-10's coordinated custom camera plan). Run the same cameras
and light with both CPU Cycles and software WebGPU; do not treat different
backends as a matched pair. No new asset IDs, extra catalogue variants,
base texture recipes, or renderer changes are introduced.

Regression tests exercise the actual generator for each LOD and each
condition; they check identical geometry, UVs, tint RGB, snow and indices,
determinism, ordered painted-steel severity and unchanged glass/ice/snow.
The connector session could not execute the full checkout or inspect
original candidate images; visual benefit and both renderer outputs remain
unverified.


## Iteration 3 — marine winch exposure

The stern trawler's YAML-defined pair of deck winches in AF-SHIP-001
now selects the maintained condition. The existing winch component
accepts legacy (default), new, maintained and aged; other definitions
and direct callers retain legacy behavior. The maintained example
represents a hypothetical twelve-year machine with regular maintenance,
and aged a twenty-eight-year machine with less maintenance. For each
condition, the exposed flange, skid and shaft receive a higher
salt/contact/exposure dose than the side frames and motor. No blanket
rust layer is applied to rope; the winding, packed core and rope
material remain unchanged. The existing ranked paint masks handle
localization. Base recipes remain AFR-02's responsibility.

Test at all three LODs, with matched seed, part name, placement and
dimensions. Check that the only altered chunk data are painted-steel
wear values, that equal authored wear differs across exposed and
sheltered regions, and that new/maintained/aged severity is bounded
and ordered. At LOD2 the existing winch draws only the rope; no new
geometry is added. Regress definition defaults and explicit opt-in.
The existing component schema validates the condition choices.

Original close-up screenshot evidence remains outstanding. The earlier
REF request was rejected by the daily quota, and the available
landscape/game operation is not a matched isolated winch capture.
Use the existing local CPU Cycles and software WebGPU review routes
with the same trawler revision and three condition settings. Compare
flanges, rope contact, motor casing and skid against licensed real
marine equipment photographs before tuning the artistic estimates.
The connector session did not execute the full test suite or either
renderer. No photographic improvement or physical GPU performance
is claimed.


## Iteration 4 — architectural metalwork comparison conditions

The terrace-office generator accepts reference (default), new, maintained
and aged comparison conditions. The exact Aguilonius reconstruction keeps
its authored reference finishes and its definition is not changed. The
alternative conditions are hypothetical DEV inspection inputs only, not
claims about the real building's age, drainage history or maintenance.
Their scope is restricted to painted steel, which already responds to
the ranked paint-loss and runoff masks.

Roof flashing and solar roof framing use the lower-contact roof profile.
Vent pipes, rainwater brackets, garage canopy posts and terrace edges use
the more exposed runoff profile; garage door/joints and stair strings use
a higher-contact profile. Colours, material IDs, openings, positions and
dimensions are unchanged. Nonpainted cladding, PVC rain pipes, concrete
sills, plinths, glazing and stainless railings keep their authored values.
The current runtime's dirt/runoff for many nonpainted surfaces does not
respond to the numeric wear channel; extending that response and matching
it in Cycles is a separate task, not a claimed improvement here.

For controlled comparisons resolve the same terrace-office definition
and set its ageing parameter on a separate DEV inspection candidate,
keeping the exact reference untouched. The producer's regression checks
exercise the real office plan, original default and selected roof/vent
draw paths at every LOD, compare geometry, UVs and tint RGB, and assert
ordered, bounded painted-steel severity and deterministic repeat.
No full local checkout or renderer was available in the connector session.
The earlier REF rejection is still not screenshot evidence. No new
originals or real reference photographs were inspected in this iteration.
Use matched original captures from both CPU Cycles and software WebGPU
before selecting any non-reference condition for the real landmark.


## Iteration 5 — nonpainted architectural reflectance

Both detailed/simple WebGPU and CPU Cycles material paths consume the
same authored sRGB tint; their current dirt/noise masks differ and many
nonpainted materials ignore wear alpha. Do not globally reinterpret the
legacy alpha channel. Instead, explicitly apply a bounded, low-frequency
reflectance film to selected nonpainted finishes in non-reference
terrace-office comparisons. The film attenuates linear reflectance and
encodes it back to sRGB, retaining wear alpha, material IDs, UVs,
geometry and existing localized texture masks. Clean facade coatings
receive a smaller response than porous concrete; brick lintels and
projecting courses, plinth, window sills, panel seams, garage surfaces
and pedestrian paving are independently assigned exposure profiles.
The brick field remains unchanged. New conditions leave these authored
tints intact; maintained and aged use progressively greater attenuation.
This is component-level toning, not a physically measured dirt film,
new scratch geometry or a claim of renderer-equivalent spatial masks.

The exact headquarters definition is untouched and reference mode is
unchanged. No additional GPU work, texture maps, vertex attributes or
render pipelines. Existing weathering coefficients now include facade
coatings and concrete paving. Tests cover bounded monotonic tint changes,
unchanged alpha and protected surfaces, deterministic repeat and actual
window sill geometry across LODs. A full checkout, original screenshots
and CPU Cycles/software WebGPU visual comparison remain unavailable in
this connector session; actual photorealistic benefit is not verified.


## Iteration 6 — localized contact scratch and runoff ranking

Painted steel already has welds, chips, corrosion, scuffs and runoff.
The existing ranked paint-hold map now additionally prioritizes finite,
tapered contact scratches and short gravity-directed tails. Scratch
centres, lengths, width and slope derive from fixed seeded lattice
streams; work is limited to small affected pixel patches. Scratches are
sparse and do not cross tile edges. Tails wrap vertically, stay in the
source column, and are modulated by the existing streak column field.
This is a low-cost procedural susceptibility model, not reference-derived
damage or simulated fluid transport.

Only the painted-steel paint map changes; baseColor, normal, ORM,
surface indices, four-map contract, geometry and other recipes remain
unchanged. The rank distribution preserves the area exposed at each
threshold, redistributing that wear toward localized contact damage.
Both existing CPU Cycles and software WebGPU consumers read the ranked
map. No shader, asset format, texture count or additional runtime
sampling change is required. Because painted steel is shared, its
existing assets (including office metal fittings) can show different
local paint loss even under the same authored reference wear.
No changes are made to the exact HQ definition or its finish values.

Regression checks cover sparse, bounded, seeded masks at 128/512/1024,
vertical runoff, wrapping, zero-source response, rank distribution
and prioritization, and repeatability of all four maps. Visual validation
requires close/medium/distant captures of painted steel surfaces with
matched wear settings; compare finite scratch and runoff placement with
real maintained marine/industrial steel. Full tests and original renders
have not been executed in this connector session. This is DEV only;
no photorealism or renderer parity claim is made.


## Iteration 7 — cast concrete joint deterioration

The cast concrete recipe already models formwork, tie holes, pores,
hairline cracks and water stains. Add sparse shallow spalling at the
existing panel-joint lattice, using seeded finite chips with tapered
ends and metre-based widths. The chip contributes at most 1.8 mm of
additional relief, with modest exposed aggregate colour and roughness.
The existing crack and chip sources now also feed short drainage paths;
a wrapped, softened fringe concentrates pale mineral residue at their
edges instead of adding independent white noise or blanket rust.
These are restrained artistic estimates, not measured concrete
degradation or actual defects in the Aguilonius reconstruction.

Only the shared cast concrete baseColor, normal and ORM recipes change.
The concrete-paving recipe remains separate and unchanged, as do
material IDs, paint semantics, texture count, geometry, runtime
sampling and CPU-first production. Existing cast concrete assets can
therefore exhibit different surface detail even with the reference
condition; exact office definition and authored finishes are untouched.
This is baked microdetail, not age-dependent spatial masks or collision
damage. Both renderers consume the maps but visual parity is unverified.

Tests cover joint locality, sparse and bounded masks at multiple
resolutions, seed repeatability, source-gated and periodic mineral
fringes, shallow relief and the dielectric/nonpainted map contract.
Full tests and original screenshot comparisons have not been executed
in this connector session. Compare matched close and medium views of
cast concrete walls, canopy and retaining structures in CPU Cycles
and software WebGPU before claiming photographic improvement.


## Iteration 8 — restrained brick and mortar weathering

Preserve the existing shallow mineral mortar and staggered facing-brick
layout. Add sparse tapered frost-like chips on selected brick edges,
using the existing warped brick coordinates and seeded per-brick choices.
Additional recess is at most 0.65 mm; sub-texel damage fades in the
fixture rather than widening into visibly broken bricks. Localized
dampness starts at selected mortar joints and follows the existing
downward UV convention; a wrapped softened margin represents restrained
drying/mineral residue. Roughness changes gently around the damp core,
dry edge and chipped material. No new geometry, black mortar, blanket
whitewash or physical freeze-thaw simulation.

Only shared brick baseColor, normal and ORM change. Keep the nonpainted
map contract, surface index, four-map layout, CPU-first generation,
material tint and geometry. Both existing renderers consume these maps;
no shader or additional runtime sampling change. This shared recipe can
alter reference-condition brick microdetail, including the headquarters;
its actual authored reconstruction, geometry and finishes are unchanged.
These masks are baked surface detail, not dynamically controlled by
asset age or evidence of actual damage.

Tests cover sparsity, edge and brick-face confinement, deterministic
sampling, fixture fade, source-gated periodic moisture and mineral
masks, shallow dielectric mortar, and repeatable map generation. Existing
brick tests remain in place. Full test execution and original screenshot
comparisons were not available in this connector session. Compare
matched close-ups of dark brick, mortar and exterior lintels with
licensed photographs before asserting a photographic improvement.
