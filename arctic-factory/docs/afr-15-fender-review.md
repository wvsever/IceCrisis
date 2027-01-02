# AFR-15 — Iteration 3: tyre fenders

## Verified original baseline

Run [53268618914](https://github.com/wvsever/IceCrisis/actions/runs/53268618914), artifact [18454657323](https://github.com/wvsever/IceCrisis/actions/runs/53268618914/artifacts/18454657323), commit `9a2e7f0f63add0a020ab20d03696c3704b17ee40`, scene revision `r-f824ab62cfcb0252f138f3a98e79f1a4`. ZIP SHA-256 `2a9e14382e6e155ac7f23e0b0668d0de096d72e19330131957f45f16ea08f0d4`. All five original PNGs and receipt files matched captures.json hashes; PNG dimensions 1920 x 1080. Actual forced WebGPU, Google SwiftShader software adapter, no compatibility fallback. No hardware performance claim. Inspected full originals of the quay deck, water-level harbour and overhead.

| View | Original SHA-256 | Observations |
| --- | --- | --- |
| settlement-harbour | e9a5a788c306a3dd568e3a42d0fcd08bcd996d54b417ef5d6bd2aa86411e7c5a | Regular black rings on the timber pier; small mounting details difficult to resolve at this distance. |
| harbour-quay-deck | 80dd10cc79beb544164ac3298f3a9aa47066212012445da3ff93df9dc47c2f76 | Smooth hatch plate, angular shore rock and snow partly obscuring the dock fittings. |
| harbour-overhead | 0dfcfca7fe7657045dd13dcffd3a21eb60cde90d5d23b730d46dcf7e46ac80b0 | Quay and pier arrangement clear; shore access needs separate terrain coordination. |

Reference photographs: [Tromsø fishing boat with fenders and lines](https://commons.wikimedia.org/wiki/File:Troms%C3%B8_%E2%80%93_Bug_eines_vert%C3%A4uten_gr%C3%BCnen_Fischkutters_(1996).jpg), [used tyre fenders in Lysekil](https://commons.wikimedia.org/wiki/File:Tire_fenders_on_tugboat_Terje,_Lysekil.jpg), [Aasiaat harbour](https://commons.wikimedia.org/wiki/File:Aasiaat_harbor.jpg). Reference descriptions support the use of reused black tyres and mooring lines; not a quantitative photographic match. No external image bytes imported.

## Candidate

Pinned main `3ab6135ce71083660de36b3898d5d70cd651caea`. Replace the close-up toroidal tyre section with a continuous bead, sidewall, shoulder and circumferential tread profile, deterministic muted rubber tones and paired rope attachments through the opening. Retain the original radius, axial extent, positions and simplified LODs. No change to gameplay geometry or renderer. The still-open drainage PR #1352 modifies different regions of the same files; do not overwrite it. Regression tests cover finite geometry, bounds, LOD counts, tint reproducibility and both mounting orientations. Run `python -m unittest af_producer.tests.test_harbour_fenders` from producer/ on the configured interpreter.

After candidate CI capture, inspect matched water-level images and a close-up part preview; the baseline water-level framing alone cannot establish tread quality. No candidate images or local test execution yet. Next inspect hatch plates and shore-access transition with AFR-07/16/18. Keep the CPU and WebGPU evidence separate.
