# PB-09 — bare skin and coat material partition

Base: `1b8f8669472e66f41083f61b3efdb5d02eb27015` (main, #511). Prior increment #503 merged; its rerun Game QA 52564088916 passed with 740 unit tests, typecheck/build and regular browser suite. The PB-09 live node WebGL fixture passed; its WebGPU case was explicitly skipped in that lane. Software graphics QA 52564089068 passed, but that is not proof this specific PB-09 fixture ran on WebGPU. No physical GPU qualification inferred.

## Defect and correction

Both live material factories forced roughness to 1 after copying the original PBR material, contradicting their bare-region roughness blend. Preserve the authored skin scalar and roughness map; shell and lock variants retain their previous configuration. The skin/fur optical partition now uses dry authored standing height and the existing dark anatomical exclusion, so wet loft does not convert short hair to bare skin and dark pads/muzzle do not receive ivory tint or fur-specific lobes. Fur-specific normal relief and additional snow-bounce scattering are weighted by the same partition. The standard scene lights remain available to bare skin. Powder uses that partition once. TSL and GLSL remain aligned, with a legacy program key revision. No geometry/texture data, binding, backend policy, global lighting, draw budgets or gameplay edits.

The dark-color exclusion is an existing artistic heuristic, not a new semantic anatomical mask. This does not correct geometry displacement where groom data itself is erroneous; coordinate with PB-08 for authored bare regions.

## Verification

New unit assertions cover original roughness scalar/map preservation on both live material factories and legacy shader wiring. Extend the existing live synthetic browser witness rather than create a separate CI lane: dark material with a nonzero groom, zero shell draw/skin offset, matte/gloss comparisons and matched snow rejection. Existing weather, quality, actual-backend and validation checks remain. No actual execution or new screenshots available at submission; CI must verify exact head. Existing approved adult model and card appearance still require independent visual review; no physical GPU measurements or artistic acceptance claimed.
