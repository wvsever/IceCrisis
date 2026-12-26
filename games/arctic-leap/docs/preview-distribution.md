# Preview distribution and readiness

Use a trusted exact-head checkout with canonical validator dependency installed. Provide a JSON mapping of canonical asset IDs to immutable revisions (for example one explicitly selected iceberg revision). The preview builder reads committed Git blobs, verifies byte lengths, Git blob SHA-1 and descriptor SHA-256, recursively resolves all declared dependencies, fails on conflicting selected revisions and validates the exact snapshots using the canonical structural validator. It preserves masters and packages only actual runtime asset bytes as content-addressed objects with deterministic ZIP metadata and a canonical manifest. Identical runtime bytes are deduplicated. No external runtime asset URI, executable script, decoder or CDN is introduced. This is a preview transport archive, not a game engine or release package.

    python3 games/arctic-leap/factory/runtime_preview.py preview --head HEAD --selection /trusted/selection.json --out /output/preview.zip

Independently verify using the trusted manifest digest printed during creation and the exact head:

    python3 games/arctic-leap/factory/runtime_preview.py verify --head HEAD --manifest-sha256 DIGEST --package /output/preview.zip

The manifest records selected and missing required IDs, source descriptor hash, dependency closure, exact runtime hashes, sizes and MIME types, structural snapshot validation and byte deduplication. The human-readable output identifies release blockers. No artistic/runtime acceptance or performance is inferred; the package always says releaseReady=false. No mesh/texture/animation lossy optimization, LOD generation, material consolidation, compression decoder or production release permission is introduced. The private engine must verify actual asset loading, CSP, MIME, internal-only scripts and decoders, GPU and frame-time performance before release. The package is reproducible and integrity-verifiable; it is not a proof of runtime compatibility. The tests use deliberately nonproduction fixture bytes with an injected validator; actual structural validation is mandatory in the CLI.
