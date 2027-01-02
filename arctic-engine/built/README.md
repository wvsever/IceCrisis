# built

What people built on an Arctic shore, made in code. Used by Ice Race and Arctic Rescue.

- [`weathered.ts`](weathered.ts): surfaces worn by weather, from painted boards to concrete, and the marks on a part that they need.
- [`kit.ts`](kit.ts): parts such as boxes, rods, ropes and letters, sorted by what they are made of, and `Yard`, which draws them in few calls. It has no ice of its own: a game with frozen spray or icicles hands that material to `Yard.build`.
- [`houses.ts`](houses.ts): wooden houses, a church and boathouses.
- [`gear.ts`](gear.ts): `SHORE`, what stands around houses: a mast, a rack for fish, a skiff, crates, a flag and a snowmobile. Quays, jetties and ships stay in Ice Race, the only game that has them.

**Still to do:** `kit.ts` keeps its materials for the first noise picture it gets.

## PRG-12: architectural surface weather (DEV)

The existing weathered TSL material now accepts independent wetness and frost cover
in [weathered.ts](weathered.ts). Dry defaults retain the previous material look;
`setSurfaceWeather(material, { wetness, frost })` changes the per-material values
without rebuilding nodes or allocating textures. Existing noise and orientation
drive localized film/frost, with snow taking precedence. This is a visual approximation,
not a thermodynamic simulation or physical water layer. Roofs use a small illustrative
DEV amount in the existing house material; it is not a calibrated climate recipe.
No gameplay or collision state changes. WebGL 2 uses the same TSL arithmetic where
the existing material is supported.

Arctic Factory remains the producer of structure models, texture sets, and surface
recipes. Its runtime already implements indexed surface arrays, PBR map packing,
window parallax and weathering; do not generate another catalogue or texture set here.
Moving its runtime structure material into this module requires a real second
consumer and preserving the existing loader and revision contracts. Coordinate
indirect lighting with PRG-03, reflection/shadows with PRG-04, visibility with
PRG-02 and asset residency with PRG-11 through caller-owned inputs, not imports
between scene modules.

Still open: Factory texture-array material integration for games, consistent
window/interior optics and lighting, decals, icicle geometry, interior visibility,
ship-specific optical detail and actual matched native-WebGPU photographs.
The source changes and unit tests in this increment are not photographic evidence.

## PRG-12.02: shared dielectric glazing (DEV)

[glazing.ts](glazing.ts) replaces the two former window material implementations in
houses and the modular construction kit. It preserves baked interior colour,
curtains and lamp markings for houses and the dark backing for kit windows.
Both are opaque, depth-writing dielectric proxies with IOR 1.5, zero metalness
and a second approximate reflection lobe (clearcoat). The existing shared
Schlick function attenuates the interior contribution with viewing angle,
using an incoherent four-interface approximation. It does not claim exact
multi-layer Fresnel reflection, glass thickness, refraction, real indoor
illumination or transmission of visible scene geometry.

Existing environments and lighting provide reflections; no new renderer, light
system or asset producer is introduced. No additional draw pass, textures,
collisions or geometry are required. The same node material is used in the
WebGL 2 compatibility path; actual backend compilation and matched photographs
remain to be checked.

The Factory window renderer already uses its own authored pane dimensions and
parallax room information. Those attributes are not supplied by the procedural
house/kit meshes. Do not copy its shader or pretend the existing meshes support
that data. Moving the texture-array renderer requires an actual consumer of its
validated structure packages and compatible caller-owned snow, mask and finish
inputs. Retain the existing Factory loader and provenance checks.

## PRG-12.03: verified Factory structure lighting

The existing isolated development landscape adapter already consumes Factory
surface arrays and authored architectural geometry. The game-side landscape
contract now exposes explicit window-luminance conversion and structure shadow
casting. The on-foot client and rally consumer request both. The adapter reports
the number of structure meshes, instances and shadow casters; a scene with no
structures correctly reports zero. The initial light conversion follows the
existing scenery preview, not a calibrated exposure model. No change to
ordinary builds or authoritative gameplay.

This is integration of the existing renderer, not its relocation: the Factory
runtime still owns package loading and shared material inputs. Moving the shader
requires coordinating staged adapter packaging and engine dependency boundaries.
A verified structure-bearing game package and matched rendered views remain
necessary to demonstrate the visual outcome.
