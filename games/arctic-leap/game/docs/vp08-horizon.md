# VP-08 — Directional horizon coherence

Pinned base: `f6575a915460678c3027ba1a73455498c29bfab0`. Follow-up to merged PR #247. The painted panorama previously duplicated an approximate sky formula with different RGB baselines, solar glow and elevation. This creates a directional mismatch where distant water and mountains meet.

Use the same linear clear-sky palette and solar glow in CPU and GLSL. The panorama evaluates the normalized reference ray (rise 0.012); the broad cloud layer now starts above the reference so this ray remains clear. The ocean and distant ice shaders already sample approximately this elevation. This is a common reference, not a claim that every water ray or mountain texel matches pixel-for-pixel: actual view elevation, terrain haze, texture quantization, cloud detail and tone mapping still matter.

No changes to ocean, scenery geometry, scene lighting, film, physics or assets. No extra per-frame draws or textures. CPU reference radiance is evaluated once per panorama column at generation; the existing daylight browser fixture captures the game. Numerical tests cover all azimuths, seam continuity, warm solar glow and the panorama texture range. Actual image comparison and hardware performance remain unverified until measured. Solid-object fog and optional profiles remain separate work.
