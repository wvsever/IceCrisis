# Geometry-backed decoration previews (AFR-22)

The [decorative cluster authoring aid](afr22-decoration-placement.md) now has a read-only command using the actual built asset geometry. It derives conservative origin-relative radii from verified LOD0 GLB bounds, including offset parts, and reserves already authored (including collection-expanded) structures, fills and terrain clearance anchors. The output is a JSON proposal on stdout, not a scene change.

Example invocation from `arctic-factory/scenes/` (illustrative region, not a visually accepted placement):

```sh
"$AF_BLENDER_PYTHON" -m af_scenes.decoration_preview \
  --layout AF-LANDSCAPE-005.layout.json --built /tmp/afr22-station-before/built \
  --layer decor-shore-rock --seed 41 --region 1875 380 10 \
  --part AF-ROCK-001 boulder_small_b --part AF-ROCK-001 boulder_small_c \
  --count 4 --attempts 64 --max-relief 0.1 --min-height 0.1 \
  --keep-out 1880 375 4 > /tmp/afr22-proposal.json
```

Choose the region and explicit additional keep-outs only after looking at the original reference scene and photographs. Paths, gameplay corridors, glaciers, ecological suitability and camera sight lines are not inferred by this tool. The current command supports only AF-TERRAIN-001 land scenes without gameGround and rock/plant variants. It validates the expanded candidate layout, does not overwrite the source, and reports a shortfall rather than forcing unsuitable placements. It does not prove complete contact or collision clearance; compose and run the existing LOD0 checks on a reviewed candidate. Inspect matched original Cycles CPU and software WebGPU screenshots before adopting it.

Tests: `python -m unittest tests.test_decoration tests.test_decoration_preview` from scenes/. No new renderer, generator or schema. The original AFR-22 baseline requests were rejected by quota; no photographic improvement is claimed in this tooling increment. No existing environment was edited.
