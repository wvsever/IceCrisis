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
  against the canonical tape, but the oracle advances using the planned controls
  only. A replay must start or continue from the expected state and advance
  exactly one authoritative tick per control. Existing capture catalogue
  assertions are preserved.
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
  Replay startup additionally records schema-1 canonical static-course SHA-256
  receipts (planned and observed) in its identity: recursively sorted object
  keys, ordered arrays, exact finite ECMAScript JSON numbers (negative zero
  encoded as zero), and a profile/schema envelope, hashed as UTF-8. These
  hashes are exact byte identity, not a tolerance-equivalence claim; the
  continuous comparison and exact discrete identifiers remain authoritative.
  Existing raw capture hashes and manifest schemas are unchanged.
- Successful shared visual captures retain an additive schema-1 replayWitness in
  capture-run.json: independent planned and observed static courses, the exact
  recorded tape, its effective canonical oracle tape digest, and planned and
  observed state digests at each capture case. The Node oracle independently
  replays from spawn and compares the full checkpoint state before accepting
  the receipt, including exact discrete tick/floe/score fields. The verifier
  can reconstruct the witness using a freshly generated course at the exact
  checkout and matching runtime. Raw course, tape and observed state digests
  are checked against the existing capture receipt. This is simulation evidence,
  not screenshot-byte authenticity or artistic acceptance.

## Qualification outstanding

Merged #734 passed [simulation CI](https://github.com/wvsever/IceCrisis/actions/runs/52789800493),
[game QA](https://github.com/wvsever/IceCrisis/actions/runs/52789800516) and
[software graphics QA](https://github.com/wvsever/IceCrisis/actions/runs/52789800541).
[Run 52792541583](https://github.com/wvsever/IceCrisis/actions/runs/52792541583)
also passed the bounded WebGL2 locomotion and landscape lanes and both engine
witnesses. Merged #755 passed all exact-head checks, including
[simulation QA](https://github.com/wvsever/IceCrisis/actions/runs/52828494833),
[game QA](https://github.com/wvsever/IceCrisis/actions/runs/52828494894),
[software graphics QA](https://github.com/wvsever/IceCrisis/actions/runs/52828494935)
and [both engine capture witnesses](https://github.com/wvsever/IceCrisis/actions/runs/52828494869).
Merged #780 passed all 17 exact-head checks, including [simulation](https://github.com/wvsever/IceCrisis/actions/runs/52845700488), [game QA](https://github.com/wvsever/IceCrisis/actions/runs/52845700494) and [both engine witnesses](https://github.com/wvsever/IceCrisis/actions/runs/52845700491).

Downloaded original engine artifacts 18280834430 (WebGL2) and 18281570639 (WebGPU), exact head `7bdefb0e629b79ad4032c780011319c2cb97c248`. Both ZIP CRC checks passed; all eight original PNGs (four per backend) decoded at 1920x1080 and matched recorded SHA-256 and length. First/second replay witnesses matched exactly on both backends. Recomputed raw course/tape/state and canonical course hashes from the first receipts matched. Maximum absolute planned-vs-observed course number difference was 5.551115123125783e-17 at course.fish.0.center.x. This is bounded engine evidence only, using the legacy model, not an independent rerun of the Node oracle outside hosted CI.

Run [52845169844](https://github.com/wvsever/IceCrisis/actions/runs/52845169844) passed both daylight-high lanes, WebGL2 locomotion-qualification and WebGPU locomotion-side-left (different case inventories). Camera batching failed with sameState=true on both: WebGL2 samePixels=false and WebGPU sameModel=false. These remain B/C presentation/provenance concerns, not a demonstrated simulation divergence.

The matched replay comparator requires an independent exact case inventory, checkout, regenerated course, equal build/model/environment and actual backend identity. It revalidates each retained witness and exact cross-backend state/tape consistency without asserting equal PNG pixels. It is not a replacement for artifact integrity or independent acceptance. New comparator CI is pending; coordinate with A/D/E to
capture representative locomotion and daylight-low landscape on both actual
rendering backends, preserving independent plans, original PNGs and failure
diagnostics. H independently reviews the resulting evidence. Do not close #701
solely because this regression or a previous representative run passes.
