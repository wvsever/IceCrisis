# Phase 2 — headless visual QA

The visual worker accepts only revisions validated in the exact-head structural report. It independently verifies the runtime GLB SHA-256 before importing it into Blender. It never opens submitted .blend files, executes their scripts, writes candidates or promotes assets. GitHub Actions has read-only contents permission, no persisted checkout credential and a bounded job duration. The official Blender 4.5.14 Linux archive is checked against the versioned upstream SHA-256 file at build time (the digest is not yet committed in this repository; no external dependency is required at runtime). CPU Cycles, fixed samples, seed, camera directions and daylight lights are used; exact pixel identity across CPU architectures is not claimed.

## Evidence
- Front, rear, left, right, perspective and elevated rear gameplay-camera views.
- 1024-pixel, eight-angle turntable (APNG plus original frames), topology render, collision proxy overlay, skeleton where present, actual embedded texture previews and color-space labels.
- Eight actual evaluated frames per required/imported clip, APNG preview, per-frame bounds and bone endpoints; imported clip duration is compared with structural evidence.
- Same asset ID revisions validated in the same run share the maximum framing extent; index.html groups corresponding views side by side. Untargeted prior revisions are not automatically rendered.
- JSON binds the runtime SHA-256, Blender version, exact Git head and individual evidence hashes. The procedural tetrahedron smoke test renders an actual generated animated GLB and verifies that the sampled geometry moves; it is clearly marked NOT ARTWORK and never committed under production paths.

## Review
Inspect at full resolution and compare silhouettes, anatomy, weight bearing, gait, foot contact, joint articulation, fur and wetness, UV seams, material plausibility, animation transition poses, fin motion, ice translucency/roughness and cross-asset scale. A wireframe reveals topology but is not a mesh-quality certification. The declared box/capsule is a visualization, not physics simulation. The gameplay camera is a proposed viewpoint, not Keystone footage. The lighting rig is consistent polar-daylight-inspired studio lighting, not a fully modeled Arctic game environment.

Eight frames are a sampled preview, not continuous high-frame-rate animation certification. Reviewers must request denser or actual runtime playback for foot sliding, clipping and contact findings; the current worker does not infer anatomy, detect all deformations or grant artistic acceptance. Material previews use Blender rendering; exact renderer compatibility and color fidelity remain unverified. Comparison only covers simultaneously validated revisions; persistent cross-revision review and independent acceptance receipts are future work. Untrusted GLB parsing is isolated to an ephemeral read-only job but the build runner is not network-sandboxed. Further parser isolation, digest pinning, rendering fixtures for skinning/collision/textures and high-frame-rate gait evidence remain open.

## Resource limits
Four revisions maximum, 240 estimated production render frames, 32 embedded texture previews, 256 bones, four CPU threads, ten minutes per model and 30 minutes per workflow. Fail closed if a batch exceeds limits; split PRs rather than skipping assets. CI generates review evidence, not production substitutes. The private engine remains untouched.
