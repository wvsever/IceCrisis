# PB-05 — Contact cushion and claw contour increment

Baseline: 7adf3218eb663af4ff638bd399861247b8ea8e07; follows merged PR #494. The approved runtime GLB remains unchanged. This is a sculpt refinement of the procedural producer, not a new adult model approval.

## Changes

- The exposed pad dome is flatter through the intermediate rings, suggesting a broader contact cushion. The existing radial footprint, lowest point, outer attachment ring, winding and triangle count are preserved. This applies to digital, main and heel cushions; their existing distinct outlines remain unchanged.
- Claws now follow each toe's knuckle-to-tip direction with restrained lateral curvature. The first two path samples (root and root tangent), sagittal curve, nominal forward reach, original taper, attachment joint and 20-claw count are preserved. Left/right placement still uses the original mirror.
- The dimensions remain author-space sculpt controls, not measured adult polar bear morphometry or biomechanical compression data.

## Verification

New producer tests compare the new pad surface to the original analytical ring heights and attachment perimeter, verify nondegenerate triangles, and compare each claw centerline with the original sagittal profile. Existing heel embedding and claw floor-clearance tests still apply. The test does not demonstrate post-decimation attachment integrity, rendered material appearance or deformation under load.

Review exact-head generated Blender and GLB, fur-off and fur-on dorsal/plantar and lateral paw close-ups, standing/crouch/launch/landing/swim poses. Check for detached pad surfaces, exposed seams, claw interpenetration, plausible contact and preservation of the planted sole. Coordinate eventual individual digit deformation with PB-06/07 and integration with PB-11; no new rig channels or authoritative collision changes are introduced. External images are not stored or reproduced. The current production stop and exact-model owner exception remain in force.
