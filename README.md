# IceCrisis

Seven Arctic 3D games for the browser, the shared parts they are made of, and the 2D artwork of Ice Crisis 2.3. Everything is in development and no release is planned; the target is a [photographic picture](AGENTS.md#development-phase-and-photographic-target) with native WebGPU.

| Part | What it is |
|---|---|
| [Arctic Leap](games/arctic-leap/README.md) | A polar bear jumps from floe to floe and catches fish |
| [Ice Race](games/ice-race/README.md) | Boat races for one to eight players |
| [Last Ice](games/last-ice/README.md) | An adventure in three levels |
| [Last Bear Standing](games/last-bear-standing/README.md) | The last bear on shrinking ice wins; first version for testing |
| [Arctic Rescue](games/arctic-rescue/README.md) | Bring a lost cub home together; first version for testing |
| [Bear Left Rally](games/bear-left-rally/README.md) | Alone against the clock over a frozen fjord, with pace notes; first version |
| [Charge Rage](games/charge-rage/README.md) | Donuts in a pickup on the car park of an Arctic head office; provisional title, first version |
| [Arctic Engine](arctic-engine/README.md) | Shared TypeScript runtime modules used by all seven games; game-specific implementations remain where justified |
| [3D Factory](3d-factory/README.md) | Makes characters and animals |
| [Arctic Factory](arctic-factory/README.md) | Makes land, ice, buildings and scenes. Used in development builds |
| [Remote Execution Factory](remote-factory/README.md) | Runs bounded DEV capture work through GitHub Actions: Frost, Arctic Factory landscapes and fixed views of the original five games; Charge Rage has a pickup profile; Bear Left Rally is not yet in the capture allowlist |

[How it fits together](docs/architecture/README.md) · [The refactoring programme](docs/programme/README.md) · [Rules for agents](AGENTS.md)

All games follow the [WebGPU-first policy](AGENTS.md#mandatory-webgpu-first-policy-for-all-3d-games). The [integration report](docs/programme/reports/INT-01.md) records software-rendered verification of the original five games. [Bear Left Rally](games/bear-left-rally/README.md#checks) has its own checks; no game is released or accepted for production.

# Ice Crisis 2.3 — 2D artwork

The rest of this page is about the 2D artwork in `assets/`, `candidates/`, `references/`, `validation/` and `tools/`. Its game engine is not in this repository. Agents follow the [artwork guide](docs/artwork/agent-guide.md).

**Import complete:** The 15 PNG sheets (seven originals, eight candidates) and six JPG reference screenshots of the starter archive are present, unchanged, and verified against their expected SHA-256 and size. All eight candidates pass structural validation; see `validation/candidates.json`. `assets/` holds 12 of the 22 final sheets. Four have an acceptance record: see `validation/breakup-badges/acceptance.json` and `validation/wide-ice/acceptance.json`. Presence in `assets/` is not acceptance. The versions as supplied stay in `candidates/`, where all 22 sheets now have a candidate. The archive itself must not be committed.

## Layout

- `references/pack-2.3/`: seven original reference sprite sheets.
- `references/game-2.2/`: six reference screenshots, not runtime assets.
- `candidates/`: eight existing draft sprite sheets and their original documentation.
- `assets/`: reviewed final sheets, organised by characters, environment and UI.
- `manifest.json`: canonical sheet names, grids and frame order.
- `source-checksums.json`: expected exact source files from the starter archive.
- `tools/import_sources.py`: checksum-verified source import.
- `tools/validate.py`: structural sprite validation.

## Import

Already done; these steps repeat it. With Python 3.10+ and the original `ice-crisis-2.3-assets-starter.zip`:

```sh
python tools/import_sources.py /path/to/ice-crisis-2.3-assets-starter.zip
python tools/import_sources.py --verify-only
python -m pip install -r requirements.txt
python tools/validate.py --root candidates
git add references candidates
git commit -m "Import original and candidate artwork"
git push
```

The archive holds eight candidate sheets (54 occupied cells); the second pack target is 22 sheets (168 occupied cells). The other 14 sheets were made later. The manifest's `candidate_available` field denotes availability in the starter archive, not current Git contents or approval.

Candidates have known clothing continuity, gait, clipping and perspective limitations. Do not copy them into the final asset directories without review. Structural validation does not establish native resolution provenance, animation continuity, artistic quality or in-game readiness.

After import, `python tools/validate.py --root assets` requires all 22 final sheets and fails until all are accepted. Keep original references unchanged and do not include screenshots or unaccepted candidates in the runtime game asset path.
