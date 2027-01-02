# creatures
What makes an animal look alive on top of the clips of its model, and the shape of its coat. Only for drawing: where an animal is and what it does is decided by the rules of the game.

| File | What it is |
|---|---|
| `bear.ts` | `BearView`: a bear drawn from the state of a `Walker`: its clips, `Mover` and `Coat`. Last Bear Standing and Arctic Rescue use it |
| `mover.ts` | `Mover`: all of the movement below in the right order, for a game that does not need to order it itself |
| `clips.ts` | `ClipBlender` plays clips at chosen times and weights. The game says which, so nothing drifts out of step |
| `springs.ts` | Belly, hams, tail, ears and head lag behind and swing |
| `turning.ts` | A turn goes through the body: the head first, a bent spine, the hindquarters after it, and a lean at speed. `BearView` uses it |
| `paw-level.ts` | Bends each leg so that its paw follows uneven snow |
| `ground.ts` | `groundAt`: how high the drawn snow lies at a place, for the paws. Fast enough to ask for every paw in every picture |
| `look.ts` | Turns neck and head towards something |
| `reach.ts` | Brings a paw to a place: a steering wheel, a tool, a table |
| `scarf.ts` | A knitted scarf that fits the neck of any bear |
| `ears.ts`, `breathing.ts` | Small life at rest: an ear that flicks, the belly after a run |
| `shake.ts` | A wet animal shakes the water out of its coat, once, when it stands still. Holds `ears.ts` and `breathing.ts` |
| `body.ts` | The drawn body as rounded limbs, for things that must go round it |
| `skeletons.ts` | One skeleton for all surfaces of an animal |
| `coat.ts` | `Coat`: layers of hair whose number follows from the size of the bear on the screen, with water and snow in it. Within `SIMULATED.reach` metres the watched bears, `SIMULATED.most` at once, wear the locks of `simulated-fur.ts` instead. The game waits for `coatReady` before the first coat, calls `comb` before each picture and sets `FUR.on` on WebGPU. Where single hairs are smaller than a point of the picture, the layers show the tufts that the hairs stand in, drawn out along the lie of the hair, and an even coat only further off. Used by Arctic Leap, Ice Race and the two games on foot. Last Ice retains its painted coat (GM-03); Bear Left Rally has no animal coat. All bears of a model share one set of materials |
| `simulated-fur.ts` | Thousands of locks that swing in one compute pass, only on WebGPU. Ice Race uses it. Room for eight bears of 41 bones |
| `fur-base.ts` | Simpler skins for the layers of hair, which keep the lie and height of the hair |
| `lean.ts` | How much hair lies down where long hair meets the short hair of a paw, so that its layers don't fold over themselves |
| `fur.ts` | `Fur`: layers of hair over the skin, with loose locks, in one shading. Fewer layers from afar |
| `fur-node.ts`, `fur-inputs.ts` | The hair of `Fur` in TSL, and the values it reads. `nodeHair()` makes one |
| `fiber-optics.ts` | How a hair passes on light around its axis |
| `strands.ts`, `locks.ts` | The repeating cube of hair, and how each loose lock lies in the coat |
| `fur-weather.ts`, `fur-motion.ts` | What water, snow and wind do to the coat, step by step with the rules. They only read them |

`bear.ts` and `coat.ts` came from the games on foot, `simulated-fur.ts` from Ice Race, the rest from Arctic Leap, which had the fullest set. They behave as they did there. Two things are now passed in: the speeds that the clips were made for (`Pace`) and what the animal is doing (`Doing`). `fur-base.ts` and `mover.ts` are used by Last Bear Standing and Arctic Rescue.

`Fur` gets its hair from the game: `nodeHair` for `WebGPURenderer`, on both of its backends. Only the review views of the bear in Arctic Leap still draw it; the game itself wears `Coat`. The strands on the graphics card (`strand-*.ts`, `fur-motion-compute.ts`) stay there too until a game shows them to players.

`simulated-fur.ts` keeps its buffers and places for eight bears for the whole page, so for one renderer. `coat.ts` keeps one thing for the whole page: `weather`: the storm, set by the game, and the light that the snow sends up. That light follows the hour (`NOW.cover`), unless a game with a light of its own sets it, as Arctic Leap does. It waits for the simplifier of three.js when it is loaded.

Known limits: `fur-weather.ts` takes 1.85 m/s as a full run and steps of 1/60 s. `Fur` finds loose locks and eyes by the material names `bear-fur` and `bear-eye`.

## Order in one picture
`Mover` does this: `pose()` is steps 1 and 2, `settle()` is step 4. `look.ts` is not in it, as only the game knows what is worth a look.

1. `release()` of every layer. It puts back the pose that the clips gave.
2. The clips, with `ClipBlender.show`.
3. The place of the model.
4. `apply()`: shake, look, turning, springs, paws.

A step that is left out adds up from picture to picture, because the mixer skips joints whose value did not change.

## Which skeletons
Joints are found by the names in the [rig contract](../../games/arctic-leap/docs/pb-06-rig-interface.md), with or without the dot that the loader leaves out. A joint that a model lacks is skipped, so a simpler animal gets fewer effects and no error. Measures are those of a bear 1 m long at scale 1. `Mover` reads the scale of the model, so a larger bear moves alike.

## Which coat
The same bear in the same light, drawn at 2, 8 and 25 m, dry and wet, with WebGPU in software on 31 December 2026:

| Coat | Near (2 to 4 m) | Far (from 8 m) |
|---|---|---|
| Layers of `coat.ts` | Soft, but smooth like paint | **Kept.** Calm and white; fewest triangles |
| Simulated locks of `simulated-fur.ts` | **Kept.** Single locks that swing, a real outline | Speckled |
| Layers of `fur.ts`, from Arctic Leap | Much like `coat.ts` | Much like `coat.ts`, with more triangles |
| Strands of Arctic Leap ([#897](https://github.com/wvsever/IceCrisis/issues/897)) | Not drawn here. In their own test 2,048 unlit strands changed 57 of 307,200 pixels | - |

The strands are not worth repairing: the simulated locks do the same with 51,200 lit locks, and players see them already. Arctic Leap, Ice Race and the two games on foot use `Coat` or its locks. Last Ice retains its own coat; Bear Left Rally has no animal coat. `fur.ts` goes when the review views of the bear in Arctic Leap can show `Coat`.

Speed on a real graphics card is not measured yet, also not with eight bears.

### PRG-08 first DEV increment

The gameplay-active simulated locks reuse the AR-04 radial fibre response, now
with deterministic guard/underfur proxy populations, a packed class/coverage
byte, footprint-dependent angular averaging, bounded direct-lobe reserve and
axial ribbon-width fade. The existing GPU pose/compute pass, draw budgets,
shell/card fallback and source assets are unchanged. These remain multi-fibre
lock ribbons, not individual physical hair strands. The separate AR-02
fine-strand diagnostic is still not wired into gameplay; do not describe it as
activated. The existing coat still assumes a bear-compatible rig and shared
model; multi-species authored-groom and resource ownership work is outstanding.

Verification target: exact-revision native WebGPU gameplay and Frost face,
neck, flank, paw and backlit silhouette captures, including dry/wet and the
near-lock to shell/card boundary. Compare matching camera, model, light and
weather, inspect original PNGs, and report hardware timing separately. This
increment does not establish visual improvement, full self-shadowing, seamless
LOD or production acceptance without those observations.

### PRG-09.02: cosmetic body contact (DEV)

The active GPU locks constrain the quadratic centreline against the existing animated
`BearBody` capsule proxies in root-local metres, after the pose is prepared. A
supporting plane bounds the complete control hull by scaling the lock's loft; the
root, spring history and gameplay state are unchanged. Capsules containing or within
2 mm (at model scale) of a root are deliberately ignored, because these proxies
include the coat and do not describe the exact skin. The constraint does not solve
ribbon width, self-collision, mesh collision or a multi-segment PBD guide. Set
`FUR.contact = false` for a matched diagnostic comparison. Models without the
recognized torso joint keep the existing behavior; WebGL 2 is unchanged.

The pass reuses the existing GPU submission and uploads at most 17 pairs of vec4
capsule records per animal (4,352 logical uniform bytes for eight slots, excluding
renderer internals); no per-lock CPU allocation, new storage buffer or readback.
The cost of 17 capsule tests per active lock and the actual visual effect must be
measured on a real GPU, with dry/wet run, swim and climb poses. CPU tests cover
clearance, embedded roots, sphere end caps and the control hull. PRG-08 owns the
authored groom; wet-clump cohesion is a separate follow-up.

### PRG-09.03: wet response (DEV)

The active lock pass now derives a bounded extra tip-attraction vector from
the existing deterministic clump centres and authored cohesion channel.
It preserves the dry groom, packs the correction in one signed-normalized
32-bit record per groom root (204,800 bytes for 51,200 roots), transports it
through the existing bone blend and applies it in proportion to the local
wetness before the existing outward and capsule constraints. Clump centres
and roots with zero authored cohesion have no extra attraction. This is
rest-target cohesion, not pairwise fluid or inter-strand collision; it adds
no dispatch, per-animal storage or cross-thread writable-state dependency.

The spring transition uses the local wetness: at full wetness the damped
oscillation rate is 72% of dry and the decay rate changes from 5 to 8 per
second. The analytic transition is exact for fixed goal and moisture
during the interval; drying returns continuously to the dry coefficients.
No measured fibre stiffness is claimed. The WebGL 2 shell fallback and
the existing authoritative wetness history are unchanged.

Unit witnesses cover the dry baseline, zero elapsed time, step composition,
fixed-moisture dissipation and bounded cohesion. Actual native compilation,
matched wet/emergence/drying captures and physical GPU cost remain to be
verified. Water shedding particles and shake-driven droplet emission remain
separate integration work with the effects owner.

### PRG-08.03: instanced child fibres (DEV)

The native gameplay lock renderer now draws three separate tapered ribbon
fibres per posed guide for the primary animal at close range (enter below
2.5 m, leave at 3.2 m). This is a bounded child-fibre approximation, not
independently skinned or simulated anatomical roots. Each child has a stable
signed offset in the posed guide frame and slightly different length; wetness
reduces separation and compressed loft bounds it. The original central ribbon
remains the only geometry outside the close band. Set `FUR.fine = false` for
an A/B comparison. Hysteresis prevents rapid switching, not a seamless blend.

`guide-fibres.ts` replaces duplicated indexed ribbon topology with instanced
geometry and explicit stable guide IDs. The primary draw can submit 153,600
ribbon proxies (768,000 triangles) from 51,200 GPU guides, compared to 256,000
triangles at one ribbon per guide. No extra guide compute dispatch or posed
storage buffer. The explicit instanced guide ID stream is 204,800 logical bytes
for the primary animal; actual renderer memory and frame times are unmeasured.
No claim of photorealism, exact child collision, pixel coverage, native shader
qualification or hardware performance until matching real captures are inspected.
