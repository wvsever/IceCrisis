# Buildings

Houses, offices, research stations and other buildings. Keep an exact reconstruction (`exact: true`) apart from the bases that others extend, and say in `provenance` what it rests on.

- [aguilonius-headquarters.yaml](aguilonius-headquarters.yaml): the head office of Charge Rage, part `office` of AF-LANDMARK-001, drawn by the generator `terrace-office`. The [photographic review](../../../docs/aguilonius-photo-review.md#migration-to-a-definition) says which value holds which correction.
- [offices/](offices): part of AF-OFFICE-001, drawn by `office-block`. `office-block` is the base; `municipal-office`, `harbour-office` (on piles, also in red and with a workshop) and `glass-office` are designs of their own, and `town-offices` samples ten more.
- [stations/](stations): AF-STATION-002, and the five modules of AF-STATION-001. `station-module` draws the cabins, `raised-station` halls on legs (`ridge-station`, `linked-station`, `coast-station` on piers for rough rock, and six sampled in `polar-stations`), and `outpost` puts other definitions round a deck (`field-outpost`). The `site-*` files are equipment that only goes into something larger.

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
