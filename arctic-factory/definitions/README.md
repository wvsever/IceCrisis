# Declarative definitions

YAML says what a structure looks like, Python how it is built. Every `.yaml` file below this folder is read by [`definitions.py`](../producer/af_producer/structures/definitions.py); the folder a file is in means nothing, its `id` does. The [specification](../docs/structure-definitions.md) has the rules, [`structure-definition.schema.json`](structure-definition.schema.json) the frame of a file. What `parameters`, `materials` and `components` may hold is declared by the generator. Run from `producer/`, with the Python of [`setup_cloud.sh`](../setup_cloud.sh):

```
python -m af_producer.structures.definitions generators [NAME]     # what there is to set, as JSON Schema
python -m af_producer.structures.definitions check                 # resolve everything
python -m af_producer.structures.definitions list [--asset AF-HOUSE-001]
python -m af_producer.structures.definitions show ID               # one design with all its values
python -m af_producer.structures.definitions dependents ID-OR-FILE # the parts that a base, style, assembly or finish goes into
python ../scenes/preview_structures.py --out DIR --part PART_NAME  # pictures
```

To get variety, give a definition `variants` and let its fields draw from [`palettes/`](palettes/):

| Palette | For the field | Holds |
| --- | --- | --- |
| `nordic-facades` | `materials.facade`, or another wooden wall | 19 paints, the common ones more often |
| `nordic-schemes` | `materials` | 14 sets of wall, trim, door, roof and foundation for wooden buildings |
| `coast-house-schemes`, `settlement-schemes`, `swiss-style-schemes` | `materials` | 20, 15 and 10 sets of wall, gable, trim, casings and door for houses; two-tone ones among them |
| `facade-schemes`, `industrial-schemes` | `materials` | Sets for offices, stations and halls; sheet, panel and brick |
| `bridge-schemes` | `materials` | Beams, railings, pylons and what hangs over the road |
| `bridge-steel`, `tank-colours`, `container-colours` | One slot or finish | Paint of steel, tanks and containers |
| `ship-liveries`, `wooden-boats` | `materials` | Steel ships, and small boats of painted timber |
| `stone-colours` | `parameters.stone` of a `mixed-arrangement` | Granite, gneiss, basalt and others |
| `weathered-looks` | `look` | From newly painted to long neglected |

`shape` and `look` change the form and the colours of anything; [the specification](../docs/structure-definitions.md#shape-and-look) lists them. [`varied-town.yaml`](structures/buildings/varied-town.yaml) is an example of all this.

Keep generated meshes, textures, screenshots and caches outside this folder.
