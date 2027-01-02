# Declarative structure definitions

Status: implementation direction, 2 January 2027. The existing Python Kit, Part, families, items.json, GLB producers and scene contracts remain operational. YAML support described here is not implemented by this documentation change.

## Responsibility boundary

Python owns **how** to build geometry: algorithms, reusable architectural and mechanical components, meshes, UVs, material binding, LODs, snow and weathering. YAML owns **what** is built: dimensions, component layout, proportions, openings, material references, finishes, fittings and controlled variation. Keep complex algorithms in Python; do not encode executable geometry scripts in YAML. Extend the existing Kit and family registry instead of introducing a second factory, catalogue, renderer or build pipeline.

Use a generic house generator for multiple house designs; bespoke generators are permitted for geometry that genuinely cannot be expressed through reusable components. Even bespoke generators should read asset-specific parameters from definitions. Keep exact photographic reconstruction separate from randomized variants: changes to an unrelated house family must not move windows on the headquarters.

## Definition model

- Versioned YAML source in definitions/structures; JSON Schema validation after safe parsing. IDs are stable and registered through the existing catalogue/part interfaces. A definition selects a registered Python generator, not an import path or expression.
- Explicit units (metres, degrees, named coordinate convention); Y-up, front -Z, stable local origins. Reject invalid or ambiguous dimensions, transforms, materials, component IDs and references.
- Common fields: schemaVersion, id, generator, optional extends, parameters, components, materials, provenance and optional variants. Each generator declares its supported parameters, defaults, ranges and component types. Final resolved definitions must be complete and valid. This is a target field model; implement and version the exact schema before accepting live YAML.
- Components have stable IDs, types, local transforms, dimensions, material references and typed settings. Allow nested assemblies, arrays, repetitions and explicit openings; resolve references without executable expressions. Geometry constraints include valid positive sizes, compatible opening/host relationships and roof/foundation consistency.
- Reuse the material catalogue and existing PBR/surface recipes. No duplicated shader implementation or per-building material engine. Distinguish built geometry from environment settings (snow, weather, scene lighting).
- Source receipts record original design or licensed reference photographs and measured versus estimated dimensions. Do not invent surveyed accuracy.

### Illustrative definition (not yet a supported input)

```yaml
schemaVersion: 1
id: norwegian-house
generator: house
parameters:
  width: 8.0
  depth: 6.0
  floors: 2
  floorHeight: 2.6
  roof:
    type: gable
    pitch: 40
materials:
  facade: painted-wood-red
  roof: dark-roofing
components:
  - id: front-door
    type: door
    host: front-wall
    position: [0, 0, 0]
    width: 0.9
    height: 2.1
```

Material and host identifiers in examples are illustrative, not claims about existing registered entries.

## Inheritance and variation

Allow a definition to extend a single base by stable ID. Resolve within the definition registry; reject cycles, missing bases, incompatible generator changes and ambiguous overrides. Merge mappings recursively; scalar values replace; ordinary sequences replace as a whole; keyed component overrides must use explicit stable-ID operations, with explicit removal and validation. Document and test precise merge semantics. Never edit a base to create a variant.

```yaml
schemaVersion: 1
id: norwegian-house-blue
extends: norwegian-house
parameters:
  roof:
    pitch: 35
materials:
  facade: painted-wood-blue
```

Support bounded, explicitly declared variant dimensions, discrete choices and continuous or integer ranges, with deterministic seeds and stable generated IDs. Validate every generated resolved definition and enforce cross-field constraints. Use canonical field traversal and keyed random streams so adding an unrelated option does not reshuffle existing variants. Pin generator version, seed, resolved configuration and dependency hashes. Do not implicitly randomize exact reconstructions.

```yaml
schemaVersion: 1
id: norwegian-settlement-houses
extends: norwegian-house
variants:
  count: 40
  seed: 2027
  fields:
    parameters.width: {min: 6, max: 12}
    parameters.floors: {choices: [1, 2]}
    parameters.roof.pitch: {min: 30, max: 45}
    materials.facade: {choices: [painted-wood-red, painted-wood-blue]}
```

Generate each variant once per LOD using the same resolved parameters; details may simplify but identity, openings, silhouettes and anchors remain consistent. Bound variant count, file size, nesting, inheritance depth, expanded components and total work. No YAML executable tags, arbitrary imports, network references, path traversal, duplicate keys or silent unknown fields; reject problematic aliases/anchors or disable them.

## Build integration

Definition → safe parse → schema and semantic validation → inheritance → deterministic variant resolution → generator dispatch → existing Kit/Part pipeline → existing GLB, materials, LODs, metadata and scene composition. Normalize to canonical data, include all referenced definitions and generator/material inputs in content-addressed cache keys and provenance, and keep source YAML separate from generated artifacts. Existing scene layouts continue to select stable asset/part IDs. No YAML parsing or Python generation in games.

Maintain DEV/TST/PRD semantics and original screenshots. Required offline generation and reference rendering run on CPU-only Linux; software WebGPU is supported and Cycles CPU remains available. Native WebGPU remains the games' default. Follow root development-first policy, no release authorization or new approval gate.

See [implementation programme](structure-definitions-programme.md) and [definition directory](../definitions/README.md).
