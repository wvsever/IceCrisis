# AR-08 — Support-height contact occlusion (first candidate)

Base: `c8bdf2e26c285190f280a2d653c3a8221e1142d3`. Existing stable sun shadow, PMREM sky, planar proxy reflection, and FR2 snow bounce remain in place. FR2-10 PR #795 changes regional evidence tooling, not these material paths.

The TSL snow contact ambient-occlusion term previously used only horizontal ellipses and part depth; compression alone gated by height. A surface at the same X/Z but unrelated elevation could receive the same occlusion. This candidate uses the current support height of each of the six existing parts, including belly/chest, and the existing 0.06–0.14 m compression envelope as a bounded review approximation. No new render pass, render target, geometry, gameplay collision, exposure, or asset change. Existing sole compression is unchanged. The shared legacy GLSL shade is not expanded; its height gating remains a compatibility limitation. Shared node backend uses the same graph wherever supported.

## Qualification outstanding

- Run normal exact-head game typecheck, unit tests, backend-specific checks and existing CI. CPU witnesses cover support height, inactive contacts, invalid inputs and continuous falloff; they do not prove GPU shading.
- Request VPT-01 and FR2-10 matched original PNGs on actual WebGPU and WebGL2 (record whether shared node or legacy backend), fixed model, tick, camera, exposure, quality, and lighting. Capture neutral/daylight and overcast grounded paws, raised paw, climbing and water exit, plus overlapping different-height snow surfaces if available. Use a negative control without support gating on the pinned base; no anatomy edits or lighting changes. Independently inspect same-height contact readability, unintended darkness on other levels, and temporal stability. Compare exact state hashes and original PNG SHA-256.
- Use existing GPU timing instrumentation; report native hardware separately from software CI, including unavailable timestamps. No hardware budget or visual acceptance asserted. No full GI, SSAO, GTAO, SSR or ray tracing implemented.
- AR-04 owns fur transport, AR-05 ocean dynamics, AR-06 ice materials, AR-07 atmosphere, AR-09 optimization, AR-11 integrated quality; FR2-10 owns lighting review. Reconcile additional changes before subsequent increments. No extra heavyweight mandatory CI job.

Later candidates: roughness-aware reflection confidence/fallback, screen-space AO or contact-shadow refinement only after actual matched evidence and measured cost; avoid duplicated scene/probe and postprocessing systems.
