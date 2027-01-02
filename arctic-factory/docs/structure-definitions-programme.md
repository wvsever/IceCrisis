# Declarative structure implementation programme

The orchestrator determines workstreams, dependencies, agent count, sequencing and allocation. This is a scope and completion checklist, not a fixed staffing plan.

## State on 2 January 2027

| Work | State |
| --- | --- |
| Reading, schema, checks, inheritance, styles, variants, collections, components, finishes | Works |
| Attributes for every family: `shape`, `look`, shifts of a finish, palettes and colour schemes | Works; collection `varied-town` shows it |
| Cache by content, provenance, scene layouts, preview of a collection | Works |
| All families of `items.json` as generators (`family-NAME`) | Works; `items.json` still makes its items |
| Aguilonius headquarters | Done: `office` of AF-LANDMARK-001 is a definition. Migrated with identical meshes; since then only coated aluminium frames, stainless railings and snow kept off the sunken drive have changed. Its car park, fences and trees stay Python |
| Scenes | AF-LANDSCAPE-002, 005 and 007 hold houses, offices and stations from definitions; 008 (harbour) and 009 (industrial estate) are made almost entirely of them |
| Norwegian and Greenlandic houses | Done: seven houses of AF-HOUSE-001 are definitions with the same mesh, and AF-HOUSE-002 has 62 new ones, with gambrel and hip roofs, logs, turf and two-tone paint; [guide](../definitions/structures/buildings/README.md#houses). The church and the hut stay Python |
| Offices, AF-OFFICE-001 | Eight designs with named variations, and 27 sampled offices in seven roof forms; some stand in AF-LANDSCAPE-005 |
| Research stations: the modules of AF-STATION-001 (migrated without a changed pixel at the two review views), and modules, raised halls, linked stations, round huts, an outpost and a sampled field camp in AF-STATION-002 | Made from YAML alone; some stand in AF-LANDSCAPE-005 |
| Bridges and harbour quays | Done: the concrete quay and the low sea bridges are definitions with the same mesh, and AF-HARBOUR-001 has 70 new parts, with many kinds of bridge, quay, shed, crane and cargo; [guide](../definitions/structures/bridges/README.md). The timber jetty, quay wall, pontoon and the surveyed bridges of the Atlantic road stay Python |
| Industrial structures | [Definitions](../definitions/structures/industrial/README.md): tanks, containers, radio mast and wellhead platform migrated; halls, silos, plants and a substation are new. The gravity and jack-up platforms are still Python |
| Ships | Fishing boat, trawler and supply ship migrated; some forty others in AF-SHIP-002, by hull form, livery, stripes, flags, houses and ice. Icebreaker and rescue boat stay Python: their detail occurs on no other ship. [ships](../definitions/structures/ships/README.md) |
| Environmental objects | More than forty arrangements in AF-NATURE-001, with shapes, stone colours and seasons of their own; single items stay in `items.json`. [props](../definitions/structures/props/README.md) |

## Work

1. Inventory current Kit, Part, family/item registry, structure generators, material catalogue, build/cache, scene layout and tests. Agree the smallest compatible schema and extension points; avoid parallel implementations.
2. Implement versioned safe YAML loading, schema and semantic validation, registry integration, inheritance and deterministic bounded variant expansion. Provide actionable errors and positive/negative fixtures. Pin any parser dependency and use the existing CPU cloud setup.
3. Extract reusable architectural primitives and assemblies as needed from existing generators without gratuitous moves. Retain Python algorithms. Move per-design dimensions, feature placement, finishes and choices into declarative definitions. Support houses, buildings, industrial structures, bridges, ships and reusable props through typed generator-specific extensions.
4. Migrate the Aguilonius headquarters first as an exact reference, preserving existing IDs, dimensions, distinctive staggered white rectangular cladding, two circular windows with horizontal dividers, single shuttered opening in the long black extension wall, perpendicular glazed entrance and other verified corrections. Use current original baseline images; do not assume surveyed measurements. Separate changes caused by migration from later visual improvements.
5. Migrate a reusable Norwegian/Greenlandic house family and demonstrate named overrides plus seeded collections with distinct dimensions, roof pitch, colours and optional features. Exercise the same pattern with at least one non-building family before broader incremental migration. Keep legacy items.json operational until parity is proven; never keep two authoritative definitions for one part.
6. Connect resolved definitions to existing CLI, part catalogue, scene composer, cache, GLB exports and provenance. Preserve exact IDs, units, coordinate conventions, LOD coherence, material semantics, anchors, collision boundaries and dependent game compatibility. Update documentation and tools to locate definitions and inspect resolved variants.
7. Test deterministic output and seed stability, inheritance, invalid configurations, cache invalidation when a base or dependency changes, backwards compatibility and CPU-only generation. Capture actual matched screenshots before/after migrations with existing cameras, lighting and renderer; compare original output, not synthetic stand-ins. Measure generation time and memory, document regressions and fix material defects. Preserve root proportionate development and merge policies.

## Completion

A new variation of a supported family can be produced by adding/editing YAML alone; it validates and generates via existing tools. Exact reconstruction retains its visual identity and existing consumers. Variants remain deterministic with stable IDs across repeated builds and all LODs. Existing tests and affected development game starts pass; capture evidence honestly identifies exact revision, backend and limitations. No duplicated factory, unbounded generation, silently weakened quality or release activation.

## Orchestrator statement

Act as autonomous lead architect and implementation orchestrator for declarative structure generation in `wvsever/IceCrisis`. Read root and Arctic Factory AGENTS.md, [the specification](structure-definitions.md), this programme and existing implementations. Determine the necessary agent count and workstream allocation yourself. Preserve Python as the procedural geometry engine and introduce validated YAML as the authoritative per-design specification, including inheritance and deterministic variants. Extend the current Kit, families, catalogue, caching, scene and runtime contracts; do not create competing infrastructure. Migrate the Aguilonius headquarters without visual regression, demonstrate reusable building and non-building variations, then expand coverage incrementally. Run headless CPU-only production and original matched screenshot comparisons, using existing Cycles CPU/software WebGPU tools. Coordinate with active photorealism workstreams, keep PRs scoped, resolve conflicts and failures, and follow root development-first rules. Deliver functioning integrated code, definitions, tests, documentation and truthful visual/performance evidence. No fixed agent count, no paid services and no release or PRD promotion.
