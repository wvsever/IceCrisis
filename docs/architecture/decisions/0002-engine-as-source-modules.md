# 0002 The engine is a folder of source modules

**Context.** Five games have their own `package.json`, lockfile and build. `games/common/` already shares TypeScript source by relative import, with `dedupe: ['three']` in Vite and `paths` in the TypeScript configuration. That works for two games, in the browser build, in tests and in servers that Node runs directly.

**Decision.** `arctic-engine/` works in the same way. Games import a file of a module by relative path, with its `.ts` extension. There is no npm workspace, no published package and no build step. The engine has a `package.json` of its own only for its own tests and type check. Every game and the engine pin the same exact version of `three`.

**Why not the others.** A workspace means one lockfile, so each dependency change would touch and test all games. A published package needs versions, a registry and a release for each change. An import alias does not work in the servers, which Node runs without a bundler.

**Consequences.**
- Engine source may only use TypeScript that Node can strip (`erasableSyntaxOnly`), because servers import rules and networking from it.
- Arctic Leap and Last Ice need `allowImportingTsExtensions` before they can import from it. AE-01 adds it.
- Never run a game's build with an `arctic-engine/node_modules/three` that differs from the game's. `dedupe` covers the bundle; the engine's CI covers the version.
- A change in the engine reaches all consumers at once. The [CI strategy](../ci-and-regression.md) runs the affected ones.

**Look at it again** when a game has to stay on an older engine for more than a few weeks.
