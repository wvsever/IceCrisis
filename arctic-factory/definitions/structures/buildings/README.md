# Buildings

Houses, offices, research stations and other buildings. Keep an exact reconstruction (`exact: true`) apart from the bases that others extend, and say in `provenance` what it rests on.

- [aguilonius-headquarters.yaml](aguilonius-headquarters.yaml): the head office of Charge Rage, part `office` of AF-LANDMARK-001, drawn by the generator `terrace-office`. The [photographic review](../../../docs/aguilonius-photo-review.md#migration-to-a-definition) says which value holds which correction.
- [offices/](offices): part of AF-OFFICE-001, drawn by `office-block`. `office-block` is the base; `municipal-office`, `harbour-office` (on piles, also in red and with a workshop) and `glass-office` are designs of their own, and `town-offices` samples ten more.
- [stations/](stations): AF-STATION-002, and the five modules of AF-STATION-001. `station-module` draws the cabins, `raised-station` halls on legs (`ridge-station`, `linked-station`, and six sampled in `polar-stations`), and `outpost` puts other definitions round a deck (`field-outpost`). The `site-*` files are equipment that only goes into something larger.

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
