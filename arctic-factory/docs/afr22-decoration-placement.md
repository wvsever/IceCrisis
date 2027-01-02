# Deterministic decorative clusters (AFR-22)

`af_scenes.decoration.propose_cluster` is an opt-in CPU-only layout authoring aid, not a new composer or runtime scatterer. It outputs ordinary explicit structure placement dictionaries. Review the output and append only desired decorations to a copy of the layout; never replace the existing placement list. Existing layouts and authoritative gameplay remain untouched.

Use a region disk around an authored natural cluster (for example rock outcrops), a local layer ID and seed, existing asset/part variants with conservative footprint radii in metres, reserved footprint disks for buildings, roads, paths and prior placements, and a ground-height sampler. Radius must cover the entire actual rotated footprint relative to its local origin. Supply the actual built ground sampler, e.g. `clearance.asset_surface(built, ground_asset_id).top`, and choose a minimum elevation appropriate to the region. Reserve all protected areas explicitly; a disk is conservative and may need to be larger than an object. Multiple clusters need distinct layer IDs and must reserve accepted earlier clusters when they share space. Use existing placement IDs to avoid collisions. Count is a requested maximum, not a guarantee.

The sampler tests the centre and eight perimeter points for finite ground height, minimum elevation and relief; it does not prove complete contact. Run existing layout validation, composition and LOD0 clearance before using results. The fixed, per-layer random stream is independent of other layers, with a bounded 4096 candidate attempts. No artificial variation of fixed infrastructure, automatic geometry changes or game collision.

Run focused tests from scenes/: `python -m unittest tests.test_decoration`. Then run the existing fixture suite and matched review pipeline before applying a layout change. Both offline Cycles CPU and software WebGPU consume the same ordinary scene descriptor after composition; this utility does not itself render.

## Evidence status

Both original AFR-22 baseline requests in the [audit](afr22-composition-baseline.md) were rejected with DAILY_REQUEST_LIMIT. No automatic retries or limit changes. No screenshot evidence or visual improvement is claimed for this tooling-only increment. The first applied cluster must be justified by an original baseline and a matched after capture. Local repository build and Blender are unavailable in the connector-only session.
