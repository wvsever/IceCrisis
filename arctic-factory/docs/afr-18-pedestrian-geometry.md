# AFR-18 — Declarative pedestrian geometry

The inspected original baseline recorded in afr-18-baseline-and-connectivity.md
showed disconnected rocky platforms. This increment adds the existing
declarative structure pipeline's settlement-pedestrian generator. YAML
controls route points, width, deck lift, support depth, slope threshold and
timber finishes. The generator produces plank decks, stair treads, risers,
stringers, posts, railings and corner landings. Distant LODs consolidate
flat planks. No competing renderer or gameplay navigation is added.

The original sample settlement-pedestrian-demo uses invented local coordinates,
not a real or sampled settlement route. Preview it via the existing CPU setup:

```sh
cd arctic-factory/producer
$AF_BLENDER_PYTHON -m af_producer.structures.definitions show settlement-pedestrian-demo
$AF_BLENDER_PYTHON -m unittest af_producer.tests.test_pedestrian
$AF_BLENDER_PYTHON ../scenes/preview_structures.py --out /tmp/afr18-pedestrian --part settlement_pedestrian_demo
```

From scenes/, convert a real terrain-sampled report from settlement_routes:

```sh
$AF_BLENDER_PYTHON -m af_scenes.settlement_route_definition --report /tmp/afr18-corridor.json --id village-path --out /tmp/afr18-path
python -m unittest tests.test_settlement_route_definition
```

Review the generated YAML and placement separately. Put the YAML into the
existing definitions tree and the placement into the intended layout in a
DEV branch only after inspecting the route. Add AF-HARBOUR-001 to onlyPlaced
if appropriate, while retaining existing dependencies. Rebuild the scene
and inspect actual ground contact, corner transitions, snow coverage and
rail gaps using matched original Cycles CPU and software WebGPU captures.
No AI imagery. Preserve the baseline and record source revision.

The converter deliberately rejects null routes, overly steep segments and
routes longer than 128 points. It does not force stair geometry where
the proposed tread/riser dimensions do not fit. The 0.25 m deck lift,
1.2 m supports and intermittent rails are visual defaults, not accessibility
or engineering standards; support penetration, corner landings and route
ends require visual and terrain checks. Fixed-height scene placement is
necessary because the sampled elevations are already encoded in the part.

The active settlement layout has not been changed. No render, full producer
build or test execution was available in this connector-only authoring
session. The regression tests are included, not reported as passing.
