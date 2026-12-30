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
