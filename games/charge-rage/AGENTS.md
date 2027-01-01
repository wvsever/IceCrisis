# Charge Rage agent instructions

Read [root instructions](../../AGENTS.md), [engine instructions](../../arctic-engine/AGENTS.md), [factory ownership](../../docs/architecture/factories.md) and [Arctic Factory instructions](../../arctic-factory/AGENTS.md).

- The game runs: read its [README](README.md). `src/sim/` is pure and decides the score; nothing in `src/view/` may. Raise `VERSION` in `src/sim/run.ts` whenever the same keys would give another score.
- `src/sim/yard.ts` and the layout AF-LANDSCAPE-006 hold the same places. Change both; a test of the Factory's scenes compares them.
- Native WebGPU first; use shared Three.js WebGPURenderer, TSL and existing engine services. WebGL 2 is compatibility only.
- Never import another game's source. Reusable vehicle simulation lives in the engine; keep game rules local.
- The Arctic Factory makes the office, yard and chargers, and the 3D Factory the pickup and the bears ([decision 0009](../../docs/architecture/decisions/0009-charge-rage-and-vehicles.md)). No alternate generator or externally generated concept artwork.
- Keep original third-party reference screenshots outside public Git and runtime assets; verify bytes against the manifest and check source rights before use or distribution.
- Keep authentic architectural recognition separate from fictional course geometry and gameplay; no actual equipment interaction. Do not copy Ford logos or exact branded design.
- Keep identity, leaderboard submissions and validation behind Keystone's existing authorized integration; no secrets, real employee records or live workplace data in public Git.
- Do not claim tests, captures, promotion or integration until actually performed. Follow existing DEV policy and merge rules.
