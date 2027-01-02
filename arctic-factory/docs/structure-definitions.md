# Declarative structure definitions

Python says **how** a structure is built: algorithms, components, meshes, UVs, levels of detail, snow and weathering. YAML says **what** it looks like: dimensions, layout, openings, materials, finishes and controlled variation. A new variation of a supported kind needs YAML only.

```
definitions/**/*.yaml
  -> strict reading        producer/af_producer/yaml_safe.py
  -> schema                definitions/structure-definition.schema.json
  -> inheritance, styles, variants, groups, finishes, checks
                           producer/af_producer/structures/definitions.py
  -> Design                producer/af_producer/structures/design.py
  -> generator             producer/af_producer/structures/generators/
  -> Part -> Kit -> levels of detail, cache, GLB, metadata, scene composer, as for every other part
```

Games never see YAML. There is no second factory, catalogue or renderer: a design becomes an ordinary `Part` of a catalogued asset. Parts that no definition describes yet stay in Python or `items.json`, and no part may have two sources.

The commands are in [definitions/README.md](../definitions/README.md), worked examples in [`test_definitions.py`](../producer/af_producer/tests/test_definitions.py), what is migrated and what is not in the [programme](structure-definitions-programme.md).

## A definition

```yaml
schemaVersion: 1
id: station-living-quarters          # stable; the file name and folder mean nothing
title: Living quarters
extends: station-module              # or generator: NAME
part: {asset: AF-STATION-002}        # name: defaults to the id with _ for -
parameters: {length: 16.0, windows: 6}
variations:                          # named: station-living-quarters-low
  low:
    title: Living quarters near the ground
    parameters: {legs: 0.6, colour: green}
```

| Field | Meaning |
| --- | --- |
| `generator`, `extends` | The Python that draws it, or the one definition it starts from, which then decides the generator |
| `abstract: true` | Only a base; no part is made |
| `exact: true` | An exact reconstruction. Neither it nor what extends it may have `variants` |
| `part` | `asset`, `name`, and if it differs from the generator: `kind` (land, water), `snow`, `rests`, `dry`. The name is never inherited, because it seeds `Kit.rand` |
| `style` | ID of a `kind: style` file: a look for one generator, with `parameters`, `materials` and `changes` |
| `parameters`, `materials` | What the generator declares; `definitions generators NAME` prints it |
| `components`, `changes` | See below |
| `variations`, `variants` | Named and seeded ones, see below |
| `provenance` | `source` (original-design, licensed-reference, owner-photographs), `references`, `measured`, `estimated`, `notes`. Do not invent surveyed accuracy |

Metres, degrees, +Y up, the front faces -Z, the ground or the sea at Y = 0.

**YAML is read strictly.** Refused with file and line: tags, anchors, aliases, merge keys, duplicate keys, empty values, several documents, NaN, `010` and `0x10`, more than 256 KB or 16 levels. `no`, `on` and dates are text. Unknown fields are refused everywhere.

## Who wins

Defaults of the generator, then for each definition from the base down its style and then its own values, then the sampled fields of a variant. Mappings merge key by key. Numbers, names and lists are replaced whole. An optional group is switched off with `false`.

A list of `components` in a child replaces the inherited one. To edit it instead, in this order:

```yaml
changes:
  remove: [lamp]
  set: {front-door: {width: 1.0}}            # merged into it; id and type cannot change
  add: [{id: side-door, type: door, host: right, after: front-door}]
```

## Components

Each has an `id`, a `type` of the generator, and may have a `host`, a `position` `[x, y, z]`, a `rotation` `{yaw, pitch, roll}`, `present: false`, and `repeat: {count, step}`, which makes `ID-1`, `ID-2` and so on. Everything else is declared by its type. The order is the drawing order. A host is a name that the generator declares, another component, or a place on one, such as `main.front`.

Two types are always there:

- `group`, with its own `components` or the ID of a `kind: assembly` file: moved and turned together. The IDs become `GROUP.ID`.
- `structure`, with `definition: ID`: another whole design, drawn by its own generator.

## Materials

A material is a surface of [`surfaces.py`](../producer/af_producer/structures/surfaces.py) with a tint and wear; shaders and textures are those of AF-MATERIAL-002. A slot takes the name of a finish, or a mapping of `finish`, `surface`, `tint` (a name of `PALETTE` or sRGB from 0 to 1) and `wear` that changes the default of the slot. Named finishes are in files with `kind: finishes`. A component setting of type `Material` also takes the name of a slot.

## Variants and collections

```yaml
variants:
  count: 40
  seed: 2027
  fields:
    parameters.width: {min: 6, max: 12}              # to the millimetre, or with step
    parameters.floors: {choices: [1, 2], weights: [3, 1]}
    materials.facade: {choices: [painted-wood-red, painted-wood-blue]}
    materials.facade.wear: {min: 0.1, max: 0.5}
    components.porch.present: {choices: [true, false]}
    components.lamp.position.0: {min: -2, max: 2}
    style: {choices: [fishing, farm]}
```

makes `ID-001` to `ID-040` instead of `ID`. Each number depends only on the seed, the definition, the field and the index, so another field or a higher count changes no variant that exists. Every variant passes all checks; values that do not fit together are drawn again, at most 50 times.

A `kind: collection` names a set: `members` are definitions, or definitions with `variants` of their own. A scene layout fills sites with a collection, or with a definition that has variants:

```json
"collections": [{"id": "row", "collection": "station-row", "seed": 1, "y": "ground", "sites": [{"x": 0, "z": 0, "yawDegrees": 90}]}]
```

They become placements `row-01` and so on. No member comes back before all were placed.

## A generator

One module in [`generators/`](../producer/af_producer/structures/generators/) for a family; it is found by itself. [`design.py`](../producer/af_producer/structures/design.py) has the decorators `generator` and `component`, and the fields `Number`, `Whole`, `Flag`, `Choice`, `Text`, `Colour`, `Material`, `List`, `Point` and `Group`. A `Number` always arrives as a float and a `Whole` as an int. `check(parameters, components, materials)` yields a sentence for whatever does not fit together. `place` draws components with the functions of their types. Every family of `items.json` is a generator as well: `boulder` is `family-boulder`.

- **To migrate a part:** put `Defined("name")` in `PARTS` in its place, or `"name": {"defined": true}` in `items.json`. Name, order and chance stay, so the GLB can stay identical byte for byte. Compare pictures or hashes before and after, and keep later improvements apart.
- **To read the numbers of a definition elsewhere:** `importlib.import_module(f"{__package__}.definitions").resolve("ID")` inside the function that needs them, and name the ID in `Part(reads=...)`. An ordinary import would tie every part of the module to the loader and make a circle.
- **To look different with the same YAML:** raise the `version` of the generator if the change is meant to be visible in the provenance.
- **For a new asset:** add its ID to `DEFINED` in `assets.py` and in `compose.py`, and to the [catalogue](../contracts/catalogue.json). A scene loads whole assets, unless its layout names them in `structures.onlyPlaced`: then it holds only the parts it places. A large collection still gets an asset of its own.

## What is built again

A part from a definition is cached by its resolved design and the code of its generator. A comment, another order of keys or another house changes nothing; a base, style, assembly or finish changes exactly the parts it goes into, which `definitions dependents` lists. The metadata of a part names its definition, generator version, digest and the hash of every file it came from.

A design is resolved once and drawn for every level of detail, so openings, dimensions and hosts are the same in each. `definitions check --levels` compares weight and outline of the levels.

## Limits

- Single inheritance, at most 7 bases; 200 variants in a set; 2000 components in a design.
- Groups turn about the vertical only.
- `hosts` says where a component belongs; whether it fits there is for the `check` of the generator.

Required production runs on CPU-only Linux. Native WebGPU remains the default of the games. Nothing here approves or releases an asset.
