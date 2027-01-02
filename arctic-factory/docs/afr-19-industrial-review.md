# AFR-19 — Industrial infrastructure photographic baseline

Status: industrial definitions and estate composition exist in DEV. Original industrial estate baseline retrieved and independently inspected from PR #1403. Candidate visual acceptance pending. Initial source inspection at `a13c2ac21df96e1d50d2b3daa40b108bac4392d1`.

2027-01-02: tanks, containers, the radio mast and the wellhead platform come from [YAML definitions](../definitions/structures/industrial/README.md), proven triangle for triangle against the Python they replace. Halls, silos, process and power plant, a substation and an aggregate plant are new, in AF-INDUSTRY-001. Two faults were corrected after the proof: the sign of the large tank was narrower than its text, and the separator of the wellhead platform hung 0.23 m above its deck. The gravity and jack-up platforms are still Python.

## Existing reusable generators

- `producer/af_producer/structures/platforms.py`: gravity and jack-up platforms and shared process helpers; wellhead now uses a YAML definition; batched bars, I-beams, lattices, ladders, stairs and maintenance galleries.
- `producer/af_producer/structures/station.py`: configurable station modules, wind turbines, solar arrays, pipelines, walkways and generators, among other station equipment.
- `producer/af_producer/structures/kit.py`: common geometry, physical-scale UVs and material metadata. Extend these rather than create a second producer.
- `scenes/AF-LANDSCAPE-002.layout.json`: existing offshore field and water-level platform cameras. The REF operation now declares just these two industrial cases. No new layout placements, meshes, gameplay surfaces or collision changes.

## Industrial estate review

[#1372](https://github.com/wvsever/IceCrisis/pull/1372), [#1379](https://github.com/wvsever/IceCrisis/pull/1379) and [#1383](https://github.com/wvsever/IceCrisis/pull/1383) establish configurable industrial structures and the DEV industrial estate `AF-LANDSCAPE-009`. Reuse these existing definitions and components.

The five existing fixed estate cameras are exposed through the merged REF extension: `estate-overview`, `estate-boat`, `estate-lane`, `estate-plant`, `estate-halls`. They cover composition, shore silhouette, pedestrian-height detail, process equipment and hall facades. An estate-specific review PR uses those same five views with daylight through the existing bounded PR review. The REF operation remains single-view per request, with unchanged quotas, backend validation and trust boundaries. No new geometry or camera placement in this increment.

For a matched local baseline, from `arctic-factory/scenes`:

```sh
source ~/.local/share/arctic-factory/env.sh
"$AF_BLENDER_PYTHON" review_landscape.py --scene AF-LANDSCAPE-009 --out /tmp/afr19-estate-base --cases estate-overview:clear-daylight,estate-plant:neutral-overcast,estate-lane:neutral-overcast
# After a source change, repeat with identical cases/settings and --before /tmp/afr19-estate-base.
```

The earlier implementer reported additional software WebGPU captures in project files. Use the independently retrieved PR #1403 baseline below for this mechanical increment. No additional REF request was necessary.

## Inspected baseline and first mechanical increment (2027-01-02)

Original PR artifact [18466531220](https://github.com/wvsever/IceCrisis/actions/runs/53298670954/artifacts/18466531220), run 53298670954, commit `467430e06f65591173508814394db43234d16dfa`, scene revision `r-58b70b75a10d63d95d5cff7ad46b1e44`. All five original 1920x1080 PNG and receipt SHA-256 values were independently checked against captures.json; actual backend WebGPU (SwiftShader). All five originals opened. The process view image SHA-256 is `91dedfe5e8333f9f2de444c69039c9120049fa205dded2a6589a2fb842529a94`. This is PR evidence, not a REF terminal receipt or PRD acceptance.

Visible defect: motors in the foreground of estate-plant have circumferential ribs resembling bellows, flat end faces and little visible support or coupling detail. Compare the generic mounting arrangement to [ASHRAE centrifugal pumps, chapter 44](https://handbook.ashrae.org/handbooks/S24/SI/s24_ch44/S24_Ch44_si.aspx). Introduce opt-in pump details only for the process plant definition; preserve the legacy offshore geometry by default. Keep skid, pipe endpoints, placement, coarse LOD and gameplay unchanged. Review the same five daylight cases on the candidate PR, especially estate-plant; inspect before claiming improvement. No engineering or safety certification implied.

## Original baseline, before geometry edits

Use an immutable main revision containing the capture route (or the original revision for local CPU execution), and retain it before changing the industrial generators. Start with `offshore-platform:clear-daylight` and `offshore-field:clear-daylight`; repeat in neutral overcast for material inspection. REF `landscape.capture` accepts scene `AF-LANDSCAPE-002`, camera `offshore-platform` or `offshore-field`, DEV, backend webgpu, and the existing three lighting options. See [REF request procedure](../../remote-factory/docs/agent-instructions.md). Retrieve and inspect the original PNGs with receipt verification; do not infer success from a green run.

Local CPU route (from `arctic-factory/scenes`, after the existing cloud setup):
```sh
source ~/.local/share/arctic-factory/env.sh
"$AF_BLENDER_PYTHON" review_landscape.py --scene AF-LANDSCAPE-002 --out /tmp/afr19-baseline --cases offshore-platform:clear-daylight,offshore-field:clear-daylight
# After a meaningful geometry change, keep the same cases and render settings:
"$AF_BLENDER_PYTHON" review_landscape.py --scene AF-LANDSCAPE-002 --out /tmp/afr19-candidate --before /tmp/afr19-baseline --allow-dirty --cases offshore-platform:clear-daylight,offshore-field:clear-daylight
```
For individual parts use the existing `preview_structures.py` and CPU `structures/blender_parts.py` documented in the [producer README](../producer/README.md); inspect `platform_gravity`, `platform_jackup`, `platform_wellhead` and the station-family item IDs returned by `python -m af_producer.structures.items`. Freeze the camera framing as well as lighting for a matched comparison; do not refit a camera to a changed bounding box and call it matched. Record revision, seed, camera, light, resolution, actual backend and original hashes; keep full evidence outside Git according to the root policy.

## Photographic references (links only)

- [Vår Energi Goliat FPSO photograph](https://varenergi.fotoware.cloud/fotoweb/archives/5001-Facilities/Folder%2026/Goliat%20FPSO.jpg.info): offshore industrial visual vocabulary; not a dimensional template for a gravity platform or jack-up.
- [Longyearbyen fuel tanks, Eyewall ZRH](https://commons.wikimedia.org/wiki/File:Longyearbyen,_fuel_tanks_(4053472852).jpg): tank grouping and material reference (CC BY 2.0; verify attribution before any reuse).
- [Longyearbyen Energiverket, Bernt Rostad](https://commons.wikimedia.org/wiki/File:Energiverket_Longyearbyen.jpg): industrial envelope and context.
- [UiT architecture guide, Longyearbyen Energiverk](https://arkitekturguide.uit.no/index.php/items/show/979) and [interior equipment photo](https://arkitekturguide.uit.no/files/show/4466): functional colour differences in tanks, platforms and machinery.

These are prospective comparison references, not claims of rendered visual defects or permission to redistribute imagery. No photos are imported as textures. Check licences if sourcing images or scans for actual asset production.

## Next geometry increments, subject to original baseline review

1. Inspect connections in existing pipe networks, access stairs and supporting steel. Improve only confirmed defects; use compatible existing material keys.
2. Inspect storage and mechanical silhouettes and inventory existing families before adding configurable tank, pump, valve or cabinet components. Preserve metre-scale anchor positions and LOD silhouettes.
3. Inspect station wind/solar installations and building details; coordinate with AFR-02 materials, AFR-09 objects, AFR-15 harbour and AFR-10 captures. Keep visual-only changes independent of collision and game simulation.
4. Test determinism, finite vertices, valid indices, dimensional limits, family option boundaries, LODs and existing scene clearances using the existing fixture suites. Run matched CPU and software WebGPU previews, inspect originals and repeat.

## Limitations of this increment

This GitHub-connected session has no local checkout or Blender executable. The original estate baseline was inspected, but the new pump geometry and regression test have not been executed locally. Candidate screenshots and CI results must be inspected before claiming visual improvement. No production acceptance or gameplay change.

## Pressure-vessel fittings (2027-01-02)

PR #1434 merged after its five green workflows and independent inspection of the original estate-plant candidate (run [53314311125](https://github.com/wvsever/IceCrisis/actions/runs/53314311125), artifact 18473500245). The horizontal separators' flat dark end discs and simplistic upper nozzle caps remain a visible defect. PR #1461 also merged with four green reported workflows, but no landscape capture run was found for its head or merge revision; gas sphere photographic verification is still outstanding.

This increment replaces the flat end disc with a painted neck, metallic flange, gasket seam, cover and twelve fasteners. The existing upper nozzle locations are retained, with a seam and six visible fasteners per cap. Only the horizontal separators and exchangers in the process plant opt in via `detailed: true`; default and upright geometries and LOD1/2 stay unchanged. The small fasteners may extend up to 25 mm above the old cap. These are illustrative visual details, not engineered pressure equipment.

Compare the next original five-view estate capture against the previously inspected estate-plant original; distinguish other merged changes from this increment. Regression coverage checks deterministic positions, finite geometry, nominal bounds and bounded extra triangles, plus exact coarse and upright geometry. Local execution and candidate visual review remain unverified.

## Pipe rack and valve review (2027-01-02)

PR #1503 merged with three successful workflows. Retrieved [run 53326940196](https://github.com/wvsever/IceCrisis/actions/runs/53326940196), [artifact 18478885682](https://github.com/wvsever/IceCrisis/actions/runs/53326940196/artifacts/18478885682), checkout `8db541c2512b3343da3ba3950a4d01a7662f0766`, scene `r-a9058a17fb05f6d3603f52b171412fee`. All five 1920x1080 PNG and receipt SHA-256 values match captures.json; recorded backend WebGPU. The estate-plant original (SHA-256 `50e6e9bbf3fa5e6986044d72a39cff8be978760d96a1a2f4b0c9f07daed2349b`) was opened against the preceding #1434 original: painted bolted vessel covers replace dark discs. Gas sphere supports also appear in this integrated revision, though their small fittings are difficult to resolve at the estate camera distance; no close-up acceptance. Remaining visual defects: solid valve wheel discs, undifferentiated flange rings and angular expansion loop bends.

Opt-in `detailed: true` on the process rack and reusable pipe-run component. Sample existing elbow curves more finely, add flange seams and selective bolt heads, open three-spoke wheels and bonnets. Stem and wheel use a shared perpendicular axis; duplicate adjacent control points are removed in the opted-in path. Retain the original seeded layout, pipe radii, endpoints, default path and coarse geometry for valid paths. Small detail projections can differ. These are illustrative visual fittings, not engineered process equipment.

Regression tests cover determinism, finite vertices, duplicate control points, bounded triangles and LOD preservation. Existing estate PR capture should produce the five matched daylight originals. No local execution or candidate visual claim yet.
