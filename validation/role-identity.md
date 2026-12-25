# Character identity reconciliation — issue #16

Status: complete candidate pairs for project-manager and lead; independent QA and runtime-owner confirmation required.
Evidence snapshot: main commit `30606e61702eab20c273a2ade0990d51b423f345`.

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
