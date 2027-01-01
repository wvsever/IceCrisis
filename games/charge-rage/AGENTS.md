# Charge Rage agent instructions

Read [root instructions](../../AGENTS.md), [engine instructions](../../arctic-engine/AGENTS.md), [factory ownership](../../docs/architecture/factories.md) and [Arctic Factory instructions](../../arctic-factory/AGENTS.md).

- This folder is a DEV planning scaffold; do not treat it as a registered runnable game.
- Native WebGPU first; use shared Three.js WebGPURenderer, TSL and existing engine services. WebGL 2 is compatibility only.
- Never import another game's source. Extract reusable vehicle simulation into Arctic Engine where appropriate; keep game rules local.
- Arctic Factory owns original visuals, environment and prop/vehicle production within existing producer contracts; coordinate reusable vehicle ownership with the factories. No alternate generator or externally generated concept artwork.
- Keep original third-party reference screenshots outside public Git and runtime assets; verify bytes against the manifest and check source rights before use or distribution.
- Keep authentic architectural recognition separate from fictional course geometry and gameplay; no actual equipment interaction. Do not copy Ford logos or exact branded design.
- Keep identity, leaderboard submissions and validation behind Keystone's existing authorized integration; no secrets, real employee records or live workplace data in public Git.
- Do not claim tests, captures, promotion or integration until actually performed. Follow existing DEV policy and merge rules.
