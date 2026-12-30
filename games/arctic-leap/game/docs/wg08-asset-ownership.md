# WG-08 — Asset owner and scene-generation borrowers

Refs #563, #588. This is an integration contract, not evidence that the game lifecycle already uses it.

- One loaded asset library owns original GLTF resources, including alternate scenes and detached derivatives. Resource identity counts are not GPU allocation counts or byte measurements.
- A session owner retains the library during startup, fallback and native reconstruction. Acquire a borrower before each scene construction; pass the borrower as the create-only asset provider. A detached replacement may overlap the old scene.
- Use the borrower's ownership predicate with SceneResourceCleanup, including the LOD release callback. Borrowed objects must not be released by a scene. Audit domain-specific disposers separately; a protected traversal alone does not guarantee all domain cleanup is safe.
- Release the borrower after scene teardown finishes, including partial-construction rollback. Do not release it before asynchronous work can no longer use the scene. The session owner disposes the library only after all borrowers have released. Premature terminal disposal fails without changing ownership.
- Do not pass a protected scene cleanup callback to terminal library disposal: it would skip owned resources. Use the default release or an unprotected terminal ledger.
- A released borrower cannot create another instance. Existing direct library.create callers remain compatible but are not lease-tracked. Migrate them before treating the guard as a runtime lifecycle guarantee.
- This protects CPU-side source identity, not GPU device allocations or renderer-specific materials/pipelines. Device reconstruction still requires appropriate renderer setup and resource upload.

Integration remains with WG-01/WG-02 and scene lifecycle work. Active changes to game.ts, scene.ts and recovery code were intentionally not modified here. No hardware memory-stability claim follows from these unit tests.
