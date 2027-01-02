# AFR-20 — Iteration 6: opt-in world-space cloud candidate

DEV, 2 January 2027. Parent `88d7ef7914932b0dfb7b57fc057df01235a8ecec`. [AFR-20 overview](afr20-atmosphere.md), [engine sky candidate](../../arctic-engine/sky/README.md). PR #1453 is merged.

The existing Factory sky projects a noise layer onto view directions. The engine already owns a finite, procedural world-space layer from 650 to 1600 m, with 12 deterministic midpoint samples, front-to-back Beer–Lambert compositing, bounded reach and a local sunlight occlusion approximation. Reuse its marchCloud function; do not introduce another cloud renderer or change the game weather. The candidate is opt-in in the Factory runtime and capture CLI; projected remains the default. Actual WebGPU, including software adapters, is required for volume; reject rather than silently fall back. The candidate's lighting uses the existing exposed cloud radiance and a provisional dim multiplier of 0.65. The solar disc is composited behind the volume. A small coverage gate guarantees no cloud contribution at zero coverage. The visible sky uses the actual camera origin, and PMREM uses a fixed uniform copied from the selected scene camera rather than its internal cube-camera origin. The density field is frozen for reproducible screenshots.

## Matched review

From arctic-factory/runtime, using an already verified fjord package and the same exact checkout for both runs:

```sh
xvfb-run -a node capture.mjs --package "$PACKAGE" --out /tmp/afr20-projected --cloud-model projected --cases fjord-overview:neutral-overcast,fjord-waterline:clear-daylight --size 1920x1080
xvfb-run -a node capture.mjs --package "$PACKAGE" --out /tmp/afr20-volume --cloud-model volume --cases fjord-overview:neutral-overcast,fjord-waterline:clear-daylight --size 1920x1080
```

Receipts and manifests identify the selected cloud model, and capture verifies the receipt against the request. Compare original PNG hashes, adapter, lighting, camera and case timing; inspect cloud silhouettes, depth, horizon seams and solar-disc occlusion against credited photographs. The existing browser test checks the default model and adds one explicit software WebGPU volume capture, plus CLI rejection tests. No screenshot or build executed in this session. No new REF requests after the previously observed quota rejection; the remote capture contract and review cache have not been extended to expose the option. Use the direct capture CLI for this candidate.

Limitations: the engine march is upward-only and does not render a cloud deck below a high overhead camera, or occlude mountain geometry inside the cloud layer. Cloud shadows, full multiple scattering, time-dependent advection, physically calibrated cloud lighting, localized fog banks, Cycles volume parity and software performance qualification are not delivered. The environment samples the same frozen field but CPU sky illuminance remains analytic. No PRD or TST promotion, no visual improvement claim.
