# Non-model asset contract — baseline

All 11 formerly pending IDs now have executable structural contracts. They remain unaccepted until actual artwork, independently verified source provenance, artistic evidence and private-engine runtime measurements exist. Procedural test data must never be submitted as production art.

Use nonmodel.schema.json and manifest.json. The immutable descriptor includes kind, ordered files (role, runtime and source paths with SHA-256), dependencies and layout. Each file is a regular file, distinct name and bounded in size. Compute the revision using validate.cjs revision(descriptor). The existing exact-head dependency and immutability gates apply unchanged.

Material packs (snow, ice, water, fur, wet-surface) require base-color, normal, roughness and metallic maps in that order. Core PBR channel semantics: base color sRGB; normal and scalar maps linear; grayscale roughness and metallic. Separate original PNG masters and runtime maps, with equal aspect and runtime dimensions. Embedded profiles/color management, normal orientation, roughness values and visual realism require independent review. This is a deliberately conservative 8-bit noninterlaced PNG baseline, not a full material graph or renderer compatibility claim.

Splash, foam and snow particles use authored RGBA PNG masters and runtime atlases with declared equal-size grid, complete nonempty frames and playback rate. Splash requires at least four frames. HUD uses RGBA raster master/runtime artwork. These constraints do not certify animation or composition. UI vector masters and complex editable particle graphs require a later contract.

Audio is 16-bit PCM WAV at 44.1 or 48 kHz, with actual decoded sample count, non-silent signal, duration and channel constraints. Arctic ambience is stereo; gameplay sounds include catch, climb, jump, land and splash. PCM master and runtime must agree in channel count and duration. No audio loudness or artistic approval is inferred; encoded formats require compatibility proof.

The tests cover decoding, corruption, transparent/empty frames, malformed audio, dimensions, required roles, checksum and complete candidate layout. Existing Blender visual QA must filter non-model rows; category-specific image/audio QA, optimization and runtime integration remain separate workstreams. The merged publication and acceptance interfaces cover non-model descriptors; use their documented constraints and verify the actual exact-head evidence. No external runtime URIs, script bundles, compression or promotion introduced.
