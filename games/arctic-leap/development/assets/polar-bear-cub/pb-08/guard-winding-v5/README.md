# FR2-08 — guard winding v5

Review-only successor to #773 and #757. Base inspected: c8bdf2e26c285190f280a2d653c3a8221e1142d3. No shared producer or runtime changes.

## Verified evidence

- [Original guard review run 52829994658](https://github.com/wvsever/IceCrisis/actions/runs/52829994658), artifact 18275630267. Actual v4 guard GLB SHA-256 eda5b746f8e4fa0e6c2a54c5b7a795863c2d4a626a116f3832d12d20d9faae4f.
- [Cause isolation run 52841413705](https://github.com/wvsever/IceCrisis/actions/runs/52841413705), [artifact 18277029664](https://github.com/wvsever/IceCrisis/actions/runs/52841413705/artifacts/18277029664), exact PR head 48fabd7a510f09a9a4682350c57546225a186fac. All seven exact-head workflows passed. Archive SHA-256 cfe0a9ce2f6eab67877d7780f2a236fcbf7e3f2151e9b3d7f4c528d772d44d73, CRC and all 12 original PNG digests, byte counts, dimensions and original comparison hashes verified. Inspected all three matched view sets.
- Face: the sharp throat triangles persist when normal or roughness/metallic inputs are neutralized, and disappear with uniform base color. Route the baked base-color contribution to FR2-09 and craniofacial owners. Do not remove the entire coat texture; precise texture/UV cause still needs investigation.
- Side and hindpaw: shadow suppression reduces some darkening but leaves conspicuous card roots; color neutralization and soft alpha produce little improvement. Do not disable shadows or change the runtime alpha ABI as a speculative fix.
- Actual exported GLB: all 13,800 guard triangles have geometric face normals opposite to the averaged stored shading normals (dot product approximately -0.998 to -0.482); only 4 of 33,838 body triangles show negative alignment. Guard material uses MASK and is not double-sided. The producer's triangle order is inconsistent with its outward reference normals. This is a concrete structural finding, not yet proof that winding is the sole visual cause.

## Intervention

Keep the entire v4 source recipe. Reverse the second and third corners of each guard triangle and permute the corresponding per-corner UVs identically. Preserve positions, normals, skin weights, card root distribution, budget, regional grooming, body, textures, material and rig. Fail closed if the author-space baseline is no longer uniformly reversed or has ambiguous/degenerate faces. This is a review-only component and not a change to the shared producer.

Synthetic tests cover reverse, no-op control, exact UV correspondence, preservation of inputs, already-oriented/degenerate cases and invalid UV payload. Exact-head workflow generates matched control/winding source and GLB drafts and 36 original PNGs using the existing v4 review profile. Verify author-space array hashes, actual export orientation (control all negative, candidate all positive), triangle-corner position/UV/skinning correspondence, material, matched camera/light/geometry receipts, independent re-export, structural validation and compatibility receipt. Existing compatibility review requirements remain in force. No stage selection or registration.

## Acceptance and coordination

Inspect actual cards-on, cards-off and clay outputs after CI; quantify darkening and silhouette changes and check protected anatomy. Compare WebGPU and WebGL 2 dry/wet and LOD behavior using the authorized staged build with FR2-01 and FR2-09. Do not claim photorealism, runtime acceptance, improved performance or promote the component based only on positive orientation. Coordinate affected boundaries with FR2-03–07. Existing performance owners retain optimization responsibility. This experiment uses the established two-build qualification pipeline; actual elapsed time and visual result pending.

The previously verified diagnostic artifacts expire 2027-01-29. Use original lossless bytes for reviews; never substitute recreated evidence. Refs #773, #757, #496, #770, #727.
