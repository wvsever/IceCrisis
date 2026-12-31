# FR2-03 — original pose qualification findings and strain localization

Pinned main 7dc3a7c4c0602bb9ba245c57b86d40ed7820b545; #863 merged. [Run 52934457111](https://github.com/wvsever/IceCrisis/actions/runs/52934457111) succeeded at head 0ae7959854be7f0c11fa7287dc3752b6faa198c8. Original [artifact 18317511937](https://github.com/wvsever/IceCrisis/actions/runs/52934457111/artifacts/18317511937) SHA-256 independently verified as 7fac3432fa819bce490d72e9e616bae8a9ea37bbd0a3f69c9fbff975423db13c; both report hashes and original torso-pair.json hash match the pose receipt. Both runtime GLB identities match the original same-checkout #840 pair. All 16 region/clip comparisons complete: walk 27, run 14, crouch 15, land 21 samples per model. No collapsed edge or triangle samples. Open windows cannot establish physical volume.

| Clip/region | Max edge stretch control -> v3 | Min edge ratio control -> v3 | Min triangle area ratio control -> v3 |
| --- | ---: | ---: | ---: |
| Walk shoulder | 2.277 -> 1.898 | .460 -> .160 | .4619 -> .0253 |
| Run shoulder | 2.728 -> 2.339 | .333 -> .043 | .3673 -> .0579 |
| Crouch shoulder | 2.914 -> 2.133 | .501 -> .326 | .3719 -> .0273 |
| Land shoulder | 3.230 -> 2.417 | .146 -> .146 | .1272 -> .0515 |
| Walk thorax | 5.504 -> 6.272 | .0398 -> .0483 | .0147 -> .0058 |
| Crouch thorax | 4.816 -> 5.560 | .109 -> .148 | .0188 -> .0486 |
| Land thorax | 15.414 -> 15.371 | .0434 -> .0388 | .0029 -> .0102 |
| Walk pelvis | 2.253 -> 2.004 | .0327 -> .0636 | .0241 -> .0038 |

Land thorax maximum triangle area ratio 23.782 -> 23.811 and absolute maximum edge change 118.763 -> 119.231 mm, both high in control too. Neck root metrics largely unchanged except crouch maximum stretch improves 1.574 -> 1.455. Shoulder/pelvis maximum edge stretch improves, but localized compression worsens. Walk shoulder retains only 2.53% of original area at the worst triangle. These are extrema, not area-weighted distributions or whole-region volume. Remeshing changes vertex IDs and edge/triangle populations; comparing minima cannot prove that the same anatomical location is involved or diagnose skinning vs mesh quality. Severe thorax motion predates torso-v3 in this pair. No independent artistic or runtime acceptance. Preserve candidate, defer additional sculpt and automatic integration pending witness localization and FR2-06/07 review.

## Next evidence

Read-only workflow reuses both exact original artifacts (no model regeneration), verifies receipt and GLB hashes, reconstructs each original regional compact index from evaluated Blender rest mesh and replays original sample times. For each of seven clip/region cases and five extrema per variant, reports exact rest/pose world vertices, centroid, absolute edge length or triangle area and change; requires original witness identity, counts and numerical value to reproduce. No cross-model vertex correspondence or fabricated positions. This distinguishes tiny-denominator ratios from large physical displacements and gives rig/motion owners specific coordinates and times for further visual investigation. Four numerical fixtures are included; CI/Blender execution pending. Original artifacts expire 2027-01-30; missing bytes fail. No stage, production, rig, groom, shared renderer or source sculpt change.

FR2-01: retain candidate as review-only; separate coat-only correction is not anatomical validation. FR2-06/07: investigate shared landing thorax strain and candidate shoulder compression after localization; FR2-05/08: review limb boundaries and groom fit. VPT-01L/A and VPT-01D: request matched fur-disabled motion images at confirmed witness times after authorized integration; independent review still required. Refs #727/#496/#840/#863.
