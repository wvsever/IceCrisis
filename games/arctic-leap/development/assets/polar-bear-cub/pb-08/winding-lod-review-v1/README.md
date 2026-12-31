# FR2-08 — verified v5 winding disposition and LOD handoff

Pinned main 70ba77696fcb2d68d2ad3308a19d1d3544cf99a6. Refs #805, #773, #794, #788, #727, #770, #496. Workstream-scoped DEV qualification; no integration or stage pointer modification.

## Actual v5 evidence

[Run 52847406788](https://github.com/wvsever/IceCrisis/actions/runs/52847406788), [artifact 18282295608](https://github.com/wvsever/IceCrisis/actions/runs/52847406788/artifacts/18282295608), exact head 65c12b586f0ea500a8d6c4319401c0b76dde1407. All seven workflows succeeded. Downloaded archive SHA-256 d77087db4e4435b3cd7cce6d16d1b3469eae035b17ac5aee4924f6ab2650c328, verified ZIP CRC, all 36 PNG hashes/sizes/dimensions (512x512), inspected six matched views. Qualification: 13,800 reversed guard triangles before, zero after, exact corner correspondence; candidate min dot +0.48208. All six cards-off and all six clay RGB pairs pixel-identical. Broad dark streaks dramatically reduced across chest/flank/rear; fine dark roots remain in hind/forelimb close-ups. Coat looks softer with guard fringe retained. Throat marks persist; separate FR2-09 atlas coverage fix #794 is merged, but not applied to these bytes. Do not equate offline improvements with runtime or independent artistic acceptance.

Card-associated darkening counts: decoded 8-bit RGB, Rec.709 weighted cards-off minus cards-on >20 (whole frame, includes genuine shading and silhouette changes).

| View | Control | v5 |
|---|---:|---:|
| Side | 3421 | 164 |
| Front | 4021 | 465 |
| Rear | 3526 | 264 |
| Forepaw | 2748 | 407 |
| Hindpaw | 10949 | 1672 |
| Face | 60 | 0 |

## Integration handoff

Recommend v5 rather than progressively shortening fur. Exact review-only Factory revision 008b6b87ab7afcb6a50731b07a5147ce95d02e56ff51b91dba2471b9b4d681a2, master SHA-256 b07d91db50ce2064cba66b99c072e713c51bfc5b7b4ebef9cb771bff9174f619, GLB SHA-256 b3b39e10ae1f2d4c695dc1c630b4e252cf38fcc0c9c67dc1b531b3d4c7bb8a34. Artifact expires 2027-01-29. Preserve original bytes. Compatibility is review-required for geometry/UV correspondence (no blockers); v5 receipt independently checks triangle-corner UV/position/skinning correspondence, not animation, LOD or artistic acceptance. FR2-01 owns integrated assembly, stage registration and component composition with #794 and other verified corrections. Do not register this isolated revision automatically.

## LOD qualification

Existing registered adult integration derivative report rejects simplification of the 13,800 guard triangles on sampled surface deviation and shading normals. Do not loosen those limits to force reduction. This scoped workflow retrieves the original qualified v5 master/GLB, checks pinned hashes and calls the existing Factory derive_lods.cjs and verify CLI. No Blender regeneration, new simplifier, runtime change or new geometry proposal. Inspect each effective global LOD via existing modelAt/unpack: positive guard orientation, valid indices and unchanged vertex count. Report triangle count, dot bounds, index digest and whether full source indices are retained. Synthetic fixtures check winding, reversal and rejection of degenerate/tangent triangles. Any inverted or ambiguous derived triangles fail. A retained full-detail guard surface is a valid result, not a measured performance improvement. Exact-head test and derivation execution pending at submission. Actual staged WebGPU/WebGL2 dry/wet/snow, camera-distance transitions and motion captures remain required (FR2-01/VPT, FR2-09, AR-03/04 and performance owners).
