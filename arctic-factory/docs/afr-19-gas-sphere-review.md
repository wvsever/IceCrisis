# AFR-19 — Gas sphere support detailing

## Original baseline

- PR #1403, run [53298670954](https://github.com/wvsever/IceCrisis/actions/runs/53298670954), artifact 18466531220, checkout `467430e06f65591173508814394db43234d16dfa`, scene AF-LANDSCAPE-009.
- Pump candidate PR #1434, run [53314311125](https://github.com/wvsever/IceCrisis/actions/runs/53314311125), artifact 18473500245, checkout `a5ceb080828bd3501849c36ee2d76be6d09faf09`, same five fixed daylight views.
- Both archives' five PNG and case receipt hashes were independently checked against captures.json; original process-plant screenshots opened. Gas sphere columns and diagonal braces are visible, but their foundations and connections lack small construction details. Neither image is an engineering drawing.

## Increment

`sphere-tank` accepts optional `detailed: true`, enabled on the three existing gas-terminal spheres only. Add steel base plates on the existing concrete pedestals, column collars at the shell, brace-node plates, and close-view anchor fasteners and stiffeners. No changes to vessel dimensions, concrete foundations, stair routing, placements, or LOD2 geometry. Default remains false. Geometry is illustrative and not structural or pressure-vessel design guidance.

Review the five original matched daylight cases, especially estate-plant, using the existing scoped PR capture. Compare against the original baseline and document actual visible changes, including any intervening unrelated source changes. The test checks deterministic vertices, finite positions, bounds, triangle count and exact coarse geometry. This connector session has not run the test or candidate renderer. No visual acceptance or release claim.
