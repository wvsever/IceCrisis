# WG-08 — Asset owner and scene-generation borrowers

Refs #563, #588. The game uses this contract for startup, the WebGL fallback and live recovery (`src/game.ts`).

- `ownSessionAssets` holds the one library of a session. `game.ts` loads the models once; `leaseScene` gives every scene its own lease before construction and ends it after teardown, also when the constructor throws. The fallback and the replacement scene borrow the same library and request no files again.
- Exit closes the session: no new leases, and the library is disposed with the last one. A cancelled recovery that is still settling therefore keeps the sources until it is done.
- WebGPURenderer replaces the 8-bit joint indices by 32-bit ones in the source attribute itself. WebGL would bind those as integers, which its shaders reject, and bear and fish would not be drawn. The library keeps the loaded arrays and restores them for the first lease after an idle moment, so a fallback starts from what was loaded. It never does so under an active lease.

- One loaded asset library owns original GLTF resources, including alternate scenes and detached derivatives. Resource identity counts are not GPU allocation counts or byte measurements.
- A session owner retains the library during startup, fallback and native reconstruction. Acquire a borrower before each scene construction; pass the borrower as the create-only asset provider. A detached replacement may overlap the old scene.
- Use the borrower's ownership predicate with SceneResourceCleanup, including the LOD release callback. Borrowed objects must not be released by a scene. Audit domain-specific disposers separately; a protected traversal alone does not guarantee all domain cleanup is safe.
- Release the borrower after scene teardown finishes, including partial-construction rollback. Do not release it before asynchronous work can no longer use the scene. The session owner disposes the library only after all borrowers have released. Premature terminal disposal fails without changing ownership.
- Do not pass a protected scene cleanup callback to terminal library disposal: it would skip owned resources. Use the default release or an unprotected terminal ledger.
- A released borrower cannot create another instance. Direct library.create callers remain possible but are not lease-tracked; the game has none.
- This protects CPU-side source identity, not GPU device allocations or renderer-specific materials/pipelines. Device reconstruction still requires appropriate renderer setup and resource upload.

Tests: `tests/recovery-scene-owner.test.ts`, `tests/asset-borrower-lifecycle.test.ts` and the model requests in `gpu-ci/wg02-live-recovery.spec.mjs`. No hardware memory-stability claim follows from them.
