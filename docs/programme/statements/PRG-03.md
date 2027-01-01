# PRG-03: Real-time indirect lighting

**State:** DEV increment 3: opt-in native GTAO in the playable Arctic Leap HDR scene (`?debug&gtao=1`, medium/high; no anatomical isolation). Shared visibility mask, existing HDR/depth draw, conservative opaque material admission, scoped context and resource cleanup. The previous synthetic witness now exercises this path. Build, browser execution and matched gameplay pictures for this change are unverified. No radiance transport or default activation.

## Existing foundations

- [AE-05A](AE-05A.md): shared picture pass, contact visibility, exposure and film.
- [AE-05B](AE-05B.md): sky, environment light and shadows.
- [AR-08 GTAO](../../../games/arctic-leap/game/docs/ar08-gtao-review.md): existing native review fixture, not playable activation.
- [Light contract](../../../arctic-engine/contracts/light.ts): linear light and sky share; exposure once.
- Last Ice already uses coloured material reflectance for multi-bounce AO; the shared picture pass only has a scalar brightness proxy and sky share. Neither computes colour bleeding from nearby objects.

## Next increments

1. The reusable [opaque GTAO graph](../../../arctic-engine/picture/opaque-gtao.ts) and opt-in [HDR integration](../../../arctic-engine/picture/gtao-frame.ts) are implemented. Verify actual gameplay with matched captures, especially fur, water, sky, resize and reflection paths; do not activate by default before looking at it. Separate indirect diffuse from direct, emissive and specular terms in the shared lighting contract. Keep compatibility rendering playable. Compare contact visibility and GTAO, not two stacked AO factors.
2. With PRG-01, qualify a native WebGPU screen-space diffuse radiance estimate from linear pre-exposure opaque buffers, using surface depth, normals and albedo, thickness rejection, bounded energy and confidence. Exclude transparent/water/HUD and reflection captures initially. Avoid feedback from already accumulated bounce.
3. Implement persistent world-space irradiance probes with directional coefficients, spatial interpolation, geometry visibility and update budgets. Use scene-owned data and incremental invalidation on lighting and geometry revisions; do not use gameplay collision as a mutable rendering authority. Prevent leaking across walls and hulls.
4. Blend probe/environment fallback and screen-space estimates by validity/confidence instead of summing the same light twice. Test high-albedo snow, ice, dark timber, coloured walls, moving lamps and indoor/outdoor transitions. Reflections and shadow ownership remain PRG-04; history validation, reprojection and disocclusion coordinate with PRG-13.
5. Measure native GPU passes and persistent memory, verify resource disposal and reconstruction, and compare exact-revision matched original gameplay screenshots under unchanged camera, weather, exposure policy, resolution and assets. Report software versus physical GPU separately. Do not claim photorealistic improvement from a shader fixture.

All changes remain DEV; no new renderer, paid service or release action.
