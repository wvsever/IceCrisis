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

## Iteration 2 — deck winch cable winding

Baseline evidence: [successful run 53267160994](https://github.com/wvsever/IceCrisis/actions/runs/53267160994), checkout `7c285a5cd102a85e225508bfa884fadc6929e599`, artifact [18453657215](https://github.com/wvsever/IceCrisis/actions/runs/53267160994/artifacts/18453657215), ZIP SHA-256 `9153e5d83ecba5215acdd819c97b26476d59cb1f57419bc91c01ed1ae104f1c6`. All 35 original PNGs were opened in seven-view contact sheets; image SHA-256, byte length and 640×360 dimensions were independently verified against the archive manifest. The five vessels have recognizable silhouettes and extensive deck gear. Close views still show dark bridge glazing, simplified deck machinery and sharply bounded icing; hull redesign is not justified by this evidence alone. The 640×360 images cannot resolve fine cable lay reliably, so the specific winch defect was confirmed by inspecting the producer: three straight strips over a smooth cylindrical rope pack rather than wound cable.

The shared `winch` generator now uses a continuous, flange-contained helical outer rope layer at LOD0, with deterministic pitch, a supporting packed core, and a bounded vertex count. LOD1/2 retain the previous smooth cylinder; mounting, flanges, motors, hulls, waterline and gameplay geometry are unchanged. This is a representational outer winding, not a cable simulation or reconstruction of a particular winch. Reference: [Kongsberg Maritime trawl winches](https://www.kongsbergmaritime.com/products/deck-machinery-and-handling/Winches-and-windlasses/fishing-vessels/trawl-winches-fishing/) (wire spooling gear and controlled winding), and [Royal Greenland Kaassassuk equipment](https://mag.hookandnet.com/2025/08/05/2025-08kaassassuk/content.html) (operational deck equipment context). No reference imagery copied into assets.

New regression tests exercise the actual vessel winch dimensions, deterministic helix and mesh, flange clearance, radial envelope and LOD complexity. The existing ship workflow is triggered by the generator change; compare its original output to the pinned baseline, prioritizing the trawler deck and smaller boats' bow gear. If the visual effect is too small to resolve, use higher-resolution close-ups in a subsequent bounded review. No post-change render or full test result is claimed until actually inspected.

## Iteration 3 — bridge pantograph wipers

Winch follow-up: [run 53279306646](https://github.com/wvsever/IceCrisis/actions/runs/53279306646) succeeded at PR #1360 head `74da10c40b0c05695a11de6592fddebe989bf11a`; all four PR workflows passed. Original artifact [18459110932](https://github.com/wvsever/IceCrisis/actions/runs/53279306646/artifacts/18459110932), ZIP SHA-256 `c513a46d26556f8574f901f33399ed3f4872e8cd5e1f4924f147c5c363aead56`. Both archives were independently checked for ZIP digest, manifest entry hashes, byte lengths and 640×360 PNG dimensions (35 images each). The paired trawler views show comparable overall silhouettes; at that resolution the cable winding itself cannot be reliably distinguished. The framing is bounds-derived, so these are paired views rather than guaranteed identical camera transforms.

The trawler bridge close-up also shows the need for improved close-range glazing details. The previous wiper uses a random angled reach without explicitly fitting the squeegee endpoints to the glass polygon. The reusable `pantograph_layout` and revised `wiper` use the actual pane corners, bounded parked position, parallel arms, frame-side pivots, a connecting linkage and a vertical blade contained in rectangular or tapered glazing. The squeegee and spine remain close to the glass plane. The approach is based on [Hepworth marine pantograph systems](https://b-hepworth.co.uk/marine-wiper-systems/pantograph-windscreen-wipers/) and [Solarglide marine pantograph systems](https://solarglide.com/products/pantograph/); it is a visual approximation, not an animated or mechanically qualified installation. Shared glass optics remain with AFR-01; no new material or renderer is introduced. Existing LOD1/2, hull, collision, navigation and buoyancy remain unchanged.

Regression tests cover pane containment, linkage parallelism, glass offset, deterministic mesh and LOD omission. Compare new original captures with run 53279306646, particularly the trawler and supply ship bridge. A higher-resolution component view may be required to resolve the detail; the new tests and post-change captures are pending verification.

## Iteration 4 — coherent bridge optical backings

Wiper follow-up: [run 53293003857](https://github.com/wvsever/IceCrisis/actions/runs/53293003857) passed at PR #1407 head `0f2bb21fc8c143aa2cfb778d364745cc9bd5c9b7`; all three triggered workflows passed. Original artifact [18464482298](https://github.com/wvsever/IceCrisis/actions/runs/53293003857/artifacts/18464482298), ZIP SHA-256 `b66c0edc5ad615acc30313dc7a16d54d01e129ed79685fcac88d421ddbc1fb3c`. Both this archive and the preceding winch archive were independently checked for image hashes, byte lengths and PNG dimensions (35 each). Inspection of paired near views of all five ships shows the new wiper linkages most clearly on the rescue boat. The bridge glazing remains nearly black across much of the trawler, supply ship and icebreaker; the existing backing design gives adjacent panes independently randomized sightline heights and a broad dark top strip.

The shared maritime bridge backing generator now partitions a pane into a low console, coordinated far-window bands and horizon, narrower individual structural posts, a shorter head strip, and an occasional small dim console display. Wall-level keyed heights align adjacent panes; per-pane keyed detail retains variation. The far-window colours are modestly lifted to provide a visible distinction between exterior daylight and shaded interior. Every patch is nonoverlapping and confined to the actual tapered or rectangular pane, including the screen. No true transmission or physical bridge interior is claimed: this is an improved encoded backing for the existing AFR-01 dielectric material, without shader or material changes. Cabin optics, distant LODs, hull, collision, buoyancy and gameplay geometry remain untouched.

Tests cover normalized coverage, pairwise nonoverlap, bounded emission, shared sightlines, deterministic mapping and polygon area on tapered panes. Review new original near views against run 53293003857, checking whether the bridge is more legible without resembling a luminous display or a painted-on horizon. The new CI and render evidence are pending; no verified visual gain is claimed.

## Iteration 5 — thickness-dependent frozen spray

Bridge follow-up: [run 53315969392](https://github.com/wvsever/IceCrisis/actions/runs/53315969392) succeeded at PR #1446 head `afb642a78c2e5d2b30839df5913e2142115a8eca`; all three triggered workflows passed. Original artifact [18472944187](https://github.com/wvsever/IceCrisis/actions/runs/53315969392/artifacts/18472944187), ZIP SHA-256 `443322dfc486f949af08a96891350dd5a619e4a2a9ef7570db3d4bb7617b4203`. Both this archive and the preceding wiper archive were independently verified against their 35-image manifests, including byte lengths, SHA-256 hashes and decoded 640×360 PNG dimensions. Paired near views of all five ships show better bridge-window definition on the trawler, supply ship and icebreaker; the backing is still an optical approximation rather than a modeled room.

The rescue boat and trawler near views also expose abrupt white frozen-spray borders. Inspection of `crust` and the existing Cycles ice shader reveals that the old wear value (.89–.95) is above the shader's entire milky transition (.08–.5), regardless of coating depth. Thus even a near-zero-thickness rim is treated as opaque, air-rich frost. The new `spray_optics` encodes signed coating thickness in metres: thin glaze retains the underlying hull/cap paint tint and a low milky cue; thicker accretion gradually approaches frost tint and high milkiness. The 2–55 mm transition is an artistic calibration for this existing material, not measured optical constants or an icing-load prediction. This applies to shell-edge and deckhouse-foot crusts, not snow drifts, rail icing or the shared ice shader (AFR-05 ownership). Existing geometric displacement, mask, waterline, hull and gameplay remain unchanged.

Regression tests cover monotonic optical encoding, substrate preservation, grid broadcasting, deterministic output and unchanged crust geometry and snow optics. Compare the next original near and water-level views against run 53315969392, especially the rescue-boat orange/white transition and dark trawler hull. Review both CPU Cycles and software WebGPU when available; the material remains an opaque visual proxy, not true transmission. New CI and captures are pending.
