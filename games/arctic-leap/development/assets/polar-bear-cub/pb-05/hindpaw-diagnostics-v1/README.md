# FR2-06 — exact-master hindpaw diagnostics

Pinned main `c6e1f86b2d8852da7cc5ad1241e75a40f1bcfd32`. Refs #668, #727, #771, #790. No change to anatomy, rig, contact tests, grooming, game, stage pointers or approved assets.

## Evidence reviewed

Exact-head #790 [run 52846351479](https://github.com/wvsever/IceCrisis/actions/runs/52846351479), all seven workflows successful. [Artifact 18281211705](https://github.com/wvsever/IceCrisis/actions/runs/52846351479/artifacts/18281211705), expires 2027-01-29 22:03:28 UTC. Retrieved the original ZIP; SHA-256 `1983b543f1fc51c30329f8f71fff9e23c120717ec686796cd290ea3b80a8a01c`, clean CRC. Independently decoded all 24 original PNGs (512x512), checked byte counts and SHA-256 against both receipts, verified both master/GLB pairs and camera/light/source-receipt equality. The correction executed once (174 field evaluations), heel probe -0.003 m, both protected probes zero. Fresh export/structural CI passed; compatibility is **review-required**, including body/coat geometry, UV correspondence, grooming and skin binding changes. These are offline regenerated drafts, not stage revisions.

Original paired hindpaw, rear, side and forepaw images inspected (12 PNGs). A shallow side crease appears in the corrected clay hindpaw; rear paw outline remains almost identical, and dorsal digit separation is not established by this angle. Groom patterns differ even away from the corrected geometry after regeneration. Do not equate pixel differences with anatomy or better fur.

| Pair | Original baseline PNG SHA-256 | Original candidate PNG SHA-256 | Mean absolute RGB channel difference / 255 levels |
| --- | --- | --- | ---: |
| Hindpaw clay | 534c006a84035363c6461b65ff2e2ef6c90eadd74e3cf9f06cf44fe54875a212 | 98da8466f564f93eea57c622827ed3f65ea843c778f249d936dbfa48f7024252 | 0.3735 |
| Hindpaw cards-on | 4aa80b8f5f7b10cb42890c2dc956deed89f1e3af1cd0c22e547f021d4cb8aa3c | dd7d5048854cb1192b01a544a351d3fecf5d3a78641ee6da92fc4f92568fa945 | 3.7364 |
| Rear clay | 9ea91d9e60ac1c1c7e08afedd26f9222894b79392cf02413b2f1581cd1f1ca89 | 4fef8b1af660a090467a4f111de3696c348c78c90c12350753f05ba75cc64e00 | 0.0149 |
| Rear cards-on | c858840f4b6a9acacb207853d0fe843cf01dd4a238c9f6884ff62b4da8bb98fc | 23541fe6d0f5075f8673a052a6f9ae873a1c2b421926c0dadeb5dd617ab96322 | 0.8101 |

Whole-frame pixel metrics (including background) are descriptive only, not a threshold or acceptance verdict. The two GLB identities and source hashes are pinned in render_diagnostics.py. Do not recommend hindpaw-contour-v1 for shared integration solely on this evidence. Do not amplify the field to hide the crease or blindly increase paw size.

## Next bounded experiment

Retrieve the same immutable original #790 masters through read-only Actions. No regeneration; verify exact source and GLB hashes before opening, recheck after rendering. Use the existing neutral review helper for close paired rear, both fore-oblique digit views, both dorsal views and paired underside; render clay, shaded cards-off and shaded cards-on for each (36 original PNGs). Match camera and lights; bind original and diagnostic PNG hashes in the receipt. The underside is a rest visualization, not a contact or pad-attachment test. New workflow execution/inspection pending. The source artifact is time-limited; fail closed if expired, rather than silently regenerate. FR2-07 owns pose/contact checks, FR2-08 investigates distal card artifacts, FR2-01 owns stage integration. Keep #668 open; actual registered adult browser gameplay evidence and independent review remain necessary.
