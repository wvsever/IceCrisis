# FR2-03 — torso-v3 verified rest review and posed qualification

Pinned main 048a92ec59b1f801585a3364fb02a6eb79e93556; #840 merged at 4f31221e7bdac84e14f7e84deb42ea56fc058872. Exact-head [run 52912587118](https://github.com/wvsever/IceCrisis/actions/runs/52912587118) succeeded. Downloaded original [artifact 18309390533](https://github.com/wvsever/IceCrisis/actions/runs/52912587118/artifacts/18309390533), independently recomputed archive SHA-256 `275b83b9a0f57a885e4fe6e0b2373c8bc3ec1ea5a4686e8520f6a7afd74ce108`, verified both master and GLB hashes against assembly receipts and all 24 original PNG hashes, byte lengths and dimensions. Inspected matched side/front/rear clay and side cards-on images. No altered reference photographs or production assets.

| Variant | GLB SHA-256 | Master SHA-256 |
| --- | --- | --- |
| Control | c26580230f6827db20be1b93def0d1fc8791679aba0770b7ba33e98f66d8578f | a0763970ba9437713d764b25150f224da718f5345127c415a65969b41a5e60ab |
| Torso-v3 | 1e3fab1d508ba54e0374f8fef91bbf4a67b944b6605b4fcaab6ce6a65212e855 | 76732f19a51d02699b5004025adbafc7d56e3b2f5216fe4e0170a558e7ee1651 |

Both fresh re-export and structural qualification passed. Measured from the run's actual GLBs in the hash-bound torso-pair.json:

| Station (GLB Z, m) | Dorsal delta (mm) | Ventral midline delta (mm) | Upper width delta (mm) |
| --- | ---: | ---: | ---: |
| -0.30 | -9.48 | 0.00 | +0.57 |
| -0.25 | -6.28 | -0.19 | +0.95 |
| -0.20 | -2.39 | -5.08 | +4.94 |
| -0.15 | -0.56 | -4.01 | +7.90 |
| -0.10 | -0.03 | -2.90 | +6.58 |
| -0.05 | -0.52 | -2.65 | +2.58 |
| 0.00 | -2.59 | -2.64 | -0.00 |
| 0.05 | -5.81 | -0.55 | +0.52 |
| 0.10 | -6.38 | -0.00 | +0.17 |
| 0.15 | -0.64 | 0.00 | -0.00 |
| 0.20 | -0.00 | 0.00 | 0.00 |

Side clay shows a subtly lowered rump/neck root and fuller central body, not a dramatic change. Front and rear views show no gross new discontinuity. Cards-on dark marks remain a separate grooming issue. Max sampled width imbalance 2.603 -> 2.621 mm. Body triangles unchanged (33,838); exported body vertices 22,368 -> 22,351, so topology parity and direct weight correspondence are NOT established. Body collapsed UV triangles remain 0; exact-position boundary/ambiguous edges 450/3 unchanged; UV-discontinuous edges 4670 -> 4601 and local tangent handedness mismatch witnesses 2846 -> 2941, which merit separate seam/UV review (not a visual verdict). Compatibility remains review-required, no blockers listed: geometry/UV, skin binding and regenerated groom differ. Do not infer rig or groom compatibility from triangle counts. The control was regenerated on a later checkout than the registered DEV and has a different runtime digest; only the same-run pair supports causal comparison. No independent anatomical or browser acceptance yet.

## Next qualification: actual posed body

The new read-only workflow downloads the exact original successful matched artifact by run ID and name, checks source receipts and pins both GLB SHA-256 values before Blender imports. It does NOT regenerate the asset pair, alter shared geometry or use registered DEV as a substitute. Reuses the existing PB-02 regional deformation diagnostics for walk, run, crouch and land at approximately 24 Hz, rest-relative to each variant's own mesh. Four fixed overlapping windows: shoulder, thorax, pelvis and neck-root. Captures edge extrema, collapse witnesses, complete triangle strain reports and same-sample comparison deltas. Retains raw reports; no automatic anatomical gate, cross-model vertex IDs, intersection or paw contact verdict. The original artifact expires 2027-01-30; missing bytes fail rather than regenerate silently. Exact-head pose execution pending. The prior run's Blender/CI verification does not imply this new diagnostic has executed.

FR2-01: preserve this exact isolated candidate (revision `345332586e0e9fa92f7d2b1146156230dddaffadec2e78220805d5362c1d016c`) for review, pending motion/rig/groom checks and independent evaluation. FR2-05/06/07/08: review boundary, deformation and groom remapping. VPT-01L/A: browser comparison after authorized integration/registration; #727 remains open. Do not automatically promote or amplify sculpt corrections.
