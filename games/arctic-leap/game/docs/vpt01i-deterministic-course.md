# VPT-01I — Deterministic course and replay contract (#701)

## Reproduction and merged correction

Original exact head `7b8f099c5aaa85ae4397d44a0c52f9256763cfe6`, [run 52760622325](https://github.com/wvsever/IceCrisis/actions/runs/52760622325):
WebGL2 locomotion failed with Unexpected browser course; daylight-low landscape reported
`course.fish.0.center.x: 0.1364264028574259 != 0.15671908977927815`.
This is a static path-centre discrepancy, not an observation of fish at different times.

[PR #692](https://github.com/wvsever/IceCrisis/pull/692) stabilized equal-distance
closest-point selection in `world/generate.ts`. Main also stabilizes incident
edge normals in `simulation/shapes.ts` while keeping the true minimum inset.
The 1e-10 metre tie threshold concerns geometric selection only, not the
existing cross-runtime state comparison tolerance (1e-8). Parallel edges and
vertices may otherwise select different points/normals due to floating-point rounding,
which can change the fish path or a generation acceptance decision.

[Corrected run 52779846436](https://github.com/wvsever/IceCrisis/actions/runs/52779846436)
passed the representative WebGL2 locomotion and daylight landscape lanes,
the WebGL2 anatomy lane, and both engine witnesses. This is not full WebGPU
animation/environment catalogue qualification or independent acceptance.

## Shared contract

- Generate the static course from the requested seed using the ordinary
  gameplay generator and its versioned profile. The seeded generator is
  independent of rendering; candidate iteration and equal-distance tie order
  are part of the current generator behavior.
- Treat floe anchors, drift parameters, fish centers, heading, span, period and
  offset as static course identity. Dynamic fish pose is a function of static
  parameters and authoritative simulation time; never use observed poses as
  static path parameters.
- The replay harness independently generates its Node expectation before browser
  startup, verifies the entire reported course before accepting it, and checks
  tick zero against the independent course. The shared tick oracle advances
  that course, not an observed browser course. DOM-derived controls are checked
  against the canonical tape before use. Existing continuation semantics and
  capture catalogue assertions are preserved.
- Every replay tick uses the simulation's fixed DT. Rendering, warm-up,
  compositor pacing and GPU completion must not advance authoritative time.
- Compare complete course structures and per-tick state; preserve exact discrete
  identities and the existing numerical comparison contract. Do not mask actual
  geometric changes with broader tolerances or replace independent expectations
  with browser values.
- The current capture manifest hashes the exact JSON serialization of the
  observed static course and state. These hashes are byte identity receipts,
  not a claim that different JS runtimes must emit bit-identical floating-point
  encodings. Same-runtime exact serialization is tested; cross-runtime
  equivalence is separately checked by the existing divergence comparison.
  Any future versioned canonical hash format must explicitly specify numeric
  representation and migration rather than changing existing receipt semantics.

## Qualification outstanding

Run the new regression and exact-head game QA; then coordinate with A/D/E to
capture representative locomotion and daylight-low landscape on both actual
rendering backends, preserving independent plans, original PNGs and failure
diagnostics. H independently reviews the resulting evidence. Do not close #701
solely because this regression or a previous representative run passes.
