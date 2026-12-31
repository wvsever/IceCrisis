# AR-03 — Regional fur dynamics, increment 1

Base inspected: c8bdf2e26c285190f280a2d653c3a8221e1142d3 (#773, FR2-08).
Scope: existing shell coat only; no new asset, anatomy, card geometry, authoritative simulation, gameplay collision, or legacy GLSL modifications.

## Implementation and limits

- CoatHistory consumes one authoritative 60 Hz tick. The two regional response guides use bounded critically damped integration (short and long coat), world velocity and acceleration, root-frame wind, wetness and retained powder. Sampling does not advance history. Recovery snapshots preserve both interpolation endpoints and guide velocities.
- The ambient wind field is a deterministic provisional approximation, not the environment's physical wind simulation. It is suppressed in swim mode. Existing CoatHistory remains the only source of soaking, waterline, drying and powder.
- The native TSL shell vertex graph interpolates the regional guide vectors by existing authored rest-groom length, projects into the tangent plane, scales by strand loft and wetness/powder, and applies a quadratic root-to-tip displacement. Hair direction uses the matching derivative. The maximum guide magnitude is 0.18 of authored loft before local attenuation. This is a conservative local-surface approximation, **not** verified body collision, or a guide-strand constraint solver.
- High quality enables full response, medium scales to 60%, low disables it. Distance fades between 10 and 18 m when a camera is provided. WebGL 2 uses unchanged static coat weathering. Skin and guard cards remain unchanged. No per-strand CPU update, new material, texture, storage buffer or per-frame GPU allocation is introduced by this increment.
- This is a CPU fixed-tick regional reference with GPU vertex deformation, **not** native compute-driven guide simulation. AR-01 must supply the shared compute/lifecycle contract, and AR-02 must supply actual guide IDs, stable roots and strand topology before replacing it with native TSL compute and GPU-to-GPU guide consumption. Do not fork either system. AR-04 retains optical/material ownership; FR2-07/08/09 retain approved rig, groom and material ownership. Coordinate AR-10 snow/environment inputs.

## Qualification

Unit suite: tests/fur-motion.test.ts (bounds, wet/snow response, replay batching, strict admission, snapshot and reset).
Run existing game typecheck, unit and backend-specific browser QA on exact PR head. No passed CI claim until logs have been inspected.

Request VPT-01D/FR2-12 captures using the registered integrated adult Frost DEV revision; if #727 remains blocked, report adult coverage as unavailable. Baseline is the pinned base above; compare exact PR head with identical actual backend, asset hash, groom, camera, light, quality, seed and ticks. Capture idle gust, start/stop, run, launch/landing, swim, water exit and drying at multiple consecutive ticks, dry/wet/snow near and far, with low/medium/high and actual WebGL 2 fallback. Check for tip flicker, silhouette instability, apparent penetration, root motion and no gameplay divergence. Original PNGs and verified manifest required; no visual acceptance is claimed here.

Compute/storage cost for this increment: no separate dispatch or storage buffers, two vec3 uniform values and one scalar; additional vertex graph arithmetic depends on shell LOD and backend compilation. This is an allocation inventory, not measured GPU memory or time. Native compute and GPU timing measurements, physical hardware qualification, guide/card integration, true local collision constraints, clumping mechanics and matched visual acceptance remain open. No new required workflow or release gate is introduced.
