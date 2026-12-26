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
