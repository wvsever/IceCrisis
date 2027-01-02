# AFR-14 — ship photographic review
Initial increment: establish original reference evidence before changing any vessel generator. No vessel appearance or gameplay change is claimed.

## Existing assets
AF-SHIP-001 contains `fishing_boat` (12 m), `trawler` (42 m), `supply_ship` (70 m), `icebreaker` (104 m) and `rescue_boat` (20 m). The existing `ships.py`, `ships_hull.py` and `ships_details.py` already implement lofted hulls, superstructures, deck fittings, markings, weathering and frozen spray. Improve these, not a parallel ship generator. No ferry or dedicated cargo/research vessel is presently in this catalogue.

The first three are made from [YAML definitions](../definitions/structures/ships/README.md) since 2 January 2027: same places, sizes and colours; heaps of ice and rust runs fall a little differently. AF-SHIP-002 holds their variations and new ships.

## Original baseline
The [ship review workflow](../../.github/workflows/arctic-factory-ships.yml) runs the existing Blender parts renderer on the exact PR head, using the isolated AF-LANDSCAPE-003 structure-review fixture package (including AF-MATERIAL-002 structure maps). The package is built from just the five vessels and review yard, without composing the harbour settlement or starting Chromium; the Cycles renderer uses only its materials and lighting. Capture settings: LOD0, fixed daylight, 24 samples, 640×360 and four CPU threads. It writes 35 original PNGs (front, stern-quarter, both sides, elevated, close-up and water-level bow-quarter for all five vessels), the renderer reports and a SHA-256 manifest. This is a low-cost inspection baseline, not a final photographic render. Review artifacts can be downloaded from Actions; retain important originals outside Git. The current preset set lacks a true stern elevation; use the shared AFR-10 camera improvements (PR #1321) once available rather than adding a second camera system.

Local CPU-only route, from repository root after setting up the pinned Blender:
```sh
arctic-factory/setup_cloud.sh --no-runtime
source ~/.local/share/arctic-factory/env.sh
"$AF_BLENDER_PYTHON" arctic-factory/scenes/preview_structures.py --package-only --profile fixture --lod 0 --out /tmp/afr14-package \
  --part fishing_boat --part trawler --part supply_ship --part icebreaker --part rescue_boat
"$AF_BLENDER" -b --factory-startup --python-exit-code 1 -P arctic-factory/producer/af_producer/structures/blender_parts.py -- \
  --package /tmp/afr14-package/package --out /tmp/afr14-baseline \
  --part fishing_boat --part trawler --part supply_ship --part icebreaker --part rescue_boat \
  --views front,back34,side,left,aerial,near --light clear-daylight --size 640x360 --samples 24 --threads 4 --seed 1
```
For a water-level view, repeat with a separate output directory, `--views front34 --eye-height 1.7`. Use the same light, resolution, samples, seed, camera and backend for before/after. The existing camera presets derive framing from mesh bounds: if a change alters bounds or AFR-10 changes the presets, do not claim a pixel-matched comparison without preserving the original camera transform.

Software WebGPU review uses the existing runtime preview, not Cycles evidence:
```sh
"$AF_BLENDER_PYTHON" arctic-factory/scenes/preview_structures.py --out /tmp/afr14-webgpu \
  --part fishing_boat --part trawler --part supply_ship --part icebreaker --part rescue_boat \
  --views front,back34,side,left,aerial,near --lod 0 --light clear-daylight --size 960x540
```
Use the standard runtime setup and pinned Chromium (see Factory README). Inspect the capture receipts for actual WebGPU and original hashes; never represent a CPU path trace as a runtime frame.

## Photographic references
Visual reference only; do not copy source photographs into the repository or use them as textures without a recorded licence.
- [Royal Greenland fleet](https://www.royalgreenland.com/vessels): fishing vessels and trawlers.
- [Ulstein Energy Empress](https://ulstein.com/references/energy-empress-aftermarket): offshore supply vessel deck and superstructure proportions; not an exact design target.
- [British Antarctic Survey research ship](https://www.bas.ac.uk/polar-operations/sites-and-facilities/facility/rrs-sir-david-attenborough/): polar ship proportions and working equipment.
- [Polar ice trials photographs](https://www.bas.ac.uk/news/rrs-sir-david-attenborough-completes-ice-trials/): waterline, ice interaction and hull appearance.

## Next increment
Open the baseline originals and identify defects by vessel, camera and visible component. Choose the most conspicuous verified defect first; improve existing reusable Python hull/gear geometry and configurable descriptions in coordination with AFR-01, AFR-02, AFR-08 and the structure-description workstream. Preserve the authoritative waterline, anchors, collision, navigation and gameplay geometry; add focused regression tests in the existing structure suite. Render the changed vessel again, preserve both revisions and compare the actual PNGs with appropriate photographs. Expand the photographic set to true stern, overhead and detail cameras through AFR-10; use full-quality Cycles CPU and software WebGPU separately for final review. Additional vessel types are follow-up DEV additions, not existing assets. No TST/PRD promotion or public release.

Status: baseline workflow defined; original renders and tests have not yet been observed.
