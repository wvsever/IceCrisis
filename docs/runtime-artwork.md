# Provisional runtime artwork distribution

The canonical manifest governs **masters** only. The artwork repository does not contain the game engine; runtime profiles are proposals, not established Bitbucket engine contracts. No master, original reference, candidate or final file is modified by this build.

| Profile | Characters (sheet cap) | Environment (sheet cap) | UI (sheet cap) | Representative cell height |
| --- | --- | --- | --- | --- |
| Mobile | 512×384 | 768×576 | 512×384 | 48 px |
| Desktop | 768×576 | 1024×768 | 768×576 | 96 px |
| HiDPI | 1536×1152 | 1536×1152 | 1024×768 | 192 px |

Caps are not fixed dimensions. The optimizer preserves aspect ratio within grid rounding, never upscales, resamples cells independently, keeps full cell padding and canonical frame order, and emits exact output/source rectangles and alpha bounds. Do not interpret bounds as feet, waterline or collision anchors. Trimming and atlas packing are deliberately disabled pending the actual engine anchor contract. Noncanonical props/textures outside the 22-sheet manifest are not included.

Each profile supplies optimized PNG and lossless WebP; WebP is lossless **after** spatial resizing, not lossless relative to the master. Both decode to identical visible RGBA pixels. The manifest identifies the smaller format for budget accounting; ship only a supported format, not both in memory. Encoded byte budgets are distinct from width × height × 4 decoded RGBA estimates; GPU texture allocation, mipmaps, browser copies and device pixel ratio are not included. On-demand loading and device selection belong in the engine, not this repository.

The build validates the master with the existing canonical validator, checks transparent gutters, empty cells, alpha-bounds drift (threshold 32, at most 3 destination pixels), and reports representative-size RGB mean absolute error against direct master resampling over three backgrounds. A threshold of 8/255 is a provisional regression guard, not a proof of perceptual quality. The workflow fails on invalid masters, codec mismatch or budget violations and uploads only a diagnostic manifest on failure. Source commit, master/policy hashes, codec version, all derivative hashes, per-profile byte totals and missing sheets are recorded. Repeatability is tested with the same encoder; cross-version byte identity is not promised.

Run from a clean checkout:

```sh
python -m pip install -r requirements.txt
python tools/optimize_artwork.py --expected-head "$(git rev-parse HEAD)" --out /tmp/ice-runtime
```

By default only files under assets/ are used; a final path is not a new independent artistic approval. Missing canonical sheets are reported and allowed for development; use --require-complete for completeness gating. Explicit --source candidate-preview prefers candidates, labels every input source and is review-only. Neither mode is release-authorized. The read-only Runtime artwork optimization workflow builds on relevant PRs and can be manually dispatched for other revisions. Derivatives are Actions artifacts rather than Git-tracked binaries. No release, automatic promotion or engine modification occurs.

Before deployment, verify real destination rectangles, device pixel ratios, source-cell interpretation, semantic anchors, collision geometry, WebP decoder support, scaling quality, texture lifetime and loading policy in the private engine. Compare actual gameplay captures and timings, then tune the policy and adopt the runtime manifest explicitly.

## Automatic distribution snapshots

Relevant pushes to main automatically run the same read-only optimization and packaging workflow. PRs and manual runs produce review-channel snapshots, including optional candidate previews; only a main push produces a main-channel snapshot and never from candidates. No mutable latest alias, GitHub Release, external upload or deployment is created. Actions artifacts expire after 30 days. Each successful run produces a revision/run-specific distribution artifact containing a distribution-index.json and separate deterministic ZIPs for each profile and supported codec (PNG or WebP). Download the chosen ZIP; do not install both formats. Each ZIP contains only that profile/codec, a runtime-manifest.json, frame rectangles and source/output hashes. The packaging step verifies source inventory and hashes, derivative hashes, dimensions and decoding, per-codec budgets, and byte-for-byte archive readback. If a codec exceeds budget it is explicitly unavailable in the index, rather than distributed; at least one codec per profile must pass. ZIP byte reproducibility assumes identical source derivatives and encoder versions.

Main snapshots with missing final assets are labeled partial-final-preview and list every missing canonical sheet; only a complete final collection can be labeled complete-final-integration-preview. Both are explicitly deployment_authorized=false. Review snapshots are always review-preview, including when complete. Completeness and successful technical checks are not artistic or runtime approval. The existing --require-complete option fails before packaging when the collection is incomplete. Game integration must pin the source commit, verify the ZIP SHA-256 from the index, then check individual file hashes and reject incomplete or incompatible bundles for production. The Bitbucket engine remains unchanged. This provides automatic distribution for integration and review, not a production release service.

## Consumer-side verification (integration only)

Use the standalone `tools/verify_runtime_distribution.py` in the consumer's build environment with Pillow installed. Obtain the expected source commit and distribution-index SHA-256 through the authenticated successful GitHub Actions run (the workflow prints the index digest), not from an untrusted download alongside the package. Obtain manifest.json and runtime-profiles.json from that exact source commit. Verify one chosen package before using any files:

```sh
python tools/verify_runtime_distribution.py \\
  --index distribution-index.json --archive "icecrisis-$HEAD-mobile-webp.zip" \\
  --canonical manifest.json --policy runtime-profiles.json \\
  --expected-head "$HEAD" --expected-index-sha256 "$INDEX_SHA256" \\
  --profile mobile --format webp
```

Defaults accept only complete final main-channel packages, still for integration only. Explicit `--allow-partial` and `--allow-review` flags permit development previews; neither authorizes deployment. Main candidates are rejected even with these flags. The verifier independently checks the trusted index pin, revision, canonical/policy digests, ZIP hash and exact regular-file inventory (no extraction, duplicate members, paths outside the canonical inventory or compressed members), image headers/decoding, frame rectangles, file hashes, and actual encoded/decoded budgets. CI runs this reader against every generated package before upload, allowing previews explicitly and recording the index digest. The digest is an integrity pin, not a signature; authentication of the source run and approval of the engine contract remain separate prerequisites. The verifier does not install files or modify the Bitbucket engine. The engine must separately validate anchors, collision geometry, decoder behavior, device selection and real gameplay performance.
