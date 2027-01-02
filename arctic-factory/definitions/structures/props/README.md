# Environmental objects

Arrangements of rock, ice and plants, all parts of AF-NATURE-001. Single stones, ice blocks and trees are already data in [`items.json`](../../../producer/af_producer/structures/items.json) and stay there; the three generators of [`nature.py`](../../../producer/af_producer/structures/generators/nature.py) take the same families as components and put them together:

- `rock-arrangement`: [moraine](moraine.yaml) (four seeded), [blockfield](blockfield.yaml), [sea-stacks](sea-stacks.yaml), [waymark](waymark.yaml)
- `ice-arrangement`: [seracs](seracs.yaml) (three seeded), [brash-ice](brash-ice.yaml)
- `plant-arrangement`: [birch-grove](birch-grove.yaml) (three seeded), [old-spruces](old-spruces.yaml), [driftwood-line](driftwood-line.yaml)
- [loose-rocks](loose-rocks.yaml) is a collection for the sites of a scene

There are three because a part has one material. Place two arrangements on one spot to mix them.

A component with `stock: true` is not drawn itself; a `scatter` strews it: `count`, half-axes of the `area`, `size` from and to, `small` (above 1 most are small), `gap`, `hollow` (free middle), `turn`, `lean`, `sink`. Places are the same at every level of detail; the farthest level leaves out the smallest.

An arrangement is rigid and lies on level ground: keep it within some ten metres, and use single items where the ground is uneven.
