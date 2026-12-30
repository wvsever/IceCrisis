# WG-04 — playable native polar night

The unreleased development build admits the existing `aurora` profile to the same native startup and recovery lifecycle as other profiles. Forced WebGPU never silently falls back; automatic selection retains the existing fallback policy. No changes to authoritative gameplay or release qualification.

For explicit local comparison use `?debug&backend=webgpu&quality=low&light=aurora&seed=123` and the identical URL with `backend=webgl2`. Ordinary automatic selection remains the development default.

The mandatory software GPU matrix includes `wg04-playable-night.spec.mjs`, testing canonical assets, observed canvas API, completed main frames, jump, frozen pause state, clean exit, no browser errors or external requests. Screenshots are diagnostic captures, not independent artistic acceptance. Receipts bind to the exact head; missing or wrong-backend evidence fails the coverage contract. This increment adds one isolated browser session per lane; duration has not been measured.

Remaining: night-specific ocean reflection and attenuation, fish and landing readability, medium/high night quality, matched moving-camera visual comparisons, dynamic profile transitions and representative physical-device review. Coordinate the remaining optical work with WG-05 and admission diagnostics with WG-01. The game remains unreleased; software verification is not release acceptance.
