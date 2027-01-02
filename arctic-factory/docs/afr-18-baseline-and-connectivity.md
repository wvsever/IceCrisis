# AFR-18 — Original settlement baseline and connectivity

## Actual original evidence inspected

Two original software WebGPU captures of AF-LANDSCAPE-002, commit
`3ab6135ce71083660de36b3898d5d70cd651caea`, scene revision
`r-6d0b1ac6df7971b867734c2b06cabfef`, neutral-overcast, 1920 × 1080.
Both archive and PNG SHA-256 values were checked locally against the terminal
REF receipts, ZIP CRC checked, PNG dimensions checked, and both originals
opened for inspection.

| Case | Receipt | PNG SHA-256 |
| --- | --- | --- |
| settlement-overview | [53292708371](https://github.com/wvsever/IceCrisis/actions/runs/53292708371) | 478ed62f2d4b98c3bdbe2630a706ccf2a9f468f7a29f56c3fe9f81bc8e1a8a4c |
| settlement-village | [53295213909](https://github.com/wvsever/IceCrisis/actions/runs/53295213909) | 7823458ece219b1bf2bed5613aebfd33ef24492fdfe17fc6841f3422ace2fb26 |

Originals are in Actions artifacts 18464480507 and 18464951204 (expire
16 January 2027); not copied into Git. This is DEV evidence, not acceptance.

## Observations

The overview has distinct painted timber houses, credible snow and varied
roof details, but no legible continuous access between the rocky building
platforms. The village view shows the large fuel tank competing with the
church and pedestrians would appear to navigate around boulders and abrupt
rock shelves. Prioritize routes and stairs between civic, residential and
harbour locations over more facade repetition tweaks. Do not remove the
mountains solely for this review; terrain ownership is AFR-07. Review the
fuel tank siting with AFR-19 and harbour access with AFR-15/16.

Reference sources (view in place; no photo redistribution or licence
assumptions): [Visit Greenland: Sisimiut viewpoints](https://visitgreenland.com/articles/the-13-best-viewpoints-in-sisimiut/),
[Visit Greenland: architecture](https://visitgreenland.com/activities/architecture/),
[Qoornoq settlement photographs](https://lisagermany.com/qoornoq-settlement-nuuk-fjord/),
[Paamiut walking account and photographs](https://roamancing.com/2024/01/paamiut-southwest-greenland/).
These reference descriptions support varied timber houses and terrain-adapted
footpaths, stairs and connections to the water. Not a reconstruction of any
specific real settlement.

## Corridor planning increment

The latest source at authoring (`f423d202ef4f69c191635a3de126f12219506f98`)
already uses YAML-defined residential collections, unlike the captured
baseline. Do not attribute any later visual difference solely to this work.
Refresh the matched baseline on the current integrated revision.

The opt-in route planner consumes the existing expanded layout, verified
producer metadata and LOD0 terrain height sampler. It searches a bounded
horizontal grid with a slope penalty, excludes water and building envelopes,
samples the midpoint and lateral width, and classifies steep sections for
stair review. It reports no route rather than forcing unsuitable crossings.
The output is a review centerline, not a renderable mesh or gameplay navmesh.

From scenes/, after a canonical full build of AF-LANDSCAPE-002:

```sh
$AF_BLENDER_PYTHON -m af_scenes.settlement_routes --layout AF-LANDSCAPE-002.layout.json --built /tmp/afr18-build/built --start 580 -3018 --end 550 -3018 --out /tmp/afr18-corridor.json
python -m unittest tests.test_settlement_routes
```

The example endpoints are exploratory, not surveyed door or dock locations;
adjust after checking the current footprints. A null result is valid.
The sampling step, minimum height, slope limits and width are artistic
heuristics, not accessibility standards or proof of mesh clearance.
Fixed-height props and game-owned collisions are not included. Generate
actual stairs/boardwalks with existing structure families in a subsequent
increment; check terrain intersection and original matched Cycles CPU and
software WebGPU renders. No active scene, game logic or release state changed.
The route planner regression fixtures are included but not executed in this
authoring session; full terrain execution and new captures are unverified.
