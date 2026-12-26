# Rigged editable-master lifecycle regression

Issue #64. The isolated source-verification CI job creates two synthetic, editable Blender masters
for the polar-bear-cub and arctic-fish contracts. Each has a mesh, UVs,
material, armature, skin weights and an editable action for every canonical
clip. It reopens its own generated master in a fresh bounded Blender process
and exports the same GLB again. Exact byte equality is required. The fixture
then passes canonical validation, isolated Git publication and readback, and
deterministic preview packaging/verification.

These geometric fixtures are intentionally not realistic models, are never
submitted to candidates/, and are not accepted artwork. They prove the
specific editable-master/rigged lifecycle works with the pinned exporter,
not that the production bear anatomy, fish shape, gait or engine performance
are correct. Arbitrary submitted Blender masters remain unopened by this
test; a separate controlled source verification pipeline is still needed.

The JSON evidence binds exact head, source/runtime digests, editable clip
names, bytes and elapsed time. All Blender processes are bounded and
auto-execution is disabled. No private game-engine code is involved.

The lifecycle regression shares the checksum-verified Blender installation with source verification. The independent visual QA workflow is reserved for rendered geometry and contact diagnostics; both remain required evidence, not acceptance.
