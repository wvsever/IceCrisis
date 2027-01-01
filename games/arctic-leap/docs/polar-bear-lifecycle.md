# Polar bear lifecycle — DEV, TST and PRD

Owner-directed pre-release architecture. The canonical asset ID remains `polar-bear-cub` for compatibility; the artistic target is an adult female. See [adult bear direction](adult-polar-bear.md). These stages identify revisions of one character, not three unrelated models.

## Stage contracts

| Stage | Authority | Mutation | Runtime eligibility |
| --- | --- | --- | --- |
| DEV | PB specialists in their owned components; PB-11 integration | New component/integrated revisions via ordinary scoped PRs | Explicitly non-release local/demo/integration builds using the implemented stage selector |
| TST | PB-11 nominates integrated DEV revision | Immutable test snapshot; new revision for any changed bytes or dependency | Explicit acceptance/qualification builds only |
| PRD | Existing trusted production authority and owner release approval | Immutable accepted revision; audited pointer promotion/rollback | Release only |

Development and test creation do not require a production lease, trusted publication receipt or owner approval of every experimental revision. Technical checks, scope, provenance, source/export validity and gameplay determinism remain mandatory as applicable. Missing artistic qualification does not prevent DEV iteration. A TST nomination must have an integrated source/runtime pair and passing applicable technical checks; independent review happens against the frozen candidate. No ordinary PR confers production publication or release authority.

## Directory structure

```text
games/arctic-leap/
  development/assets/polar-bear-cub/
    README.md
    <workstream>/<revision>/     # existing DEV component convention
    integration/<revision>/     # PB-11 integrated master/export
  test/assets/polar-bear-cub/
    README.md
    revisions/<revision>/       # immutable test records and evidence
  production/assets/polar-bear-cub/
    README.md
    revisions/<revision>/       # immutable accepted revision records
  game/public/models/           # prototype runtime hash register
  candidates/                   # existing authoritative Factory namespace
  assets/                       # existing final Factory namespace
```

Keep binaries content-addressed via existing Git/Factory mechanisms; stage records reference existing exact bytes, not manually duplicated GLBs. Workstream names cover anatomy, face, paws, rig, animations, grooming, shading and integration; reconcile actual ownership before writing. Do not move or rename existing files merely to fit this layout.

## Identity and evidence

Every integrated record binds asset ID, stage, revision identifier, source commit, exact repository-relative source/runtime paths, SHA-256 hashes, dependency closure, rig and animation interface versions, build/export tool versions and reproducible commands. Record author/license/provenance, changed regions and applicable checks. Test snapshots additionally bind the exact game build, rendering backend, settings, test matrix and evidence references; missing/failed/skipped checks remain explicit. Production records additionally bind the trusted publication and independent acceptance receipts and owner release decision. A stage pointer is not a receipt. Do not mutate frozen test/production records; new evidence may be appended as separately identified records bound to the same exact candidate. Never reuse a revision identifier for changed content.

## Promotion and rollback

1. Specialists submit scoped DEV components with evidence. PB-11 reconciles dependencies and assembles an integrated DEV revision using the versioned PB-06 rig, PB-07 clips and PB-08 grooming contracts.
2. PB-11 freezes an exact integrated revision into TST by reference after applicable structural, source/export, integration and deterministic gameplay checks. Report incomplete acceptance coverage rather than implying approval.
3. PB-12 independently reviews the exact TST candidate: anatomy, fur, locomotion, paw contacts, clip transitions, daylight/polar-night gameplay, actual backend execution, performance and reproducibility. Use the existing independent review requirements; distinguish technical success from aesthetic acceptance.
4. Production promotion requires trusted production authority, exact accepted bytes, required receipts and owner release approval. Until deployed, PRD remains unpopulated. No automatic promotion on merge or CI success.
5. Rollback selects a previous qualified immutable production revision through the same controlled authority, never a DEV/TST fallback. A failed test candidate returns to DEV for a new revision.

## Stage record contract (ENV-01)

Each stage root has a version-1 `manifest.json` with exactly `schemaVersion`, `id`, `stage` and `revision` (null when empty). DEV records are at `integration/<revision>/stage.json`, TST records at `revisions/<revision>/stage.json`. A revision is SHA-256 of recursively key-sorted compact JSON excluding the top-level revision field. Array order is significant. Store source/runtime in a prior immutable integrated DEV snapshot to avoid self-referential commit hashes.

The dependency-free read-only `3d-factory/polar_bear_stages.cjs` validator checks exact regular Git blob bytes at full commit IDs. DEV records bind source and runtime paths/hashes, listed dependencies, provenance, rig/animation/export versions, original author/license, commands and changed regions. TST records bind an exact DEV record commit/revision, game commit, backend and settings, plus PASS declarations and hash-bound JSON witnesses for structural, sourceExport, integration and determinism checks. Witnesses bind gate, status, devRevision, gameCommit, backend and settings; they are declarations, not proof the checks ran. See the executable tests for synthetic examples. The validator verifies listed dependency bytes, not completeness of the closure, GLB validity, source editability, actual game build execution or reviewer authenticity.

Run from repository root: `node 3d-factory/polar_bear_stages.cjs DEV $(git rev-parse HEAD)` (substitute TST or PRD). EMPTY is an inventory result, not a valid build selection. VERIFIED_BYTES_ONLY is not qualification. Populated PRD is rejected until trusted production verification exists. At initialization all three pointers were empty. DEV is now registered (revision `e2b7ec1689c2fe05ddf0c4c14af29b432ba9a34bcf201d95e37883db7dc19de9` at the reviewed commit); TST and PRD remain empty. Read the actual manifests for the current pointers. The legacy prototype binary is distinct from the integrated DEV revision.

## Local runtime selection (ENV-02)

Explicit local Vite development-server selection uses `ARCTIC_LEAP_BEAR_STAGE=DEV` or `TST` and optional exact `ARCTIC_LEAP_BEAR_COMMIT` (defaults to HEAD). See [game instructions](../game/README.md#staged-polar-bear-preview-env-02). Node tooling uses the ENV-01 byte verifier, verifies runtime readback, rejects URI-backed GLB resources, and serves the pinned bear only from a digest-addressed local endpoint. The browser never imports Factory code. Local derivatives are regenerated only for the selected bear. Empty or invalid selections, drafts, PRD and non-loopback serving are rejected. Static packaging uses a separate explicit build mode. The unconfigured legacy mode remains unchanged until migration.

This is an isolated preview, not qualification: a TST record identifies its recorded game commit/settings/backend but the preview does not attest that the live checkout or actual browser matches. Exact build/runtime verification and deployment isolation remain separate.

## Build and deployment contract

Use explicit stage selection for staged builds: `build:dev` selects DEV and `build:tst` selects TST; the ordinary prototype build remains LEGACY/non-release. Release builds require PRD and currently fail closed. Resolve exact stage records and verify hashes/dependencies before packaging. Reject missing, invalid, cross-stage or unqualified production selection; no silent fallback to DEV/TST. Non-release packages must be clearly marked and isolated from production deployment. Keep Factory and game code independent: game consumes resolved asset data only. Do not expose editable masters or review evidence in runtime bundles. No new paid service or external runtime dependency.

ENV-03 adds isolated DEV/TST static outputs via `npm run build:dev` and `npm run build:tst`. The output is fixed to `game/dist-staged/dev/` or `game/dist-staged/tst/`; public copying is disabled. The exact integrated GLB and its sibling `.levels` derivative must be bound to the same immutable Git snapshot, with the derivative listed in the DEV dependencies. Package only runtime data, not editable sources or evidence; verify the emitted asset hashes and mark all staged builds NON-RELEASE with `build-stage.json`. The legacy `npm run build` remains available for existing prototype CI but is explicitly LEGACY/non-release. `npm run build:prd` and `npm run verify:release` fail closed while trusted PRD verification is unavailable.

Packaging is not independent acceptance: TST build records retain both the recorded game commit and the checkout commit, and actual backend/settings/qualification remain unverified. External deployment gate activation, exact-build qualification, promotion, rollback and trusted production receipt verification remain separate work. See [game build instructions](../game/README.md#isolated-staged-static-builds-env-03). The prototype model bytes remain tracked in the runtime hash register; decision 0007 permits ordinary DEV replacements with updated hashes.

## Initial migration (historical)

The originally owner-approved `game/public/models/polar-bear-cub.glb` (see [register](owner-approved-models.md)) is the reference DEV baseline, not a newly verified integrated DEV revision or a qualified PRD record. PB-11 must resolve the actual editable source and verify hashes before registering an integrated candidate. TST and PRD begin empty. Existing exact-byte exception remains unchanged and is not inherited by derivatives. The future staged production build must fail closed until qualified PRD exists; current legacy build behavior remains unchanged by this documentation.

## Remote DEV capture requests

The [Remote Execution Factory](../../../remote-factory/README.md) now supports connector-only Frost DEV capture using `visual.capture`; current registry parameters do not permit TST requests. The operation must resolve an authorized immutable selection, exact game revision, actual GLB and matching levels identity under current stage rules. REF receipts do not create or nominate revisions, grant integration ownership, approve art, publish assets or alter PRD authority. Existing integration and independent acceptance roles remain binding. Follow the [current request instructions](../../../remote-factory/docs/agent-instructions.md) and registry. Additional operations or stages require their own implemented, enabled adapters.
