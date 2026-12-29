# WG-02 — WebGPU lifecycle increment 1

Refs #510, #338, #345. Baseline: `0921502765c35076bc4a98b46bc9ed50f2953340`.

The existing GPU-01 recovery probe destroys a detached device, opens another device and verifies a red-pixel witness. It is not a playable-session recovery witness. The existing game pauses on native loss and prevents resume/restart; it still requires exit. This increment changes only frame submission fencing, not startup selection or recovery policy.

- A GpuFrames instance belongs to one device; retirement is irreversible. New submissions are refused after retirement or loss, and capacity is enforced inside draw.
- A late validation or render rejection from an inactive device cannot notify the active gameplay session. Completion cannot increment the retired counter.
- Rejected error-scope promises are observed immediately while the submitted work may still be pending; live validation failures are still reported.
- Future reconstruction must retire the old frame owner before scene disposal, create a fresh frame owner for the replacement device, and fence device-loss listeners and resource preparation callbacks by generation.

Run from the game directory: `npm test -- tests/gpu-frames.test.ts` and `npm run typecheck`. The new tests inject late rejection, stale validation, capacity overruns and asynchronous error-scope rejection. They are deterministic synthetic regression fixtures, not a native GPU loss witness.

Remaining under #510: bounded replacement adapter and scene creation, native loss classification, stage/commit fencing, input/camera/animation restoration, paused state and authoritative score/course preservation, recovery escalation, repeated loss/exit browser evidence. Coordinate WG-01 fallback policy and WG-08 ownership before committing reconstructed resources. Do not close this issue or enable default WebGPU based on these tests.
