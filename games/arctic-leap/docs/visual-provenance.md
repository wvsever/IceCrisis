# VPT-01F — Runtime provenance gate, increment 1

The existing VPT-01B capture engine verifies the requested immutable stage, local
static model inventory, observed GLB/levels HTTP response bytes and actual canvas
backend. This increment extends its existing `writeRuntimeEvidence` boundary
without modifying VPT-01A workflows or VPT-01B capture/camera files.

A successful `capture-run.json` gains `provenance.schemaVersion: 1`.
VPT-01G must distinguish `verified-transport-and-backend` from full mesh-level
provenance. Do not publish a missing or failed record as a qualified capture.
The gate requires explicit HEAD_SHA for VPT captures (including local captures),
the hashed static build and stage receipt, the same full five-model GLB/levels
response inventory, exact requested/observed bear SHA-256, explicit startup
selection, actual canvas context, ready presented frames and no reported loss
or GPU failure. The runtime Three.js revision, live native adapter and device
limits/features, actual WebGL renderer string, browser version, and per-frame
PNG digest are recorded. Software is observed only when a renderer/adapter
reports an explicit software identity; unclassified software-CI combinations
fail closed rather than becoming physical-hardware claims. Non-CI unclassified
environments remain explicitly unclassified.

The capture engine's existing exception handler emits capture-failure.json
instead of a successful run receipt on rejection. Partial PNGs are not
qualified. VPT-01G should still validate original PNG bytes against the digest
and reject failed/missing cases. The new synthetic Vitest fixtures cover wrong
backend, startup/loss, missing responses, wrong bear, stage, build and software
identity. They do not execute a browser.

Remaining VPT-01F work: bind executed document/scripts/styles to the served
build; attest actual instantiated decoded GLB/levels instead of response
coverage alone, placeholder exclusion and frame-specific mesh/LOD/groom/material/
texture identity; classify unsupported combinations in the shared capture
catalogue and add real browser fault injections. Coordinate these with the
active VPT-01B diagnostic camera work and VPT-01G; do not infer them from
successful receipt validation. No renderer migration, asset promotion,
evidence publication, acceptance, new required job, or hardware benchmark.


## Increment 2 — decoded instance and live bindings

Capture receipt provenance schema 2 requires SHA-256 from the very ArrayBuffer
passed to GLTFLoader.parseAsync and the derivative buffer passed to unpackLevels.
The normal non-debug loader path is unchanged. Only localhost debug sessions
with packaged levels obtain the witness. The loader registers only clones of
successfully decoded source models in a WeakMap, not by names or mutable
userData. Each source mesh retains its admitted geometry references (base and
LOD levels). At capture checkpoints the actual attached bear is inspected
after the completed main pass. Unknown, removed or substituted mesh/geometry
references, missing source evidence and wrong digests fail closed. The only
additional mesh admitted is the scene's actual coat shell. Per-frame records
include selected LOD, mesh visibility and triangle counts, material type/name
and direct texture slots/dimensions, animation clip names and shell counts.
Compare before and after each screenshot; no scene mutation is required.

VPT-01G consumers must read schema 2 status
`verified-decoded-instance-and-backend` without treating older schema 1
transport-only evidence as equivalent. Material properties and direct texture
bindings are observations, not a complete fingerprint of shader graphs or
texture pixel bytes. Visibility flags are not proof of rasterized pixels.
Executed-script byte binding and real browser fault injections remain open.

## Increment 3 — served build identity

Freeze the exact local static build inventory before browser startup. The context-wide Playwright route admits only canonical same-origin GET requests and verifies complete HTTP 200 response bytes against the frozen inventory before delivering them to Chromium. Redirects, unknown paths, partial responses, mismatches and external requests fail closed. Data/blob URLs are not HTTP responses. The initial document, JavaScript and stylesheet are mandatory; repeated matching module preloads are allowed. The evidence writer independently rehashes the static build and verifies the bounded response ledger against it. Schema 3 reports `verified-served-build-decoded-instance-and-backend` and the ledger digest. This proves delivered resource bytes, not individual execution paths or shader/texture content. The evidence consumer recognizes historical schemas 1/2 separately and checks schema 3 resource rows; none imply independent acceptance. Real browser fault injections still remain open.

## Increment 4 — material and source texture identity

The local diagnostic loader hashes each distinct decoded source image once before scene creation (RGBA8 canvas readback or raw typed-array bytes). The decoded clone records admitted material and texture object/image references. The fur factory explicitly registers its actual source mesh/material, part, pass variant, steps and strand texture; diagnostic wireframe is explicitly registered. The capture witness rejects unauthorized material or texture substitution, missing slots, wrong fur source/pass and unregistered coat-base geometry. Source textures include digest, encoding, sampler and UV configuration. Source material scalar/color properties and coat variant metadata are recorded. Provenance schema 4 and instance schema 2 distinguish this from historical schema 3. Comprehensive publication requires served-build provenance (schema 3 or 4), rather than hardcoding obsolete schema 1. This is diagnostic only: no per-frame pixel hashing or production texture readback. A cached CPU pixel digest and object identity do not establish GPU storage contents, in-place pixel immutability, complete shader graphs, or procedural strand bytes. Real browser fault injections belong to VPT-01J.

## Increment 5 — procedural coat and shader configuration

At the real fur factory, diagnostic instances register the backend-specific shader configuration, original callback/program-cache-key references (GLSL) or top-level TSL node references, and the actual strand texture. One bounded asynchronous SHA-256 per strand texture snapshots its CPU RGBA8 volume, including the WebGPU atlas rather than a separately generated reference. Capture explicitly awaits the shared digest and checks the live texture/image/data reference, version, dimensions, sampler and original shader configuration; mismatches fail closed. No hashing on ordinary gameplay or every screenshot. Schema 5 / instance schema 3 identify this coverage; historical evidence remains distinct. This is not a GPU storage or compiled shader binary attestation: in-place mutations without a version update and nested TSL graph mutations remain limitations. VPT-01J owns browser fault injection and VPT-01H owns independent acceptance.

## Increment 6 — scene assets, readiness and unsupported outcomes

Hash the exact GLB and derivative buffers for every packaged model in the diagnostic loader; register actual clones only after decode and derivative validation. Observe the actual attached bear, floes, fish and near icebergs, with source geometry membership (including active LOD); hidden assets remain part of the receipt. Generated scenery/effects/flag children do not claim Factory origin. Bind each observed source digest to the verified response inventory, checking all paired model paths in the immutable build and independently planning the exact runtime subset from the selected course. Staged packaging still verifies the full model inventory; unused packaged floes need not be fetched. Readiness is an actual completed WebGPU presentation or complete WebGL texture-init counts and ready program counts after capture synchronization; not per-mesh GPU visibility. Schema 6 adds these witnesses. Known unsupported backend/stage/wireframe/skeleton combinations receive explicit stable reason codes and a nonqualifying capture-failure.json, while invalid data or runtime errors remain failures. Unsupported attempts still throw; no successful evidence or skipped check. Schema 1–5 remain historical and VPT-01J owns browser fault injection.

## Increment 7 — cross-bound ledgers and independent scene roster

On the capture host, independently generate the exact ordered bear/floe/fish/near-berg roster from the requested course and decoration streams (skip unrelated drift ice). The runtime witness must match every root and its order, including hidden assets. Schema 7 cross-binds the sorted static inventory digest, actual model response ledger, served-before-delivery model rows, decoded scene assets and complete staged manifest inventory (including unused packaged companions). The final evidence writer also compares the parsed stage receipt to the exact final file bytes. The publisher independently recomputes ledger digests and verifies the planned roster against every frame; it does not regenerate the course itself. Historical schemas retain their earlier scope. This is technical provenance, not acceptance. At main `c8bdf2e26c285190f280a2d653c3a8221e1142d3`, DEV/TST stage manifests have null revision; actual staged adult Frost qualification remains blocked on registration #727. Exact-head #762 visual workflow 52838639523 passed both backends; both original artifacts were available at inspection. No staged qualification is inferred from that legacy run.

## Increment 8 — decoded rig and presented clip identity

The existing schema 7 now has a separately versioned rig extension (`rigIdentity.schemaVersion: 1`). The current producer requires it on each frame; historical schema-7 receipts without it retain their earlier scope and must not be described as rig-qualified. Register actual clone skin/skeleton references, ordered bone topology, inverse bind matrices, mesh bind matrices, and original clip/track/target/buffer identities before animation. Validate these against the actual stopped frame, including the coat's skin binding, and match the actual presented mixer clip inventory, durations, times and convex weights to the registered clips. The ten canonical gameplay clips must be available. This is diagnostic only and adds no rendering or GPU readback; it does not prove in-place keyframe buffer immutability, deformation accuracy, anatomical fidelity or physical GPU behavior.

At inspected main `7dc3a7c4c0602bb9ba245c57b86d40ed7820b545`, the DEV pointer is registered at `51af657afaad8ab5760dc554696909d59b331854398c84f97a3f0104eb1f588d` (GLB `c74c44f436088cd3c6719153b7c65e1b439c453170a4c6a274091a4359ec6711`; levels `30b4d3642f036560bb3c0045f68a06e34d2ebe9c6c6c5b13f4fe4a32f522d990`). TST/PRD remain empty. All eight final-head #789 workflows passed, including legacy targeted VPT run 52846270253. FR2-01/VPT-01L #886 is the next registered DEV candidate and should trigger the existing #785 four-lane capture on merge; no duplicate workflow or stage modification. REF admission is still disabled. Original staged browser evidence is not claimed by this increment.

The schema-7 consumer checks the explicit rig extension header and every claimed rig projection against the raw frame. Historical captures have no rig extension; do not infer this coverage from schema 7 alone. The publisher now includes the five known backdrop files in the staged package comparison, preserving pre-backdrop historical receipts. This closes a mismatch with the producer's packaged-assets contract.
