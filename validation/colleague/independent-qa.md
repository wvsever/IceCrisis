# Independent colleague QA — 2026-12-26

Refs #16. Reviewed candidate head `38b4fd02f1bbafc900a4f330f2109091a9a91566` against latest main `c02fc38f1bf6f1c3bd8c1e56e5ae9faf5c28f209`. Disposition: **structurally valid; artistic corrections required; runtime unverified; retain draft and candidate-only.** No new artwork or promotion authorized.

## Binary identity and method
Reopened both actual committed full-resolution PNGs through the GitHub connector, and independently decoded the saved original ZIP with Python/Pillow/NumPy/SciPy. All nine archived artifact lengths, Git SHA-1 and SHA-256 recomputed locally agree with the successful authenticated recovery receipt and committed blob IDs. The source pair is 1920×1088 RGBA, 4×2, 480×544 cells. Sheet A Git blob `6ef462edfd7ab161bbcbb40b7bf50d6d179bb84e`, SHA-256 `6b0266c90ad5c78170df148ba4cd953637613a6366f7cdc64290253fb6839ac9`; B `14ba9e3fda32ef61f936589997b3e1d711e1fb2f`, SHA-256 `560741101d5daf539601193325f13066bb093f2c967477bba9acea9f57c4ab91`. Existing exact-head Artwork QA [51915821602](https://github.com/wvsever/IceCrisis/actions/runs/51915821602) passed. This review rechecks the actual archived bytes tied to those immutable committed blobs; it does not assert that a local runtime can reach GitHub.

## Independent measurements
Canonical frame order; exclusive bounds in cell coordinates; all 16 RGBA cell digests distinct. A margins 34 px throughout, B minimum 28 px. A bottom y=510 for all eight cells; B standing alert0/alert1/cheer also y=510. Fully opaque fraction among alpha>0: A 89.43–91.10%, B 89.55–92.31%. Inner alpha<250 fraction in alpha>0 mask eroded three pixels (cross-neighborhood): A 2.59–3.56%, B 2.16–3.18%. Alpha>=128 eight-connected components: one per cell except swim0/swim1, each with a detached single pixel. Preserve antialiased edges, do not flatten alpha. No output-cell clipping. Source master clipping cannot be ruled out from final bytes.

| Frame | Exclusive bounds x0,y0,x1,y1 | Margin |
|---|---|---:|
| idle | 133,99,346,510 | 34 |
| walk0 | 116,109,364,510 | 34 |
| walk1 | 117,109,363,510 | 34 |
| walk2 | 135,111,344,510 | 34 |
| walk3 | 89,115,390,510 | 34 |
| walk4 | 113,114,366,510 | 34 |
| walk5 | 132,106,347,510 | 34 |
| tense | 107,135,372,510 | 34 |
| alert0 | 105,102,374,510 | 34 |
| alert1 | 90,105,389,510 | 34 |
| cheer | 90,93,390,510 | 34 |
| jump | 94,71,386,455 | 71 |
| swim0 | 28,160,451,373 | 28 |
| swim1 | 30,160,449,364 | 30 |
| sink | 106,119,373,481 | 63 |
| dive | 55,115,425,485 | 55 |

GIFs decoded frame-by-frame: walking 6 distinct composited frames at 110 ms each (660 ms loop), swimming 2 at 240 ms (480 ms loop), complete 16 at 260 ms (4160 ms); all loop indefinitely. Frame uniqueness is not proof of correct biomechanics, nor are these runtime timings.

## Independent visual findings

- **Identity: pass against owner-approved art direction, not original runtime binding.** Both sheets clearly portray an adult olive coat/orange scarf/orange beanie, mature muzzle, gloves and backpack. Compared directly with the actual accepted cub A blob `b2e6190fc9dedefcc92f771b414a6ac0177335bb`, adult colleague has longer limbs, less juvenile head proportion, olive coat and scarf versus cub's navy jacket. The shared beanie/backpack alone does not make them identical. Original idle reference blob `995892393c42eb4a1ef986da3369d835ea0705d0` contains navy beanie/backpack and maritime orange-uniform figures, not definitive proof of the new colleague role mapping. Original role binding remains unresolved. Main has no authoritative game source, rendering config or executable runtime.
- **Walking: conditionally credible, review actual loop before acceptance.** walk0/walk3 show opposing near-arm swings; visible cargo-pocket/boot articulation suggests alternating contacts rather than simple whole-character mirroring. walk1/4 and walk2/5 show down/passing-like phases, but occlusion and changing stride width obscure unambiguous near/far foot contacts. Preserve existing phases unless loop review establishes a material defect. Standing bottom anchor is stable; bounding-box width varies 209–301 px for walking. No actual engine weight transfer or foot sliding test.
- **Cross-sheet costume/geometry: correction required.** A has rounded blue mountain shoulder patch, relatively plain rounded backpack, cleaner brown boots and a more slender side-facing silhouette. B uses triangular patch, differently strapped/buckled bulkier pack, snow-encrusted boots and fuller, more frontal torso/face. Alert/cheer changes read as a costume/character geometry jump from idle/tense. Harmonize patch, backpack, boots and facial/body proportions to A, preserving action articulation. B alert0 foreground area 72,613 px vs A idle 59,409 px (22.2% higher; pose/perspective contribute, not a pure scale measurement); both bottoms 510.
- **Swimming: correction required.** Both horizontal poses have a forward reaching far-side arm and lower/retracted near-side patched arm, with different bend/leg placement but no clearly reciprocal near/far reach. Redraw one stroke with reciprocal arm and leg articulation, maintain head/backpack scale, direction, stable waterline and scarf behavior. Both have top y=160; bottom 373/364 (9px difference). Remove only the two isolated alpha>=128 pixels if correcting the frames. Do not equate box bounds with a waterline.
- **Sink/dive: retain.** Feet-down raised-hand sink versus articulated diagonal head-first dive are genuinely differentiated; both preserve recognisable coat, scarf, beanie, backpack and gloves. Jump/cheer are distinct. No obvious clipping in final cells.

## Remaining gate
Correct cross-sheet model/costume consistency and reciprocal swim mechanics; independently inspect the actual six-phase walking playback, with targeted changes only if needed. Use exact-head Artwork Factory representative desktop/mobile contact sheets against the actual accepted cub and other roles; scale, collision, role binding and playback remain unverified in a live engine. Do not promote or merge as accepted artwork on structural checks alone. The prior publication blocker is resolved. No candidate bytes changed in this review.
