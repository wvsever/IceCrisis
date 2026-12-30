# WG-02 — WebGPU lifecycle increment 1

Refs #510, #338, #345. Baseline: `0921502765c35076bc4a98b46bc9ed50f2953340`.

The existing GPU-01 recovery probe destroys a detached device, opens another device and verifies a red-pixel witness. It is not a playable-session recovery witness. The existing game pauses on native loss and prevents resume/restart; it still requires exit. This increment changes only frame submission fencing, not startup selection or recovery policy.

- A GpuFrames instance belongs to one device; retirement is irreversible. New submissions are refused after retirement or loss, and capacity is enforced inside draw.
- A late validation or render rejection from an inactive device cannot notify the active gameplay session. Completion cannot increment the retired counter.
- Rejected error-scope promises are observed immediately while the submitted work may still be pending; live validation failures are still reported.
- Future reconstruction must retire the old frame owner before scene disposal, create a fresh frame owner for the replacement device, and fence device-loss listeners and resource preparation callbacks by generation.

Run from the game directory: `npm test -- tests/gpu-frames.test.ts` and `npm run typecheck`. The new tests inject late rejection, stale validation, capacity overruns and asynchronous error-scope rejection. They are deterministic synthetic regression fixtures, not a native GPU loss witness.

Remaining under #510: bounded replacement adapter and scene creation, native loss classification, stage/commit fencing, input/camera/animation restoration, paused state and authoritative score/course preservation, recovery escalation, repeated loss/exit browser evidence. Coordinate WG-01 fallback policy and WG-08 ownership before committing reconstructed resources. Do not close this issue or enable default WebGPU based on these tests.

## Increment 2 — bounded replacement lifecycle (baseline 1b8f8669472e66f41083f61b3efdb5d02eb27015)

`RecoveryLifecycle` is a backend-independent generation fence for one recovery incident. The detached GPU-01 recovery witness now uses it, including replacement-device initialization and a validated first picture. A ready device records its native loss reason and message; intentional disposal does not create a loss incident. Native `destroyed` does not imply intentional application shutdown: the existing owner phase is the authority.

- Prepare owns all partial resources and rolls back on rejection; a resolved candidate must own its cleanup.
- Publish must be synchronous and atomic (throw before taking ownership). It must not trigger reentrant lifecycle actions. Only the current generation may publish; the successful caller owns disposal.
- The detached probe permits two sequential attempts within a 15-second incident deadline, still subject to the existing 20-second overall probe deadline. A timeout/cancellation is terminal; no overlapping replacement attempt is started while a native operation might still finish. Late candidates are disposed, never published.
- Diagnostics retain phase, generation, attempts and the last failure. Repeated successful incidents require the current generation; failure or cancellation requires a new owner. No fallback is selected.
- Tests: `npm test -- tests/recovery-lifecycle.test.ts tests/graphics.test.ts`; existing native probe witness remains synthetic/offscreen, not live gameplay recovery.

Live scene reconstruction is deliberately not yet wired: coordinate WG-08 #507/#535 on candidate asset/scene disposal and WG-01 #534 on admission requirements. Next increment must prepare a separate scene and verified first frame, then transfer ownership without resetting simulation; preserve pause state and rebuild input against the new canvas. No change to production activation or game state.

## Increment 3A — detached replacement-scene preparation (baseline bc2a947b1163e849e9f5aef627e5ac72b26ed5cd)

`prepareRecoveryScene` is the concrete native device / scene preparation boundary for the live recovery lifecycle. It opens a distinct strict WebGPU renderer, reuses WG-01 device requirements, acquires a per-attempt source owner, constructs the scene inside a detached staging element under the existing native environment validation, and verifies a first picture at a frozen copy of state, previous pose, aim prediction and camera. It requires a completed presentation counter, not just a resolved render promise, and a clean native validation scope. The first frame uses zero presentation delta. No simulation tick is stepped and no active canvas is touched.

The source owner must provide constructor rollback and terminal release, including unpublished assets. Candidate disposal is idempotent and always attempts native renderer disposal. Cancellation interrupts the replacement device, not the old one; acquisition/render work retains its own cleanup until settled. A timed-out lifecycle must not launch overlapping native work. No source owner may share disposable assets with the old scene without an explicit borrowing contract.

**Integration gate:** WG-08 PR #564 adds explicit source ownership but remains open; it does not yet update SceneView's disposal to honor borrowed resources. WG-01 PR #542 changes game startup in parallel. This increment intentionally does not edit game.ts, loader.ts, scene.ts or CI, and does not activate live recovery. Once the source/scene owner contract is reconciled, call this helper through RecoveryLifecycle, retire old frames and listeners, install a fresh input owner with preserved aim, publish only the verified canvas/scene, preserve state/score/course and explicit pause, and qualify actual loss/repeated exit. Presentation history (fur/weather, effects, animation, obstruction) is not restored by the frozen first frame alone.

Synthetic regression tests: `npm test -- tests/recovery-scene.test.ts tests/recovery-lifecycle.test.ts`; then `npm run typecheck`. The tests use mock native devices and structural scene owners. They do not prove a real replacement GPU frame or qualify live gameplay. Actual software-WebGPU browser evidence and physical GPU review remain required.

## Increment 3B — live native session handover (baseline c53eac508443b18c943b7516f87b34435193958a)

PRs #567, #564 and #542 are merged. On active native loss, retire the old frame owner and remove native callbacks, suspend simulation and input, and show a recovery panel. Reuse the same course, authoritative state, previous bear, moment tracker, score, furthest progress, follow-camera owner and aim. Prepare a separate verified scene and synchronously replace only the game canvas, input and rendering owner. Reset frame-clock accounting, never game state; recovery leaves the player paused (or restores an ended panel). Late callbacks are fenced by owner identity and generation. Exit cancels pending recovery.

One replacement attempt with a 60-second incident deadline is a conservative reliability choice, not a measured physical-device latency target. No automatic WebGL fallback on live loss. A failed/timed-out attempt escalates to Exit rather than restarting or silently changing backend. Initial and replacement libraries are private; the terminal source/scene cleanup ledger deduplicates resources passed through that ledger. Constructor-failure cleanup tracks source/clone roots and retires the device; unreachable partially constructed domain resources are not independently attested. WG-08 #589 shared-borrower integration is deliberately not assumed; #574 lazy native scene construction is a parallel change requiring reconciliation if it lands first.

The browser witness destroys the observed actual native gameplay device after pausing, checks distinct canvas/device, frozen state/score/aim/camera, validated presentation, resume and exit. The WebGL lane is an explicit negative control, never native recovery evidence. Browser and synthetic tests require exact-head CI. This increment reconstructs animation from authoritative mode/stride and camera intent; continuous blend/effect/weather history and repeated or mid-flight loss evidence remain separate qualification work. No physical GPU qualification or release acceptance asserted.

## Increment 4A — CPU presentation continuity (baseline 208b252837ad37e61a164fd37ed636c06a09f0af)

Live handover #595 is merged. A fresh CoatHistory previously had cursor zero and rejected all ticks after a mid-game recovery. Preserve its exact cursor and both committed samples; the next fixed tick is accepted without fabricated events. The bear's clip snapshot transfers action times, convex blend weights, flight/landing/catch timing, stride, simulation high-water mark and pending bite flags. Compatible clip names and durations are required; do not silently map different assets. Snapshot values are same-session CPU data, not GPU objects or serialized persistent save files (Infinity sentinels must survive).

Scene history also transfers body pitch, snow support, flotation and related smoothing, camera obstruction recovery fraction, landing target and released cue state. Restore after ownership of the detached SceneView is established but before its first validation frame. If restore throws, the detached candidate remains subject to ordinary rollback. Effects pools, random stream positions, secondary-motion solvers, fish dodge history and held-fish wall-clock lifetime remain open; do not claim exact visual continuity. Parallel #574/#592/#613 changes touch related paths, so merge against the actual latest main and reconcile if needed.

Regression tests exercise nonzero coat cursor continuation, detached snapshot isolation, interrupted airborne clip blend continuity and incompatible asset inventory rejection. Exact-head tests and physical loss qualification remain required.

## Increment 5 — one asset library per session (#588)

Startup, the WebGL fallback and live recovery now borrow one library through a lease per scene, as described in [the ownership contract](wg08-asset-ownership.md). This replaces the private libraries of increment 3B: a recovery attempt loads no models, and its rollback ends its lease without touching the sources of the scene that is still shown.
