# Preview distribution and readiness

Use a trusted exact-head checkout with canonical validator dependency installed. Provide a JSON mapping of canonical asset IDs to immutable revisions (for example one explicitly selected iceberg revision). The preview builder reads committed Git blobs, verifies byte lengths, Git blob SHA-1 and descriptor SHA-256, recursively resolves all declared dependencies, fails on conflicting selected revisions and validates the exact snapshots using the canonical structural validator. It preserves masters and packages only actual runtime asset bytes as content-addressed objects with deterministic ZIP metadata and a canonical manifest. Identical runtime bytes are deduplicated. No external runtime asset URI, executable script, decoder or CDN is introduced. This is a preview transport archive, not a game engine or release package.

    python3 games/arctic-leap/factory/runtime_preview.py preview --head HEAD --selection /trusted/selection.json --out /output/preview.zip

Independently verify using the trusted manifest digest printed during creation and the exact head:

    python3 games/arctic-leap/factory/runtime_preview.py verify --head HEAD --manifest-sha256 DIGEST --package /output/preview.zip

The manifest records selected and missing required IDs, source descriptor hash, dependency closure, exact runtime hashes, sizes and MIME types, structural snapshot validation and byte deduplication. The human-readable output identifies release blockers. No artistic/runtime acceptance or performance is inferred; the package always says releaseReady=false. The package contains no lossy mesh/texture/animation optimization or [derived levels of detail](lossless-optimization.md#derived-levels-of-detail-lossy-review-only), and introduces no material consolidation, compression decoder or production release permission. The private engine must verify actual asset loading, CSP, MIME, internal-only scripts and decoders, GPU and frame-time performance before release. The package is reproducible and integrity-verifiable; it is not a proof of runtime compatibility. The tests use deliberately nonproduction fixture bytes with an injected validator; actual structural validation is mandatory in the CLI.

Independent verification also checks that the manifest has exactly one row per asset ID, well-formed revision and descriptor identities, a consistent missing-required inventory, and a complete acyclic dependency graph with matching exact target revisions. A matching trusted manifest digest alone does not establish semantic consistency. The verifier checks the declared graph; it does not independently retrieve descriptors from Git or establish engine compatibility. Regression tests construct invalid archives with matching digests to exercise this distinction.

For independent committed-source verification of a canonical version-1 package, use the additional read-only mode from a trusted clean checkout at the exact head:

    python3 games/arctic-leap/factory/runtime_preview.py verify-rebuild --head HEAD --manifest-sha256 DIGEST --package /output/preview.zip

It regenerates the canonical manifest using the actual structural validator and committed inventory, descriptors, masters and runtime bytes. Every previously checked object identity, dependency edge, required asset ID, byte count and acceptance marker must match the regenerated manifest. A valid archive digest is insufficient: isolated actual-Git fixtures exercise forged descriptor and inventory identities, an omitted dependency edge and incorrect accounting. This does not establish that the package selection matches a separately intended selection; callers must trust the expected manifest digest for that purpose. Version 2 requires its own optimized-preview rebuild command. Neither command establishes private-engine compatibility or authorizes release.

## Opt-in optimized previews

The separate version-2 format `optimized-preview-not-release` is deliberately not a canonical version-1 package. Build it from a trusted exact-head checkout with the pinned validator installed:

    python3 games/arctic-leap/factory/optimized_preview.py build --head HEAD --selection /trusted/selection.json --profile core-glb-u16-indices-v1 --out /output/optimized.zip

The builder resolves the ordinary exact dependency closure, runs the existing canonical validator and lossless optimizer on immutable model snapshots, preserves all non-model bytes, and retains the original runtime identity, source master hash, candidate revision, derivative algorithm and derivative digest. Derived object `gitBlob` values are computed Git-style content hashes, not claims that the derived blobs are committed. The sourceRuntime record refers to the committed canonical object. No new candidate or acceptance is created. The ordinary preview command remains unchanged. The profiles are explicitly allowlisted: gap repacking, unsigned 16-bit index narrowing, exact embedded image-view deduplication, exact vertex tuple deduplication, exact STEP animation key reduction, exact LINEAR translation/scale key reduction, exact constant quaternion interval reduction, the fixed combined lossless profile, contiguous shared-attribute primitive consolidation, disjoint-buffer primitive consolidation, and identical animation timeline sharing. Each is opt-in and independently reproduced from the committed snapshot.

The build prints actual canonical and optimized runtime-object sizes (after deduplication), complete ZIP sizes, elapsed time and per-model processing costs. Metadata overhead or changed deduplication can outweigh raw savings; negative savings are reported as such. Timings and peak RSS are intentionally outside the deterministic archive manifest.

Independently verify and regenerate all derivatives from the committed snapshot:

    python3 games/arctic-leap/factory/optimized_preview.py verify-rebuild --head HEAD --manifest-sha256 DIGEST --package /output/optimized.zip

The basic archive verifier checks declared derivative identities and byte accounting, while verify-rebuild checks exact committed source descriptors, dependency closure, original master/runtime hashes and regenerated derivative bytes. The exact-head workflow uses deliberately padded synthetic fixtures and a real canonical validator, not production artwork. Engine compatibility, rendered equivalence and frame rates remain unverified. The optimized package is not consumed by integrated scene previews or the private engine automatically.

## Net archive size selection (opt-in)

    python3 games/arctic-leap/factory/optimized_preview.py select-smallest --head HEAD --selection /trusted/selection.json --profile core-glb-gap-repack-v1 --profile core-glb-u16-indices-v1 --profile core-glb-identical-image-views-v1 --out /output/smallest.zip

Explicitly supply one to eleven distinct allowlisted profiles supported by the intended consumer; this is not engine compatibility evidence. The selector evaluates each complete, independently validated ZIP against the canonical archive using actual file sizes, including manifest and ZIP metadata and cross-object deduplication. It retains the canonical version-1 package on ties or no benefit; optimized ties resolve lexically by profile identifier. It never silently drops a failed profile, overwrites output or publishes an intermediate result. Each attempt has the existing per-read, per-model and archive budgets; at most eleven attempts are made, with only the winning and current candidate archives retained in temporary storage. This is a bounded profile search, not a global optimization guarantee. Original masters remain untouched.

The JSON report lists evaluated profiles, exact head and selection, actual archive and runtime bytes, each candidate's manifest digest, processing costs, winner's version/profile and net savings. Timing and selection report are outside the archive. Verify the selected version-1 package with `runtime_preview.py verify-rebuild`, or version 2 with `optimized_preview.py verify-rebuild`, using the returned manifest digest. To independently reproduce the selection decision, repeat the same explicit profile search at the same trusted exact head and compare archive bytes and the deterministic candidate sizes/digests, not timings. Synthetic regression cases cover both net savings and a smaller GLB with a larger ZIP, deterministic order-independent selection, unsupported profiles, no overwrite and failure before publication.
