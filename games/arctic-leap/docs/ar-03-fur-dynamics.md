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


## Increment 2 — native regional compute witness

Base: 70ba77696fcb2d68d2ad3308a19d1d3544cf99a6, after AR-01 #801 and AR-03 #811. The eight reported workflows for #811 succeeded; this is not physical hardware or visual acceptance. AR-01 #825 is a concurrent witness-coverage follow-up; this increment does not change its receipt or shared service.

`fur-motion-compute.ts` registers a native TSL compute workload with the existing admitted `NativeCompute` service. The CPU reference and native solver share the same fixed-tick forcing function (wind, acceleration, yaw and weather). Two regional records each contain offset.xy and velocity.xy, with two more records for previous offsets. GPU integration uses the same critically damped closed-form step and bounded projection as the CPU reference. Only forcing uniforms are updated on the host. The solver rejects stale or missing ticks. The storage node is available for a future GPU consumer; no native handles are extracted or copied across Three internals.

The optional solver reserves 64 logical storage bytes per instance (plus uniforms and renderer internals, not included in that accounting), with one two-guide compute dispatch per accepted tick. No per-tick readback or completion fence. This is intentionally a small native correctness witness, not a measured optimization: two CPU guides may be cheaper than dispatching a kernel. The expected benefit comes when scaling to real guides. Do not select a global session budget here; the fixture owns its isolated 4096-byte ceiling.

The strict native fixture executes 360 ticks across ice, launch, swim, climb and dry states and compares both endpoints and velocities to the CPU reference at five checkpoints; a second solver initialized from the CPU snapshot at tick 150 is compared at tick 360. Comparison tolerance is 0.0001 (float32 versus CPU double precision); not bitwise cross-backend determinism. Expected logical reservation is 128 bytes and 570 TSL submissions across both instances. Readback is limited to these diagnostic checkpoints. GPU CI records actual backend, adapter identity, numerical samples, validation errors and accounting in ar03-native-fur-guides.json. Run with GPU_CI_BACKEND=webgpu npx playwright test --config playwright.gpu-ci.config.mjs fur-motion-compute.spec.mjs. Results must be inspected at the exact head; no success or hardware timing is asserted on submission.

The playable shell still uses the merged CPU regional history. Do not dispatch the prototype per rendered frame or replace that path before AR-02 provides immutable guide roots and topology, AR-14 agrees on shared reservations, and the real consumer demonstrates GPU-to-GPU sampling, tick ordering, reset/recovery, actual native render captures and budget benefit. WebGL 2 remains static weathering. The fixture tests reconstruction from a snapshot on the same renderer, not device loss; AR-01 owns the device lifecycle. Full body collision, local strand constraints, wet clump mechanics, visual comparison and physical GPU profiling remain outstanding.
