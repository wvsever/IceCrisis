# Independent artistic QA — rescuer (Ice Crisis 2.3)

Date: 2026-12-26. Refs #16 and #22. Independent review only; no replacement art, binary modifications, merge or promotion.

## Decision

**Sheet A: ACCEPTED on inspected static/full-resolution and decoded gameplay-scale sequence evidence. Sheet B: ACCEPTED on the same basis.** No material artistic defect established that justifies another redraw. Minor localized contour and gait polish is optional. This is a bounded visual acceptance, not unconditional independent release authorization: continuous normal/slow playback and direct inspection of the full original pack masters were not available to this reviewer. The current exact-head automatic Artwork QA run reports action_required. Keep PR draft and candidate-only until the missing evidence is resolved; do not make further cosmetic changes merely to obtain approval. No promotion to assets/ is authorized by this incomplete gate.

## Revision and binary identity

- Reviewed PR head: `b6e73c3f37c0d0941fe5b1da3ba993a966813113`.
- Main/base: `c02fc38f1bf6f1c3bd8c1e56e5ae9faf5c28f209`. PR was open, mergeable, draft.
- Requested historical head: `7b6e9ba2d78289b03f63a5e9c86cc6913dbca7d3`. Comparison reports current head 11 commits ahead, including main reconciliation and localized seam changes. The historical gait-refinement.json describes a different A blob; the current seam-refinement.json supersedes that report for A. B is unchanged.
- Both exact PNG files were fetched as Base64, decoded, independently hashed (Git blob SHA-1 over header plus bytes; SHA-256 over raw bytes), displayed and inspected. Both hashes match the committed object and current seam report.

| File | Bytes | Git blob SHA-1 | SHA-256 |
|---|---:|---|---|
| candidates/characters/rescuer-a.png | 1024646 | d050338901ad391807dc94e63c602f04e803bfb2 | f2042a61eb038c49088235a16e93f1a617047b7c8c62a79a37c03f97eec95135 |
| candidates/characters/rescuer-b.png | 967137 | bd658870409564ca96725e856af079694970c021 | 242a76a2d7823a28e5db36a3ea26c0bf3af78d0b9a81cf31062bf609bbd88798 |
| validation/rescuer/walking-desktop.gif | 16602 | 04650f0fa2715d342745899d3cc4c94461b7a12b | f648ff6667ec6be83850e1c75a64fab38c22cb18850f90eb971b500400303c31 |
| validation/rescuer/swimming-mobile.gif | 2533 | 939dcaaa6471f4132ed4a2d677efc77d2bd83b64 | 7dbeaa4ae3003685d64f9453a38ac0f4f719da7431d2b9531bc7988021848cd6 |
| validation/rescuer/complete-desktop.gif | 44076 | 215a269e8ee6df8a9e6fbebab4b0ecd1c04b654d | 354eda9a68c2eadea9d01507d7876ed84b4303c931c1ae1d62707532522ac5ff |

The three remaining decoded GIFs were retrieved at the pinned head: walking-mobile.gif (blob 76b4c321539250a217b19cc99a84b4961e3878a7), swimming-desktop.gif (80a81a81b58edaa282b80d207c1ed47b641958fd), complete-mobile.gif (cd85dc83bf6b7d9a70529ab5e866fc718219227b). Their blob IDs were read from GitHub, not independently rehashed. Other committed GIF variants were not independently decoded. Actual GIF LZW frame sequences were extracted and composited into ordered contact strips; this is frame-by-frame inspection with verified timing, **not** a claim of continuous normal-speed or slow-motion playback.

## Independent structural and opacity measurements

Independent PNG IDAT decompression, scanline reconstruction and alpha-pixel analysis (not merely the implementation report): both 1600 x 1200, 8-bit RGBA, 4 x 2, sixteen populated 400 x 600 cells. Required minimum clear margin 20 px, actual A 60 px minimum, B 22 px minimum. All standing walking frames have exclusive bottom y=540; top y=212–214 across walk0–5. All measured bounds and foreground counts match seam-refinement.json. Alpha-zero margins are genuine. Fully opaque foreground ranges 86.51–89.85%; with a separate 5 x 5 nonzero-neighborhood interior definition, alpha <128 represents 0.02–0.23% of interior pixels. No broad foreground washout. Hidden RGB under alpha zero occurs in walk2/3/4/5 (99/326/135/400 pixels); invisible with correct alpha compositing, but clean or edge-dilate appropriately only if engine filtering demonstrates a fringe. Do not globally flatten antialiasing. Source-cell clipping is historical and cannot be reversed by edge processing.

## Individual assessments

ACCEPTED below means the inspected frame is satisfactory on present visual evidence, not that unperformed runtime or temporal checks passed. No blocking material visual defect found.

| Frame | Verdict | Visual evidence / targeted instruction |
|---|---|---|
| idle | ACCEPTED | Stocky adult, grounded heavy boots, cross, orange helmet, blue goggles, radio, straps and backpack; retain. |
| walk0 | ACCEPTED | Near leg forward with heel/sole presentation, rear leg trailing, near glove back and far glove forward; retain. |
| walk1 | ACCEPTED | Leading boot flattens under load, trailing boot lifts; near arm advances rather early but not a material silhouette defect; retain. |
| walk2 | ACCEPTED | Near leg supports body while far boot advances; small angular pale contour below rear hip remains at full resolution after trim (minor cosmetic). If later editing is needed, blend only the local trouser contour, preserving reflective band and boot. |
| walk3 | ACCEPTED | Far boot reaches forward, near leg trails; clearer opposite contact. Leg and sole angle somewhat stiff, minor; do not regenerate. |
| walk4 | ACCEPTED | Far boot under body, near boot lifted behind; distinct loading/recovery silhouette. Near arm resembles adjacent frames; optional counter-swing refinement only if playback demonstrates objectionable stiffness. |
| walk5 | ACCEPTED | Near boot raised ahead of supporting far boot, near glove back. Small angular orange trouser flap under glove remains after seam trim (minor cosmetic); optional localized cloth-edge blending without altering pose. |
| tense | ACCEPTED | Wide stance, crouched knees and fists read as tension; coherent stocky anatomy and equipment. |
| alert0 | ACCEPTED | Hand at radio, second hand down; harness, helmet and cross consistent. |
| alert1 | ACCEPTED | Pointing gesture and open mouth, stable stance and identity; no material issue. |
| cheer | ACCEPTED | Raised fists and open mouth differentiate from alert, equipment retained. |
| jump | ACCEPTED | Compact airborne tuck with visible boot soles, arms forward; deliberate elevated baseline. |
| swim0 | ACCEPTED | Prone right-facing stroke, near arm reaching down, far arm extended, legs trailing; clear horizontal silhouette. |
| swim1 | ACCEPTED | Prone right-facing stroke, near elbow drawn back and far glove extended down/forward, distinct body/leg configuration. Far arm remains leading in both, so a full alternating crawl is not proven; reads as two complementary paddle/pull phases. Do not require a redraw solely for that distinction. |
| sink | ACCEPTED | Backward, seated/falling articulation, open palms and upturned head; distinctly different from dive. |
| dive | ACCEPTED | Forward/downward streamlined articulation, both hands ahead and legs raised; not simply a rotated copy of the horizontal swim silhouette. |

## Animation and visual consistency

The six walking phases are distinct and in the canonical order. Near contact/load (0/1), far advance/contact/load (2/3/4), near recovery (5) establish a plausible alternating gait, with a coherent transition from raised near boot in 5 to contact in 0. Ground baseline is stable. Body/head perspective and lighting are consistent; upper-body counter-swing is limited and hip folds retain minor localized cutout evidence. The two recent localized alpha trims improve contours but do not constitute a newly painted gait. No duplicated gloves or obvious detached major limbs seen. In the actual decoded 64 x 96 desktop and 32 x 48 mobile GIF frames, gait phases are distinguishable; small seams cease to be conspicuous. Walking delays 150 ms x 6 (900 ms cycle). Swimming delays 300 ms x 2 (600 ms cycle). Complete previews 16 x 200 ms. Both horizontal poses have almost identical top bounds (258/259), same facing, and visibly different arms/legs. Bottom bounds differ (463/421) due to articulation. This cannot prove a semantic waterline; runtime should anchor to helmet/head or prescribed swimming pivot rather than the lowest pixel. Ground bounding-box agreement is not a collision or runtime anchor contract.

The directly inspected original game 2.2 introduction labels the orange-helmet, blue-goggle bear as Rescue operator; the mobile screenshot shows the stocky orange character on ice. Current sprites preserve that recognizable identity and mature muzzle, orange suit, reflective bands, white shoulder cross, radio, harness hardware, carabiners, backpack, dark gloves and boots where visible. Occluded details need not appear in every frame. Fur and clothing textures are coherent and detailed; slightly more saturated orange/contrast than the muted developer and cub is role-appropriate. No material duplication, anatomy break or visible broad opacity contamination. Original pack masters (idle-characters.png, 2,105,766 bytes, blob 995892393c42eb4a1ef986da3369d835ea0705d0; action-poses.png, 1,983,828 bytes, blob cbd15838da5958c9bba1b0b90ca758bb387fcdb7) were identified at main but repeated binary retrieval failed. Direct original-master fidelity therefore remains unverified; issue #16's description is historical supporting context, not independent pixel evidence.

## Desktop/mobile and cross-role comparisons

Inspected actual main assets/characters/developer-a.png (f5a0a4105f3473ce7044fbf5e02a927eaa4d685f) and cub-a.png (b2e6190fc9dedefcc92f771b414a6ac0177335bb), plus committed comparison-desktop-dark.png (ce05cf12778e473bfdf0aa4e3142a039a7b9b015), comparison-mobile-light.png (84e8a80d155ea03eb42ac80be7cdfcea0c874025), seam-detail-light.png (3b9aa50a3b1eade4c106e74a22e0ab650c570d68) and decoded six GIFs above. Orange helmet/suit and adult stocky silhouette read readily at both sizes; cub's juvenile head/beanie and developer's elongated anatomy are distinct. At uniform cell scaling the rescuer's visible height appears smaller than the cub and developer. That is a real scale observation requiring role-specific rendering-scale verification, not grounds to distort the approved character anatomy or assume the engine scales identically. Check adult/cub height hierarchy, facing, contact pivot, waterline, jump and dive offsets, filtering and collision geometry in the private engine. Existing game 2.2 screenshots are historical references; all 2.3 comparisons are isolated simulations, not actual runtime captures. No engine execution performed.

## CI, remaining gate and promotion recommendation

- Historical successful exact-head QA run [51918597901](https://github.com/wvsever/IceCrisis/actions/runs/51918597901): job verify completed tests, Artwork Factory and artifact upload. It applies to 7b6e9ba2, not the new A binary.
- Current automatic [51920342648](https://github.com/wvsever/IceCrisis/actions/runs/51920342648) explicitly reports completed/action_required at b6e73c3f; job list empty on retrieval. Do not interpret as a successful run. Independent decoded pixel measurements above corroborate manifest compliance; current canonical CI still needs to run successfully.
- Close the remaining artistic evidence gap with one normal/slow playback of the exact six- and two-frame loops and a direct original-pack master comparison. No need to regenerate or change any bytes unless that check reproduces a material visual defect. If playback reveals a visible gait problem, target only the counter-swing/hip seam in walk2–5 and preserve the original body, equipment and stable baseline. If the exact same artwork passes, approve and promote through the established independent workflow subject to separate runtime scale/anchor integration. A text-only review commit does not alter the two reviewed binary identities; recheck hashes at promotion.
- **No approval of the release/promotion gate yet.** Retain both visually accepted sheets in candidates/, keep #22 draft, and do not close broader #16. No artwork was generated or altered by this reviewer.

Sources: [PR #22](https://github.com/wvsever/IceCrisis/pull/22), [issue #16](https://github.com/wvsever/IceCrisis/issues/16), [current seam report](https://github.com/wvsever/IceCrisis/blob/b6e73c3f37c0d0941fe5b1da3ba993a966813113/validation/rescuer/seam-refinement.json), [historical gait report](https://github.com/wvsever/IceCrisis/blob/7b6e9ba2d78289b03f63a5e9c86cc6913dbca7d3/validation/rescuer/gait-refinement.json), manifest.json and AGENTS.md at pinned main.
