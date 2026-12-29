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
