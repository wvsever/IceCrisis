# AFR-18 — Settlement composition: review-only variation

The existing AF-LANDSCAPE-002 is an original Greenland-inspired fictional fjord settlement. It already has four small-house variants, a church, community house, farmhouse, harbour and utilities. The existing composer samples the ground below the rotated footprint, rejects excessive elevation range and applies explicit foundation fills. Keep that mechanism and the game-owned collision and simulation. The YAML structure architecture work (PR #1324 at the time of this change) is separate.

This increment adds an opt-in layout authoring tool using the existing part IDs as building descriptions. It redistributes the same inventory across explicitly selected compatible house sites, reducing the proximity-weighted repetition of identical parts. It never moves sites, changes rotations, adds dependencies, changes an active layout or selects a regional style automatically. A different house variant can still have a different footprint, so the normal full composer and visual review must run before adopting any result. The bounded objective is not a measure of photorealism.

## Since then

The ten small houses of AF-LANDSCAPE-002 come from the collection `greenland-settlement` now: ten different houses on the same sites (the last one moved 4 m to fit its plot), so there is nothing left to redistribute there. Another `seed` in the layout deals them out in another order. The tool remains for layouts that place repeated parts one by one; the commands below need the layout as it was at commit `0bf2ac79`.

## Reproduce the comparison

From arctic-factory/scenes, with the canonical CPU environment set up per README:

```sh
$AF_BLENDER_PYTHON review_landscape.py --scene AF-LANDSCAPE-002 --out /tmp/afr18-before --cases settlement-overview:neutral-overcast,settlement-harbour:neutral-overcast,settlement-village:neutral-overcast,settlement-church:neutral-overcast
$AF_BLENDER_PYTHON -m af_scenes.settlement_variation --layout AF-LANDSCAPE-002.layout.json --out /tmp/afr18-candidate.json --radius 60 --slots house-red-1 house-blue-1 house-yellow-1 house-green-1 house-blue-2 house-red-2 house-yellow-2 house-green-2 house-red-3 house-yellow-3
# Inspect the candidate diff and score; in an isolated DEV worktree only:
cp /tmp/afr18-candidate.json AF-LANDSCAPE-002.layout.json
$AF_BLENDER_PYTHON review_landscape.py --scene AF-LANDSCAPE-002 --out /tmp/afr18-after --before /tmp/afr18-before --allow-dirty --cases settlement-overview:neutral-overcast,settlement-harbour:neutral-overcast,settlement-village:neutral-overcast,settlement-church:neutral-overcast
```

Use a new output directory for each run. Inspect full-size original Cycles CPU and software WebGPU images separately, with matched camera, light, resolution and render settings. Compare visible roof forms, facade variation, terrain contact, utility placement, pedestrian space and coastal settlement silhouette with properly attributed regional reference photographs. Preserve original evidence and renderer receipts outside Git according to the large-file policy. Do not equate a better repetition score with a better image.

## Current evidence and limitations

The focused three regression tests passed locally in an isolated CPU-only Python directory; both implementation and test files were checked against their exact Git blob SHA-1 values. This was not a full repository build or CLI integration test. A diagnostic using the ten existing small-house site coordinates and part IDs reproduced the following: at 35 m the baseline score is already zero; at 60 m it falls from 0.072741 to 0.017497 (two swaps, four changed sites). The 60 m radius is an exploratory composition choice, not a measured photographic criterion. No baseline or candidate original was rendered or inspected in the authoring session. The connector's remote landscape capture allowlist currently excludes AF-LANDSCAPE-002; local Blender and a complete checkout were unavailable. Do not label the candidate visually qualified or promote it to TST/PRD. The existing active scene is unchanged. Regional Icelandic and Svalbard style families, streets, terrain-aware layout generation and distant silhouettes remain subsequent work; coordinate with AFR-04, AFR-06, AFR-07 and AFR-16. No new renderer, catalogue, paid service or gameplay contract is introduced.

Focused regression command: `python -m unittest tests.test_settlement_variation` from scenes/. Full scene validation and photographic comparison remain necessary before using a candidate.

## Footprint-aware variation (second increment)

Use the canonical build's actual AF-HOUSE-001 producer metadata with
`--house-metadata /tmp/afr18-before/built/AF-HOUSE-001/house.json --minimum-gap 2`
on the redistribution command (adjust the path to the build output).
The optional guard reads the producer's non-snow LOD0 envelope, rotates it using
the same convention as the existing composer and tests every affected pair,
including unselected ground-fitted houses. For a requested gap of 2 m, an
existing narrower gap must not get smaller; a larger gap must remain at
least 2 m. The 2 m value is an exploratory visual spacing parameter, not
a regulatory standard. The guard may reject all repetition-improving swaps.

The separating-axis gap is conservative for diagonally separated envelopes.
It is not a mesh intersection test, does not account for snow drifts or
other asset types, and does not check terrain height. The existing composer
still verifies ground fit and the full scene must be rendered and inspected.
Use full-profile metadata from the matching build, not a fixture for
photographic decisions. Without metadata the tool retains its earlier behavior
and marks the guard absent in the report.

AFR-15 PR #1331 also extends the settlement capture allowlist. Avoid a
competing workflow or overlapping changes; use its settlement views once
available on main. This increment changes only opt-in authoring tools and
tests, not the existing settlement layout. No original render is claimed.
