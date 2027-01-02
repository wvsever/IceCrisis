# AFR-17 integrated interior photographic review

Status: DEV capture automation, not photographic acceptance. The cutaways are
original fictional interiors; no reconstruction of Aguilonius headquarters
interiors is claimed. Existing geometry, materials and fixture settings are
the merged implementation, not a measured real-world reference.

## Exact review

Run after the pinned CPU setup, from the repository root:

```sh
arctic-factory/setup_cloud.sh
source ~/.local/share/arctic-factory/env.sh
"$AF_BLENDER_PYTHON" arctic-factory/scenes/review_interiors.py --out /tmp/afr17-review
```

The dedicated **Arctic Factory interior review** GitHub Actions workflow also
runs this command at the exact PR head on a CPU Linux runner. It uses the
existing pinned Blender installation and software WebGPU viewer; no fallback
to WebGL. Manual workflow dispatch is available after merge.

| Parts | Camera | Lighting | Local spotlights | Renderers |
|---|---|---|---|---|
| Office, dwelling, research station, workshop | front34, forced LOD0 | clear-daylight | off | Cycles CPU, software WebGPU |
| Same four | same | polar-night | off | both |
| Same four | same | polar-night | on | both |

24 originals at 960 x 540; Cycles preview 48 samples, seed 1. Builds share
texture cache; no full landscape build is requested. The two packages differ
only in authored photographic lighting metadata at the layout level, verified
before rendering. The off case preserves emissive diffuser appearance: this
is a comparison of local spotlight illumination, not power-off fixture geometry.
The existing review tool validates original PNGs, receipt identities,
dimensions, backend and package hashes. Its night comparison sheet is a
navigation aid, not a replacement for full originals. The workflow retains
the evidence directory (not the generated packages) as a 14-day artifact.

## Independent inspection

Inspect all originals at native size, with particular attention to:

- Floor joints, wood scale, texture repetition, upholstery and edge highlights.
- Furniture proportions, fixture attachment, contact with floors and walls.
- Readability and exposure of each room in both day and night.
- The night-off/on change on work surfaces, floor and nearby furnishings.
- Light spill outside the open cutaway, clipping, inconsistent shadows,
  and renderer-specific defects.
- Any unexpected exterior or non-interior scene changes.

Record asset, camera, lighting, actual backend, exact commit, original image
and receipt hashes, defect description and severity. Reproduce each defect
at the same settings before correcting it. The first successful run is an
integrated baseline; a previous matched baseline is not yet available.
A successful automated capture is recorded as captured-not-visually-reviewed,
never as photographic acceptance. CPU performance is to be measured from
actual run durations, not inferred from triangle counts.

No original interior capture has been inspected in the connector-only
submission that introduced this workflow. Actual daylight transmission
through glazing and physically calibrated interior fixtures remain open.
