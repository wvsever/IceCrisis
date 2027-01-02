# AFR-22 — Review a decorative composition candidate

Use the existing matched review pipeline, without editing a canonical layout or changing game content. A decoration preview now binds its proposal to the exact expanded baseline layout hash and build profile. The optional `--decoration-plan` flag in build_landscape.py and review_landscape.py appends only rock/plant ground placement records, snapshots the resulting layout and records its SHA-256 in the build report and cache key. The scene descriptor records the external plan's canonical digest in its limitations; this is DEV evidence only.

From scenes/, with the existing CPU setup, first capture the original station (no plan):

```sh
"$AF_BLENDER_PYTHON" review_landscape.py --out /tmp/afr22-station-before --scene AF-LANDSCAPE-005 --cases home-overview:clear-daylight,home-sea:clear-daylight
```

Inspect the actual screenshots and photographs, then select an appropriate cluster region, asset variants and protected zones. For example, the following parameters are illustrative only, not a verified improvement:

```sh
"$AF_BLENDER_PYTHON" -m af_scenes.decoration_preview --layout AF-LANDSCAPE-005.layout.json --built /tmp/afr22-station-before/landscape/built --layer decor-shore-rock --seed 41 --region 1875 380 10 --part AF-ROCK-001 boulder_small_b --part AF-ROCK-001 boulder_small_c --count 4 --keep-out 1880 375 4 > /tmp/afr22-station-plan.json
"$AF_BLENDER_PYTHON" review_landscape.py --out /tmp/afr22-station-after --before /tmp/afr22-station-before --scene AF-LANDSCAPE-005 --cases home-overview:clear-daylight,home-sea:clear-daylight --decoration-plan /tmp/afr22-station-plan.json
```

The plan must be nonempty and contain at most 512 placements. Stale baseline hashes, mismatched profiles and invalid record fields are refused. The existing composer, LOD0 clearance and contract checks still run. The proposed layout is written outside the repo in capture.layout.json; the canonical layout remains unchanged. Do not combine with camera plans, prebuilt packages or game-size package generation. No change to release guards. A plan is an authoring proposal, not proof of safe spacing, complete contact, ecological realism or protected gameplay routes. Review before merging any actual layout changes.

This iteration does not include original station screenshots: REF does not allow AF-LANDSCAPE-005, the original AFR-22 requests were rejected by quota and the local environment cannot fetch the repo or execute Blender. Four focused test cases added; not executed here. The first applied composition still requires original matched images.
