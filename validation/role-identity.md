# Character identity reconciliation — issue #16

Status: complete candidate pairs for project-manager and lead; independent QA and runtime-owner confirmation required.
Evidence snapshot: main commit `30606e61702eab20c273a2ade0990d51b423f345`.

## Role names corrected in assets/ (2026-12-26)

The four misnamed final sheets now have their own role name. The PNG bytes are unchanged.

| New path | Old path | Git blob SHA-1 |
|---|---|---|
| assets/characters/auditor-a.png | assets/characters/project-manager-a.png | 0f9abed3e0b0406886c1e352680cec49e97c6436 |
| assets/characters/auditor-b.png | assets/characters/project-manager-b.png | 116ff96a714b4fad900f01eac2faf5d76f4ae95a |
| assets/characters/project-manager-a.png | assets/characters/lead-a.png | c3987a0ecba52c6ea90f22dc54ddd992efa6e2c0 |
| assets/characters/project-manager-b.png | assets/characters/lead-b.png | bae184e0645a2ac8e6412ea5a13fed865b676199 |

There is no final lead sheet now; the headset lead is in `candidates/`. Correct names are not artistic acceptance. The text below and older reports describe the earlier paths.

## Authority and mapping

The labelled six-character introduction in [desktop-chromium-02-introduction.jpg](../references/game-2.2/desktop-chromium-02-introduction.jpg) identifies the first six designs in the original [idle artwork](../references/pack-2.3/characters/idle-characters.png). The [action artwork](../references/pack-2.3/characters/action-poses.png) independently supports wardrobe continuity. Coordinates below are one-based row/column in the original idle sheet, not animation indices.

| Manifest role | Original cell | Identity | Authority |
|---|---|---|---|
| developer | R1 C1 | Glasses, navy hoodie/parka, orange trim, backpack | Explicit Developer label |
| project-manager | R1 C2 | Glasses, orange tie, pale shirt, fur-lined dark jacket, ID lanyard | Explicit Project manager label |
| rescuer | R1 C3 | Orange rescue suit, helmet/goggles, cross emblem, harness, radio | Explicit Rescue operator label |
| auditor | R1 C4 | Glasses, burgundy tie, charcoal overcoat, clipboard | Explicit Auditor label |
| consultant | R2 C1 | Sunglasses, thick scarf, dark overcoat | Explicit Consultant label |
| lead | R2 C2 | Headset and boom microphone, navy operations jacket with orange trim, no tie | Explicit Operations label; alias to lead inferred from manifest, pending runtime owner confirmation |
| cub | R2 C3 | Orange knitted beanie, dark puffer, backpack; retain smaller stature | Consistent with prior cub acceptance, not explicitly labelled in intro |
| colleague | R2 C4 | Orange maritime jacket, anchor-emblem cap, binoculars, radio and reflective trim | Remaining distinct design by elimination, provisional until owner confirmation |

Operations is a visual identity, not a ninth canonical role. The proposed alias is lead -> Operations; do not introduce new manifest keys without runtime-owner confirmation. Colleague and cub must not share the beanie identity. Maritime colleague must be visually distinguishable from the helmet/cross rescuer. No reference artwork is modified.

## Root cause and correction

[PR #11](https://github.com/wvsever/IceCrisis/pull/11) explicitly states that orange tie/ID was interpreted as lead and burgundy tie/clipboard as project manager. The labelled introduction contradicts both assumptions. The two current final PM files actually depict the auditor, as independently inspected in issue #16 and this reconciliation. [PR #13](https://github.com/wvsever/IceCrisis/pull/13) likewise explicitly assumed the beanie character was the colleague; this overlaps cub.

Preserve accepted artwork byte-for-byte. The two existing orange-tie sheets are copied by Git object identity to candidate project-manager paths, not regenerated or re-encoded. The original final lead and PM paths are intentionally unchanged; the QA gate prohibits promotion or overwrite. Do not select the rejected final PM files for release. They remain historical evidence.

| Candidate path | Source path | Verified Git blob SHA-1 |
|---|---|---|
| candidates/characters/project-manager-a.png | assets/characters/lead-a.png | c3987a0ecba52c6ea90f22dc54ddd992efa6e2c0 |
| candidates/characters/project-manager-b.png | assets/characters/lead-b.png | bae184e0645a2ac8e6412ea5a13fed865b676199 |

Both complete PNG byte streams were retrieved in Base64, decoded and independently hashed using Git's blob header and SHA-1 in the connector runtime. Both match their existing Git objects; PNG signature, 1728 x 1200 dimensions, 8-bit RGBA (color type 6) verified. Prior PR #11 reports 4x2 layout, 32 distinct cells across four sheets and >=27px clear margin; issue #16 independently decoded the relevant original PNGs. Current visual inspection confirms eight visible poses per sheet and the correct PM costume. This is not a new alpha-pixel or gait validation run.

Canonical A row-major: idle, walk0, walk1, walk2, walk3, walk4, walk5, tense.
Canonical B row-major: alert0, alert1, cheer, jump, swim0, swim1, sink, dive.

## Operations / lead candidate implementation

The lead now has an independent visual identity: headset and boom microphone, navy winter field jacket with orange lining/trim, dark cargo trousers, gloves and boots. No tie, glasses or clipboard. A single generated source composition supplies sixteen separate action poses, repacked into two 2176 × 1088 RGBA PNGs with 544 × 544 cells. No existing accepted asset was altered.

| Candidate | Verified Git blob SHA-1 | Occupied distinct cells | Minimum alpha-zero margin |
|---|---|---:|---:|
| candidates/characters/lead-a.png | 973a5f6e2cbdb0b6b6ef0a8ede9006e27a989925 | 8 | 34 px |
| candidates/characters/lead-b.png | 56732a2c2733d435b5631404464f4a9084385823 | 8 | 29 px |

The generated source contained background remnants. Each pose was isolated using its dominant high-alpha component; a narrow edge band retained source antialiasing and only near-opaque interior pixels were normalized. A uniform 1.60× Lanczos resampling was used to maintain one character scale across standing and swimming poses; this is not new native detail. Standing feet use a nominal 510 px cell baseline; jump and aquatic positions are pose-specific and need runtime verification. The local pixel checks confirm all sixteen occupied cells, unique frame hashes, genuine zero-alpha margins, RGBA and minimum dimensions. The source walk phases remain subject to artistic gait review. The gameplay-scale contact sheets are representative 144 px cell composites, not captures from the running game.

Review evidence: [structural report](role-identity/lead-structural.json), [walking GIF](role-identity/lead-walking.gif), [swimming GIF](role-identity/lead-swimming.gif), [dark gameplay-scale preview](role-identity/lead-gameplay-dark.png), [light gameplay-scale preview](role-identity/lead-gameplay-light.png).

Binary transfer: Python encoded the actual PNG/GIF/report bytes to Base64 and computed Git blob SHA-1 over the Git object header plus bytes. The GitHub Git Blob API returned the exact expected SHA for all seven files. The temporary transport representation is not included in the repository. The final tree contains real binary assets.

## Outstanding acceptance gates

- Confirm lead/Operations runtime alias and colleague/cub role assignment with game source or owner. Do not claim all mappings explicitly labelled.
- Independently review the new lead A/B at exact submitted hashes, particularly gait phase alternation, body proportions, aquatic anchors, clothing and headset continuity.
- Review PM walking alternation, swim stroke continuity, waterline, anchors, costume details and opacity at gameplay scale. Generate walking/swimming loops and light/dark gameplay-size previews from exact candidate hashes.
- Run tools/validate.py against candidates, interpret unrelated missing sheets separately. Independent QA must approve exact hashes before changing final assets. Current final PM and lead still constitute a release blocker.
- Auditor agent may evaluate the historical clipboard PM art as reference only; no automatic overwrite of auditor candidates. Colleague agent should stop generating duplicate beanie art pending confirmation.
- Both new lead PNGs and walking/swimming GIFs are included. PM art is reused without a second transfer because it already exists as exact Git objects. Fresh PM-specific animation previews and repository-wide validation remain pending. Do not close the overall artwork QA issue #16.


## Independent follow-up — 2026-12-25

Reviewed PR #17 head `76a4afad93c9e778de0741a086059707b1927abe` against current main `cf690040c43f4b3bd0de3ab5d8fc80cace0e8bc9`. Directly viewed original idle and action PNGs, the labelled desktop introduction and all four actual candidate PNGs, not just prior reports. Main has no gameplay implementation source. The original orange-tie PM and headset Operations designs match the labels; the manifest's lead alias remains inferred. The colleague maritime design is a hypothesis, not an authoritative assignment; the accepted beanie cub is retained, but its runtime binding is also unconfirmed. See [issue #16 colleague evidence](https://github.com/wvsever/IceCrisis/issues/16#issuecomment-8075861190).

### Fresh binary and pixel audit

Decoded exact committed Base64 payloads in the authenticated connector runtime. Independently computed SHA-256 and Git blob SHA-1 (standard abc test vectors passed); all eight binary Git hashes matched the reported object IDs. Separately inflated PNG IDAT data and reversed PNG scanline filters to inspect actual RGBA pixels. Every cell has nonzero foreground and clear alpha-zero borders; all eight decoded cell fingerprints per sheet differ. This is an independent structural cross-check, not execution of tools/validate.py.

| Sheet | Min alpha-zero margin | Occupied cells | Fully opaque share of nonzero alpha pixels (per-cell range) | Alpha >=250 share |
|---|---:|---:|---:|---:|
| lead-a | 34 px | 8 | 80.3–83.4% | 83.7–86.5% |
| lead-b | 29 px | 8 | 80.6–82.9% | 83.9–85.9% |
| project-manager-a | 35 px | 8 | 73.5–79.9% | 91.4–93.3% |
| project-manager-b | 35 px | 8 | 68.1–79.4% | 90.6–93.5% |

Lead A ground bounds end at y=509 in every 544px cell; PM A bounds end at y=564 in every 600px cell. First three B poses retain those baselines; jump and water poses intentionally differ. Lead B shows two horizontal strokes, upright sinking and downward articulated dive; PM B similarly has distinguishable poses. The PM idle is taller relative to its cell than lead idle (500/600 vs 362/544 px); runtime scaling/anchors need explicit verification. Some walking phases look very similar; independent loop review remains necessary. The partially transparent pixels include near-opaque material and antialiasing but must still be inspected on light/dark backgrounds; no claim that every nonzero alpha pixel is opaque.

| Binary path (relative to repository) | Bytes | SHA-256 | Git blob SHA-1 |
|---|---:|---|---|
| candidates/characters/lead-a.png | 944220 | 04aa24e7120c0f0a6b2539f8e5ec57510bae3bd5d28304cb5d3bbc08bea80ae4 | 973a5f6e2cbdb0b6b6ef0a8ede9006e27a989925 |
| candidates/characters/lead-b.png | 1020192 | ee1841cb98c7f27137a08861a4844b27f20f08d97b2df950199e5b8c9d57734d | 56732a2c2733d435b5631404464f4a9084385823 |
| candidates/characters/project-manager-a.png | 1442219 | a838aecf7c2467df8ee9913afa847c42c0ec038df2c14a0f47da82e7ed3b31ff | c3987a0ecba52c6ea90f22dc54ddd992efa6e2c0 |
| candidates/characters/project-manager-b.png | 1179868 | adb9aeb42106d397035fd852844f8d09a8a2197abf12299cc8d60311cb091943 | bae184e0645a2ac8e6412ea5a13fed865b676199 |
| validation/role-identity/lead-gameplay-dark.png | 168502 | ac1bc7c45fdf0aeba4f1bfb291bfc9cff4d388243d8239e219428de8018c2dd5 | 6a4e549e149ab47057d2c5b1a3251e96022a84e9 |
| validation/role-identity/lead-gameplay-light.png | 180389 | 7a59193d9daaf495d02e6b851904a3679fc7bd22b1a1d7b5622136745684bb64 | 99eb7b8f275b7eb7b0c6312e5f05953da15e09fe |
| validation/role-identity/lead-swimming.gif | 11623 | e5a6e36a6380fe2d86a3c57840980ed215d5f2b45c03cb24ab6357310dcd3cff | 4979b712f9257661c2872a893486ebd1aef37624 |
| validation/role-identity/lead-walking.gif | 35178 | 5d503c9afd5564068ad97b16c0e41b56648a132fffd02939689b18da3eaa5416 | 5d43f337edd4835538785f4e1232354ac76d7376 |

No binary was regenerated or retransferred in this follow-up: all eight verified Git objects are preserved byte-for-byte, including both accepted orange-tie sheets from main. The Python environment could not resolve github.com and the connector exposes binary Base64 in a separate runtime with no lossless file bridge to Python. Accordingly, the repository validator, new PM and full-sequence GIFs, mobile/desktop comparisons against auditor/developer, and actual engine playback remain outstanding. Do not equate this pixel audit with independent final acceptance. The PR remains draft and issue #16 must remain open.


## Current-main reconciliation and visual reinspection

Source main `ea6320b3f2a3f0c456c04546bf9cb2377e6915ea`; inspected PR head `6595da68c5ab3b8e1c6e4596337b61b365ab6ffb`. The actual four candidate PNGs were opened from the Base64 repository payload at that exact head. Git tree and file API agree on the four blob IDs listed above. Main changed only AGENTS.md and tools/publish_artwork.py since the earlier merge base, so the existing candidate and evidence objects can be carried forward without altering accepted assets. The preceding independent SHA-256 and pixel audit remains historical evidence for the same object IDs; a new local Python hash run is not claimed.

**Confirmed visual mapping:** the labelled desktop introduction (blob `2deaf9ef80ab4bc3d07a2a8e5f2fa00d3ae42a7d`) explicitly identifies the orange-tie, glasses-wearing PM and headset Operations. Original idle (blob `995892393c42eb4a1ef986da3369d835ea0705d0`) and action art (blob `cbd15838da5958c9bba1b0b90ca758bb387fcdb7`) corroborate these identities. The desktop and mobile level-one screenshots (blobs `f077a78063f261a4170cb5f66784b00aa4d24323` and `0da40b543eb0658ca4105df673283c2c1fa5b782`) show Operations in the tutorial UI, not a canonical lead asset binding.

**Unresolved runtime mapping:** the complete main Git tree contains artwork, screenshots, manifests and tooling, but no engine source. Lead -> Operations is a proposed alias, not a verified runtime binding. Cub and colleague remain provisional as previously documented.

**Visual disposition (not independent acceptance):**
- PM A: preserve the accepted orange-tie, glasses, fur collar and ID design byte-for-byte; walk1/2 are similar bent-leg silhouettes and walk alternation needs playback. PM B: distinct swim reach and pull, upright sinking and head-down dive; spectacles and tie are visible, lanyard may be occluded in aquatic poses. The standing alert/cheer silhouettes are shorter and more crouched than idle; confirm scale and anchor continuity before any corrective change.
- Lead A: identifiable headset, microphone, navy jacket and orange details throughout; walk1/2 and the following long stride have similar arm/leg extension. Alternating contact and weight transfer are not demonstrated by distinct cell hashes. Lead is visibly stockier and more stylized than the orange-tie PM and the original reference. Original shoulder insignia and jacket detailing merit comparison, not wholesale redesign.
- Lead B: two complementary horizontal strokes, separately articulated downward dive, and distinct upright sinking. Headset and clothing remain identifiable. Inspect headset boom where obscured and check waterline transition.
- The previous audit's partial alpha distribution and current visual edge fringes require light/dark compositing and interior opacity review. Do not blanket-force alpha to 255 or redraw accepted PM art without a reproducible defect.
- Reference screenshots establish only approximate pixel-space sprite sizes, not engine destination rectangles. The new review generator defaults to 144px desktop and 160px mobile *cell heights* for representative comparisons. Its output is not actual runtime playback.

**Execution and publication blocker:** Python has neither network resolution to GitHub nor an authenticated GH_TOKEN/GITHUB_TOKEN/gh session. The connector can read exact repository objects, but has no lossless bridge to the Python filesystem. In addition, the new batch publisher on main rejects this PR's legacy `art/` branch prefix and its two-role scope (it accepts `artwork/` and exactly one role). Do not bypass these scope guards. Use the existing transfer_binary.py helper and verified Git Database transactions in a properly authenticated environment, or extend the publisher separately with explicit two-role scope and tests. No new PNG/GIF binary is claimed published in this update.

**Reproducible remaining checks:** run `python validation/role-identity/generate-review.py --out /tmp/ice-role-review` from the reconciled checkout with requirements installed. It pins the four candidate object IDs, runs the unchanged canonical validator, records per-target outcomes, renders complete sixteen-frame previews, walk/swim loops and desktop/mobile cross-role compositing with accepted developer/cub references. It does not change sprites or accept artwork. Review the generated output at both scales and obtain runtime owner confirmation before promotion. The script is supplied for execution, not a claim that the actual binary outputs or validator results exist.

Keep PR #17 draft, preserve all accepted assets and leave issue #16 open.

## Follow-up — exact comparison scope and colleague decision

Verified current main `ea6320b3f2a3f0c456c04546bf9cb2377e6915ea` is the merge base of draft head `244b1a4c240d285f4ee4c422cae7c39ae8807d19` (zero commits behind), and the remote tree contains all four candidate PNGs and four earlier binary previews with the object IDs recorded above. The review generator now also includes the actual auditor candidate idle, pinned to main blob `10ed5f2af13a220ee5c16324df9529f430e7f219`, and pins the accepted developer and cub comparator inputs. These are comparison sources only; no unrelated assets are edited. The earlier omission of auditor in the comparison generator was a defect.

[PR #23's local reconciliation](https://github.com/wvsever/IceCrisis/blob/cf1aeec6c20cefd15fefd133a38b73fb603c19d7/validation/colleague/local-reconciliation.md) records the owner's approved adult olive coat/orange scarf/orange beanie direction. This supersedes the earlier maritime-character *hypothesis* as the intended new colleague art direction. It does not establish an original runtime role binding. Preserve the accepted juvenile cub; the maritime character remains unidentified. The labelled Operations visual identity is confirmed; canonical lead runtime alias remains unresolved. No engine implementation is present in this repository.

The local Python environment still cannot resolve GitHub or access an authenticated token. The narrowly scoped review workflow, if authorized to run by the repository, executes the exact generator in GitHub Actions and publishes generated review evidence using Python Base64 Git blobs with hash and byte readback. Its presence is not evidence that it ran or that artwork passed; inspect the actual run and committed evidence. No sprite redraw or artistic acceptance is claimed. Keep draft.

## Executed review and verified publication — final reconciliation

The branch-scoped GitHub Actions run [51859833743](https://github.com/wvsever/IceCrisis/actions/runs/51859833743) executed the actual canonical validator and review generator at `da635b129b412b2a540cf18fede0e324927512f2` against main `ea6320b3f2a3f0c456c04546bf9cb2377e6915ea`. All four candidate PNGs passed; all 32 cells were occupied and distinct within each sheet. Minimum clear margins: lead A 34 px, lead B 29 px, PM A/B 35 px (required 20). Overall candidates-root result: 18 present, 18 passed, 0 failed, 4 missing (consultant B, colleague B, cub A/B; accepted cub exists in assets), 0 unexpected; exit 0. No other candidates edited.

Python generated 16 GIFs, 18 PNG contact/comparison sheets and three diagnostic text files, uploaded the actual bytes using tools/transfer_binary.py and the authenticated Git Blob API, matched every returned Git blob SHA-1 and read each blob back before publication. Publication commit [`145883c274d7f2bcaf0d42d7bf51686a597c0364`](https://github.com/wvsever/IceCrisis/commit/145883c274d7f2bcaf0d42d7bf51686a597c0364) contains 37 outputs plus the receipt. The workflow step nevertheless exited nonzero with 'Published ref mismatch' on its immediate GET following PATCH. Subsequent independent connector inspection established that the PR head did advance to that exact publication commit; all 37 receipt entries match tree paths, sizes and blob IDs. Fresh committed-path Base64 readback independently recomputed SHA-256 for all 37 outputs and the four candidate PNGs; all matched. Independently parsed all 16 committed GIFs: complete=16, walk=6, swim=2, water transition=5 frames at both scales, for both roles. The publisher now uses bounded read-only ref retries and a committed-tree check; this defensive change is not rerun. The one-shot workflow is removed from the final PR diff after publication to avoid leaving branch-specific write automation on main.

Evidence: [review report](role-identity/generated/review.json), [validator log](role-identity/generated/canonical-structural.log), [canonical structural JSON](role-identity/generated/canonical-structural.json), [binary receipt (every output)](role-identity/generated/binary-receipt.json), [desktop cross-role](role-identity/generated/cross-role-desktop-water.png), [mobile cross-role](role-identity/generated/cross-role-mobile-water.png), [lead complete](role-identity/generated/lead-desktop-complete.gif), [PM complete](role-identity/generated/project-manager-desktop-complete.gif).

Interior alpha probe (three-pixel eroded foreground; not a semantic body mask): lead A 4.53–6.42%, lead B 5.06–5.93%, PM A 1.24–1.66%, PM B 0.45–1.56% of interior pixels below alpha 250. Interior pixels below 128 are at most 0.273% in every frame. This does not justify indiscriminate alpha flattening. Reopened all four actual candidate PNGs, original idle art and labelled introduction. Viewed both new water-background cross-role comparisons. PM, Operations, auditor and developer are distinct at equal-cell illustrative scales. Operations is noticeably shorter and more stylized than PM/developer and its reference's shoulder insignia is simplified. Lead walk1/2/3 repeat similar extension/near-arm silhouettes; PM walk1/2 similar passing poses. Both water pairs have distinct horizontal reach/pull and distinct sink/dive; stable runtime waterline, actual rendering scale and alternating foot contact require engine/independent loop review. No redraw was attempted: preserve the existing accepted PM and original lead candidate pending evidence of a reproducible corrective change. These previews are representative cell-height simulations, not gameplay captures. No engine source or runtime role bindings available. Lead/Operations alias, original cub/colleague bindings and final artistic acceptance remain outstanding. Keep draft, no final asset promotion, no merge or issue closure.


## Operations uniform scale correction

The previous equal-cell comparison placed Operations close to cub size. Both lead sheets now use uniform 1.12x sprite enlargement, 608 x 544 cells (2432 x 1088 sheets), preserving ground anchors and allowing horizontal aquatic frames to retain the same scale without clipping. The PM pair is byte-identical. No poses were redrawn or reordered; gait and runtime destination rectangles still require verification. The wider cell aspect ratio is a candidate-only decision pending runtime review. See generated/scale-correction.json and before/after contact sheets. The existing older lead previews outside generated/ are historical.

- characters/lead-a.png: 973a5f6e2cbdb0b6b6ef0a8ede9006e27a989925 -> 811212329735ad2807dcbee61e1403eba18833f7; SHA-256 3c7e4ca0596e68aa6ebbc8f0437b24525797059736208b62a9fbdbf029412fa3
- characters/lead-b.png: 56732a2c2733d435b5631404464f4a9084385823 -> a1fe120454b377242fc19b1de6c0c3db3756788c; SHA-256 64f6630d0bc9186d011b847a8780613a6b8cb47a35f89d3e4fc844cd2aa9926e

## Edge-refinement reconciliation

The actual PR head `ecd340cf76e198929ce5bd8db1f669f3ed564134` contains both edge-refined Operations candidate sheets published through the scoped build branch. The [edge correction report](role-identity/generated/edge-correction.json) records 584 corrected RGB edge pixels on lead A and 590 on lead B; alpha, per-frame bounds, 12% scale correction and original poses were preserved. Exact committed hashes are `0f87efd0904fdedf4f297ef6d1aeed9f852c2217` and `88f54c9411e428ffac37b2b3b8ab10aef4151c8d`; the [review report](role-identity/generated/review.json) binds those hashes and records no canonical errors. The project-manager PNGs remain byte-identical. The committed review generator's stale pre-refinement pins have been corrected to these hashes. Its pin-only change has not itself been rerun. Earlier receipts and preview reports for other revisions are historical.

A genuine six-phase walking redraw remains a separate artistic gate. New local walking poses were prepared for review but their bytes could not be transferred losslessly to GitHub from the isolated image-generation/Python environment. Costume continuity against the existing idle, tense and B-sheet frames is not yet established; no replacement walking PNG or acceptance is claimed. Preserve the current candidate pair pending independent artistic assessment and verified publication.

## Current Operations costume-continuity revision

Reconciled with main `f14d1753209f518b1c9557a294d4cd7a58c1a663` without conflicts (22 upstream commits). The separately generated ten-pose source is committed in [continuity/lead-continuity-ten.png](role-identity/continuity/lead-continuity-ten.png), SHA-256 `51b4e52eee3e36d0b7447b76007a283f97f48400ac707900dc65cacab8d3c225`, Git blob `e2ffb7225670ee443822e4c8286c8a5ced053c2c`. Python prepared four independently hashed binary chunks; each authenticated Git Blob API response matched the expected SHA-1, and the trusted runner reassembled and verified the whole file before assembly. [Successful run 51929890040](https://github.com/wvsever/IceCrisis/actions/runs/51929890040) published both actual lead sheets and refreshed previews at commit `2648075618865a3f37d32b8f1eeda0343e21649b`. The duplicate run 51929871006 safely refused publication because the branch had advanced. Independent connector readback matched SHA-256 and Git blob IDs for all four canonical candidate PNGs and the source proposal; all 34 generated preview tree entries match their review report hashes.

New lead A: `03a62d40524ce796e76b82bceaa0115cc46d9025`, SHA-256 `f1c419ae4d489b98e251e65ded75f048d5ade0be452601b0ee0d02afcaab465a`. New lead B: `b0c47b6068062c4e3e308c963a207ae6fb895bf4`, SHA-256 `94e5187c3941176d90b8426ffecc688a86c107490d52d039381f3c63c4251069`. Six walking cells preserved pixel-for-pixel; PM pair preserved byte-for-byte; other candidate and final asset paths untouched. Idle/tense and eight action frames now follow the mature gait design, with navy/orange jacket, headset, shoulder patch, radio/harness, cargo pockets and boots. Retains 608 x 544 cell geometry and 510px grounded baseline. Two distinct horizontal strokes, sinking and diving silhouettes. Generated-source foreground was isolated by its principal high-alpha component; only nearby antialiasing retained and severe chromatic matte contamination corrected on translucent pixels. Uniform isotropic resizing and pose-specific anchor positions; no engine-derived placement. All four canonical sheets passed, minimum clear margins 34/34/35/35px. See [continuity report](role-identity/continuity/continuity-report.json), [current review](role-identity/generated/review.json), [complete animation](role-identity/generated/lead-desktop-complete.gif) and [before/after](role-identity/continuity/lead-continuity-desktop-light.png). The review generator pins were updated to the actual new lead hashes. Older reports and alternate proposal remain historical. This is not independent artistic acceptance; residual gear detail and gait transitions require visual review, runtime scaling and alias remain unverified. Keep draft and do not promote or close #16.
