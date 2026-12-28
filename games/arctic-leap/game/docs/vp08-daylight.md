# VP-08 — Daylight atmospheric coherence

Base: `cf7ac70867a07ebb169d70572be988a45ba6a268`. Game-only increment; no asset or production-authority changes.

## Implementation
- Share a broad, direction-dependent cloud bank between the visible sky, environment illumination and ocean reflection through `SKY_GLSL`. The bank uses two bounded value-noise evaluations only within a narrow positive-elevation band. Existing quality-controlled high cirrus remains dome/environment detail; the ocean intentionally approximates it.
- Replace reversed GLSL smoothstep edges with well-defined increasing-edge expressions. Remove screen-space dither from the PMREM bake while retaining it for the visible sky.
- Keep existing ACES exposure, sun intensity, shadow configuration, solid-object fog, ocean geometry and authoritative simulation unchanged. No new passes, draw calls, textures or network dependencies are introduced by this shader change.

## Evidence and limits
The new browser fixture uses seed 42, medium graphics, the initial aim and configured viewport; it stores a canvas screenshot and measured frame/CPU distributions and per-pass calls/triangles with the observed simulation tick. The capture is reproducible in setup but not guaranteed pixel-identical or tick-identical across devices. The existing browser tests compile and exercise other quality profiles. The fixture is functional evidence, not an artistic threshold or GPU benchmark; compare against the pinned base on equivalent physical hardware before making performance claims.

No numerical performance target is introduced. Actual before/after screenshots, hardware timings and memory measurements remain outstanding. The broad sky layer is not full volumetric scattering, and the analytic water approximation omits fine cirrus. Exposure calibration, solid-object haze alignment, shadows and optional sunset/night/weather profiles are follow-up increments after daylight review.
