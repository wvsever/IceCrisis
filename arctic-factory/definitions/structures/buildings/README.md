# Buildings

Houses, offices, research stations and other buildings. Keep an exact reconstruction (`exact: true`) apart from the bases that others extend, and say in `provenance` what it rests on.

- [aguilonius-headquarters.yaml](aguilonius-headquarters.yaml): the head office of Charge Rage, part `office` of AF-LANDMARK-001, drawn by the generator `terrace-office`. The [photographic review](../../../docs/aguilonius-photo-review.md#migration-to-a-definition) says which value holds which correction.
- [offices/](offices): part of AF-OFFICE-001, drawn by `office-block`. `office-block` is the base; `municipal-office`, `harbour-office` (on piles, also in red and with a workshop) `glass-office`, `mansard-office`, `stacked-office`, `barrel-office`, `mosaic-office` and `hip-office` are designs of their own. `town-offices` samples ten more and `new-town-offices` seventeen in many shapes and colours.
- [stations/](stations): AF-STATION-002, and the five modules of AF-STATION-001. `station-module` draws the cabins, `raised-station` halls on legs (`ridge-station`, `linked-station`, `coast-station` on piers for rough rock, and six sampled in `polar-stations`), `round-hut` domes and globes, smooth or folded, and `outpost` puts other definitions round a deck (`field-outpost`). `tube-station` and `ski-station` are halls with other ends and legs, and `field-camp` samples thirteen huts, cabins and hulls. The `site-*` files are equipment that only goes into something larger.

To make another office, extend one of these and change what differs. The wall components place themselves: `windows` and `glazing` divide the wall, and leave out what a wing, a door or an entrance hides.

```yaml
schemaVersion: 1
id: customs-office
extends: harbour-office
title: Customs office
parameters: {width: 22.0, roof: {form: gable, pitch: 12}}
materials: {facade: boards-yellow}
changes:
  set: {entrance: {x: 3.0}}
```

### What gives offices and stations their shape and colour

| Attribute | Values |
|---|---|
| `roof.form` | `flat`, `gable`, `mono` (3 to 22 degrees), `gambrel`, `hip`, `mansard`, `barrel`; with `pitch`, `height`, `ridge`, `overhang`, `cover` (`smooth`, `seamed`) |
| `cladding` | `panels`, `smooth`, `battens`, `planks`, `cassettes`, `staggered` |
| `upperFrom`, `band` | The storey from which the walls take the colour `upper`, and a stripe at each floor |
| Wings | `raise` lifts a wing off the ground on columns; each has its own roof and `finish` |
| On walls | `windows` (`shape: round`, `surround`, `shutters`), `band`, `mosaic`, `balcony`, `bay`, `sunshade`, `louvres`, `accent`, `fins`, `sign` |
| On roofs | `chimney`, `skylight`, `flagpole`, `lantern`, `dome`, `antenna-mast`, `solar-rack`, `air-handler`, `vent-stack` |
| Raised halls | `round`, `nose`, `taper`, and `leg.style`: `piston`, `columns`, `v`, `skis` |
| Cabins | `corner`, `windowShape`, `stripe`, `porch`, `skids`, `solar` |
| Round huts | `radius`, `squash`, `tuck`, `facets`, `sides`, `legs`, `windows`, `stripe`, `porch`, `hatch` |
| Colour slots | `facade`, `upper`, `gable`, `trim`, `windows`, `frame`, `shutters`, `door`, `accent`, `roof`, `foundation`; cabins and huts use `shell`, `accent` and, for cabins, `ends` |

`shape`, `look` and [palettes](../../palettes) work here as for every structure. `python -m af_producer.structures.definitions generators office-block` prints every setting with its limits.

## Houses

`houses/` holds wooden houses of Greenland and Norway for the generator `house`. Its module, `producer/af_producer/structures/generators/house.py`, explains sides, places and what is derived; `python -m af_producer.structures.definitions generators house` prints every setting.

| Files | What they are |
|---|---|
| `greenland-small-*`, `greenland-large`, `norway-farmhouse`, `norway-rorbu` | The houses of `AF-HOUSE-001`, exact. Scenes use them by part name. |
| `greenland-house`, `norwegian-house`, `norwegian-rorbu` | Bases with places relative to the walls, and their named `variations`. |
| `norwegian-log-house`, `norwegian-swiss-villa`, `norwegian-gambrel-house`, `norwegian-hipped-house`, `norwegian-cabin`, `greenland-colonial-house`, `greenland-gambrel-house` | More bases, each with a shape of its own. |
| The same names in the plural, `greenland-settlement-houses`, `norwegian-village-houses`, `norwegian-rorbuer` | Seeded variants of the bases. |
| `greenland-settlement`, `norwegian-village` | Collections of all of these for a site in a scene. |

For a new house extend a base: change `parameters` and `materials`, and use `changes` for porches, dormers, sheds and verandas. Say `at`, or `door` with `offset`, where a thing should move along with the size, and `x` only where a place is measured. Leave out snow, drifts, paths and icicles unless they were observed: they follow from wind, roof and stairs. Paints, roofs and foundations are named in `../../finishes/house-paints.yaml`.

What makes houses differ, besides size, pitch and the components:

| Field | Values |
|---|---|
| `parameters.roof.form` | `gable`, `gambrel` (with `lowerPitch` and `breakAt`), `hip` (ridge along the longer side) |
| `parameters.roof.cover` | `felt`, `slate`, `tiles`, `turf`; the finish of `roof` must suit it, and a corrugated finish makes a sheet roof |
| `parameters.cladding`, `gableCladding` | `horizontal`, `vertical`, `logs`; also for an annex |
| `parameters.casing`, `cornerBoards` | `plain`, `slim`, `crowned`; width of the corner boards, 0 for none |
| `parameters.gableOrnament` | `none`, `finial`, `truss`, `carved` |
| `arch`, `shutters` of a window; component `balcony` | Height of the arch, shutters or not; a balcony on a wall |
| `materials` | `facade`, `upper` (above the band), `gable`, `trim`, `windows` (casings), `shutters`, `door`, `roof`, `foundation`. `upper` and `gable` follow the facade, `windows` the trim and `shutters` the door until they are given |
| `shape`, `look` | Of every family: see [Shape and look](../../../docs/structure-definitions.md) |

For colours that go together take a palette: `materials: {palette: coast-house-schemes}` in the `fields` of a seeded family, or `settlement-schemes` or `swiss-style-schemes`. Look at a contact sheet after a change: every draw depends on the seed and the path of its field.
