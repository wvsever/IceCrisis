# Arctic Factory agent instructions

Read the root [AGENTS.md](../AGENTS.md), [factory plan](docs/arctic-factory.md), [roadmap](docs/roadmap.md) and relevant workstream brief. Root 2D artwork rules apply to their original scope; do not modify that inventory or the 3D Factory, its accepted assets or authority. [Who makes what](../docs/architecture/factories.md) divides the work: no characters here, and all new ice, land and structures here. The root WebGPU-first rule is mandatory.

## Development-first

Follow the [root development-first policy](../AGENTS.md#development-first-policy--proportionate-controls). Routine DEV asset generation, Blender inspection, screenshots, runtime integration and experimentation are preauthorized within existing free resources. Do not require production leases, formal independent acceptance or individual owner approval for DEV. Reviewers may share the owner account; preserve actual provenance and distinguish technical evidence from approval. Missing visual evidence limits claims, not permission to continue an isolated experiment. Preserve release guards and TST/PRD boundaries.

## CPU-only production requirement

Follow the [CPU-first improvement programme](docs/cpu-cloud-improvement.md). All required offline generation, materials, optimization, validation and photographic reference rendering must run locally on CPU-only Linux in Claude Code Cloud. Use Blender Cycles CPU as the path-traced reference renderer; CPU-backed software WebGPU is explicitly allowed for production compute, baking, previews and verification. Reuse existing software WebGPU captures; hardware GPU acceleration and REF browser capture remain optional, not dependencies of local production. Prefer measured reuse of compatible open-source tools, bound resources and preserve provenance. Do not equate offline CPU renders with actual WebGPU game evidence. The orchestrator decides agent allocation and extends existing workstream ownership.

## Declarative structures

Follow the [structure definition specification](docs/structure-definitions.md) and [implementation programme](docs/structure-definitions-programme.md). Keep Python algorithms and the existing Kit/family infrastructure; move design-specific data into validated YAML incrementally. Preserve stable IDs, exact reconstructions and deterministic variants. The orchestrator chooses agent allocation. New structures and variations start from a definition; code only for geometry that no generator can draw. Legacy generators remain operational during migration.

## Scope and coordination

- Pin latest main; inspect open issues, PR heads, changed paths and dependency contracts. Own a scoped workstream and one asset ID/revision per asset PR. Labels, comments and agent sessions are not exclusive leases. Coordinate shared interfaces before editing; no personal replacement authority or ledger.
- Keep source acquisition, producer tooling, asset revisions, runtime integration and independent acceptance separate. Do not mix unrelated game changes into Factory PRs. Preserve existing required CI gates and use dedicated bounded Arctic Factory workflows.
- Work only in the isolated review-only DEV lane until explicit owner authorization of production publication and trusted acceptance. TST nominations require implemented technical validation; no automatic stage promotion. Follow [lifecycle](docs/lifecycle.md).
- Record original source lineage, exact dependencies, build configuration, units, transforms, licence obligations and SHA-256. No placeholder binary assets, unlicensed imagery, synthetic fixtures in asset directories, manual base64 copying or silently changed accepted bytes.
- Verify reproducible commands, actual output and exact-head CI. Inspect original full-resolution screenshots, matched before/after views and visual defect evidence. Missing evidence blocks claims of verified results or TST acceptance, not further DEV experiments; a merge or structural pass is not approval.
- All new runtime shaders use Three.js WebGPURenderer and TSL; actual native WebGPU is the default target, WebGL 2 compatibility only. Forced WebGPU qualification must fail on fallback. No external runtime data requests or paid GPU/AI API dependencies.
- Keep authoritative simulation, collision and networking game-owned. Rendering-only changes must not silently change courses, collisions or gameplay. Do not import game-specific state into the Factory.
- No production credentials, authority activation, licence assumptions, asset promotion or release packaging without separate approval. Use the root lossless binary transfer procedure for files that belong in Git; preserve original PNG evidence and source masters, [large ones and new masters outside Git with a manifest](../docs/architecture/decisions/0006-large-files-stay-out-of-git.md).

Report measured vs estimated performance, unsupported coverage and unresolved dependencies. Do not claim independent acceptance by another agent operating under the same identity.

## Use by the games in development

The owner allows Factory content in development builds of all 3D games (31 December 2026, [root policy](../AGENTS.md#development-phase-and-photographic-target)). This is the explicit authorization for DEV use in the games; it is not acceptance, TST nomination or PRD publication. Follow [the rules for it](docs/lifecycle.md#use-in-development-builds-of-the-games). First consumers besides Ice Race: [the games on foot](../docs/programme/photographic-visuals.md).
