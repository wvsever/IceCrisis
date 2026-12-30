# WG-04 — playable native polar night

The unreleased development build admits the existing `aurora` profile to the same native startup and recovery lifecycle as other profiles. Forced WebGPU never silently falls back; automatic selection retains the existing fallback policy. No changes to authoritative gameplay or release qualification.

For explicit local comparison use `?debug&backend=webgpu&quality=low&light=aurora&seed=123` and the identical URL with `backend=webgl2`. Ordinary automatic selection remains the development default.

The mandatory software GPU matrix includes `wg04-playable-night.spec.mjs`, testing canonical assets, observed canvas API, completed main frames, jump, frozen pause state, clean exit, no browser errors or external requests. Screenshots are diagnostic captures, not independent artistic acceptance. Receipts bind to the exact head; missing or wrong-backend evidence fails the coverage contract. This increment adds one isolated browser session per lane; duration has not been measured.

`live-scene.spec.mjs` is mandatory in both lanes as well: it compares the night of the live scene with the WebGL game at low, medium and high quality, and goes through all four lights.

Medium and high were played on the built game with both software backends on 30 December 2026: aurora, overcast, golden hour, daylight and aurora again in one page, each with a jump, a restart and an exit (`qualification/sessions.spec.mjs`, by hand). By day the node materials do not dim fish under water as WebGL does; seen from 1.5 m above the water the fish change a picture by at most 3 of 255 levels in WebGL and 1 in WebGPU, so this stays as it is.

Remaining: matched moving-camera comparisons and the assessment on physical devices. A light is chosen on the title page and holds for a session; the game has no change of light during play. The game remains unreleased; software verification is not release acceptance.
