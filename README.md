# Ice Crisis 2.3 — asset repository

## Remote Execution Factory (planned)

The [Remote Execution Factory](remote-factory/README.md) specifies shared connector-driven GitHub Actions execution for IceCrisis games, beginning with Frost visual playtesting. Its Git-backed typed requests, trusted execution and evidence receipts are based on Flie's existing pattern. This is a planned non-release infrastructure capability, separate from Arctic Factory and production asset authority; implementation and activation remain subject to [acceptance](remote-factory/docs/acceptance-criteria.md).

## Arctic Factory

The shared [Arctic Factory](arctic-factory/README.md) is a separate planned environment asset pipeline for all three 3D games, alongside the existing [3D Factory](games/arctic-leap/factory/). Follow its [agent instructions](arctic-factory/AGENTS.md), [master plan](arctic-factory/docs/arctic-factory.md) and [roadmap](arctic-factory/docs/roadmap.md). Planning does not authorize production publication or change existing approved assets.

## 3D rendering standard

All 3D games (Arctic Leap, Ice Race, Last Ice, Last Bear Standing and Arctic Rescue) follow the [mandatory WebGPU-first policy](AGENTS.md#mandatory-webgpu-first-policy-for-all-3d-games). WebGPU is the required default target; existing WebGL 2 implementations are migration debt and compatibility paths, not the standard for new rendering work. See individual game documentation for actual implementation status.

Standalone asset repository for Ice Crisis, separate from the game engine. No agent briefs, and no Ice Crisis 2.3 game code. The separate 3D game Arctic Leap is developed in [`games/arctic-leap/`](games/arctic-leap/README.md), the adventure game Last Ice in [`games/last-ice/`](games/last-ice/README.md), and the multiplayer game Ice Race in [`games/ice-race/`](games/ice-race/README.md). All games are in development and no release is planned; the target is a [photographic picture](AGENTS.md#development-phase-and-photographic-target). Two games on foot have a first version for testing: [Last Bear Standing](games/last-bear-standing/README.md) and [Arctic Rescue](games/arctic-rescue/README.md).

**Import complete:** The 15 PNG sheets (seven originals, eight candidates) and six JPG reference screenshots of the starter archive are present, unchanged, and verified against their expected SHA-256 and size. All eight candidates pass structural validation; see `validation/candidates.json`. Two sheets are accepted in `assets/`: `environment/breakup.png` and `ui/achievement-badges.png` (18 sprites; see `validation/breakup-badges/acceptance.json`). The versions as supplied stay in `candidates/`. The 12 sheets of the other six bear roles are still missing. The archive itself must not be committed.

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

The archive holds eight candidate sheets (54 occupied cells); the second pack target is 22 sheets (168 occupied cells). The remaining 14 sheets are missing. The manifest's `candidate_available` field denotes availability in the starter archive, not current Git contents or approval.

Candidates have known clothing continuity, gait, clipping and perspective limitations. Do not copy them into the final asset directories without review. Structural validation does not establish native resolution provenance, animation continuity, artistic quality or in-game readiness.

After import, `python tools/validate.py --root assets` requires all 22 final sheets and fails until all are accepted. Keep original references unchanged and do not include screenshots or unaccepted candidates in the runtime game asset path.
