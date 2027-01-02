# Environmental objects

Arrangements of rock, ice and plants, all parts of AF-NATURE-001. Single stones, ice blocks and trees are already data in [`items.json`](../../../producer/af_producer/structures/items.json) and stay there; the four generators of [`nature.py`](../../../producer/af_producer/structures/generators/nature.py) take the same families as components and put them together:

- `rock-arrangement`: [moraine](moraine.yaml) (six seeded), [blockfield](blockfield.yaml), [sea-stacks](sea-stacks.yaml), [waymark](waymark.yaml)
- `ice-arrangement`: [seracs](seracs.yaml) (three seeded), [brash-ice](brash-ice.yaml), [drift-ice](drift-ice.yaml) (five seeded)
- `plant-arrangement`: [birch-grove](birch-grove.yaml) (three seeded), [autumn-birches](autumn-birches.yaml) with a summer variation, [old-spruces](old-spruces.yaml), [driftwood-line](driftwood-line.yaml)
- `mixed-arrangement`, rocks and plants together: [coloured-stones](coloured-stones.yaml), [foreign-stones](foreign-stones.yaml) (eight seeded), [tundra](tundra.yaml) in autumn, in flower and in winter
- [loose-rocks](loose-rocks.yaml) is a collection for the sites of a scene

The first three have the material of the landscape, which brings its own snow and lichen but no colour. `mixed-arrangement` is drawn in the material of structures: `stone` is then any colour, for all or for one rock, and `lichen` a colour and a share. A palette of stones is [`stone-colours`](../../palettes/stone-colours.yaml).

## Shapes and colours

| Component | Options |
| --- | --- |
| `boulder` | `shape`: `broken`, `worn`, `slab`, `tall`, `pillar`, `pyramid`, `table`, `split`, `stepped`; `faces`, `ledges`, `high`, `deep`, `rough` |
| `sea-stack` | `lean`, `taper`, `undercut`, `layers`, `depth` |
| `ice-block` | `shape`: `broken`, `cut`, `slab`, `wedge`, `tower`, `worn`, `table`; `faces`, `high`, `deep`, and `clear` from white to deep blue |
| `conifer` | `needles`: `spruce`, `blue`, `pale`, `olive`, `larch`; `load` of snow, `spread`, `drifted` |
| `bare-tree` | `leaves`: `none`, `green`, `spring`, `yellow`, `orange`, `red`, `brown`; `full`, `bark`, `stems`, `form` |
| `shrub` | `leaves`, `full`, `twigs`, `berries`, `fruit`, `drifted` |
| `grass` | `colour`, `heads` (`seed`, `cotton`, `flowers`), `flower`, `drifted` |
| `log`, `driftwood` | `bark`, `wood` |

These are options of the families, so [`items.json`](../../../producer/af_producer/structures/items.json) takes them too. Set `part: {snow: 0}` for summer. `shape` and `look` work on the whole arrangement.

A component with `stock: true` is not drawn itself; a `scatter` strews it: `count`, half-axes of the `area`, `size` from and to, `small` (above 1 most are small), `gap`, `hollow` (free middle), `turn`, `lean`, `sink`. Places are the same at every level of detail; the farthest level leaves out the smallest.

An arrangement is rigid and lies on level ground: keep it within some ten metres, and use single items where the ground is uneven.
