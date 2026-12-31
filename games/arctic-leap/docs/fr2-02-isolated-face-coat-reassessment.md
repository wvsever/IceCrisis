# FR2-02 — Isolated face and coat reassessment, 30 December 2026

Advisory continuation of [FR2-02 register](fr2-02-frost-likeness-register.md), merged #768. Main pinned `c8bdf2e26c285190f280a2d653c3a8221e1142d3`. Refs #765, #767, #773, #770, #727, #496 and #668. No specialist geometry, material, stage, game or release changes. Evidence is exact offline regenerated draft comparison, not new integrated runtime acceptance.

## Verified artifacts

Downloaded all three original ZIPs, recomputed SHA-256 against GitHub metadata, checked CRC, decoded 84 original 512×512 PNGs, verified all image lengths/digests against assembly inventory and both masters/GLBs in each archive against their receipt. Cameras, lights and resolution matched within each pair. Visually inspected original face clay/cards-on in all three pairs, face cards-off and side clay/cards-on/off in guard pair (16 images). Remaining 68 verified files were not individually visually judged. No new Blender execution or independent acceptance. All three baselines export the *same* GLB digest `c74c44f436088cd3c6719153b7c65e1b439c453170a4c6a274091a4359ec6711` as FR2-02's Frost draft; regenerated master hashes differ, so do not equate the masters or assume interchangeability.

| Pair and original evidence | Exact workflow head | Archive SHA-256 | Experimental GLB SHA-256 |
| --- | --- | --- | --- |
| [Lip 18258640514](https://github.com/wvsever/IceCrisis/actions/runs/52790210600/artifacts/18258640514), 24 PNGs, expires Jan 29 16:29:36 UTC | 7c996066b9f195a90fa9da4e4297cafa3c88fa67 | 0ad7efd8a92c5498d06ef5d6791891f78abb9c64b2a7c45568bdf46b75112dd5 | 1574896aeda76ecf2ffa1633ff915a3cf9bfa7d69bc78e70ebb919c7fec4d9f0 |
| [Guard 18275630267](https://github.com/wvsever/IceCrisis/actions/runs/52829994658/artifacts/18275630267), 36 PNGs, expires Jan 29 20:21:53 UTC | 6546e4b42ce1c875dfcfb24e64189469869c8e0d | d9e7096a55daf998b84704b0195a64add481b09fbf03c85d681cf8b7099079fb | eda5b746f8e4fa0e6c2a54c5b7a795863c2d4a626a116f3832d12d20d9faae4f |
| [Iris 18277434532](https://github.com/wvsever/IceCrisis/actions/runs/52839440084/artifacts/18277434532), 24 PNGs, expires Jan 29 21:07:53 UTC | ad03d362e6b4c495a60cef30e5a65c34273ab15a | 86b0e474bee3929ba720f089e175bb579556635370a4de1082eb4232273ef176 | 36c8035534efd793ef9c618b384bf308c8b65948e695c78f7f560a4dccceb242 |

Witnesses are `baseline/renders/<view>-<mode>.png` and corresponding `lip/`, `guard/`, `iris/` paths. Each archive inventory and verified assembly.json binds original image digest, profile and variant. All dates in expiry column are 2027.

## Measured isolation checks

Decoded RGB comparisons in Python/Pillow/NumPy, no resizing, conversion to signed int16 before subtraction. Count pixels where max absolute channel difference exceeds 16 of 255, and mean absolute difference across all pixels/channels. This exploratory diagnostic is neither an artistic pass threshold nor a photographic similarity measurement; noise and encoding can change small differences. Equal arrays establish unchanged decoded appearance only in the inspected view.

| Pair | View/mode | Pixels >16 | RGB MAE |
| --- | --- | ---: | ---: |
| Lip | face cards-on | 82 | 0.0410 |
| Lip | face clay | 60 | 0.0493 |
| Lip | side cards-on / clay | 0 / 0 | 0.0015 / 0.0022 |
| Guard | face cards-on | 24 | 0.0257 |
| Guard | side cards-on | 416 | 0.3354 |
| Guard | face and side cards-off and clay (four views) | 0, arrays exactly equal | 0 |
| Iris | face cards-on | 198 | 0.0150 |
| Iris | front cards-on | 8 | 0.0019 |
| Iris | side cards-on | 2 | 0.0006 |
| Iris | rear/forepaw/hindpaw cards-on and all six clay views | 0, arrays exactly equal | 0 |

Iris face changed-pixel (>16) bounding rectangle x342–367, y191–209 inclusive (0-based source PNG coordinates). No significant changed pixel outside that rectangle in this view. The complete clay comparison and unaffected rear/paw RGB comparisons establish no visible alteration there; not a proof of geometry, optical quality at every angle or model compatibility. The iris receipt reports 7,360 changed texels at 256² and max channel reduction 36; those values are report-derived, not separately recomputed from texture.

## Register reassessment and specialist handoff

Owner allocation clarified by #770: FR2-01 integration; FR2-03 torso; FR2-04 craniofacial envelope; FR2-05 facial details; FR2-06 paws; FR2-07 rig/motion; FR2-08 groom; FR2-09 materials/optics; FR2-10 lighting; FR2-11 independent review; FR2-12 programme coordination. Preserve stable FR2-L identifiers.

| Defect | Disposition | Advisory recommendation |
| --- | --- | --- |
| L02 eye and skull, P1 | IMPROVED iris only, envelope OPEN | Iris experiment visibly softens amber eye colour without altering clay; recommend isolated iris-v1 for FR2-01 compatibility review, not acceptance. Raised orbital ring remains conspicuous in clay; FR2-04/05 inspect lid/globe seating and protected craniofacial shape. Do not darken surrounding skin to hide it. Retest blink, both eyes, full head profile, native backend optics. |
| L03 mouth/throat, P2 | OPEN; prior grooming-only cause rejected | Lip trial marginal, raised contour remains; hold experimental lip wrapper as FR2-05 recommends. Dark triangles persist in cards-off in both guard variants and are absent in clay: guard cards not necessary for their appearance. FR2-08/09/04/05 isolate remaining detail objects, face surface/material, normals, texture and shadow with exact master; clay changes multiple variables and cannot determine root cause. Do not reclassify as a mesh hole or remove arbitrary geometry. |
| L05 coat, P1 | IMPROVED flank, residual OPEN | Guard variant visibly reduces heavy dark planar flank tufts, but many still read as strokes rather than hair. Preserve shorter regional coat direction; #773 follow-up partition diagnostic before additional shortening; no runtime shell conclusion. Guard report states 2,576/3,450 changed cards, max shortening 37.25% and narrowing 29.41%; do not interpret as Frost biology. |
| L01 body, L04 hindpaw, L06 ears | RETEST-PENDING | #769 torso-v3, #771 hindpaw proposal and #765 skull work require exact matched successor output; merged source does not establish a new integrated revision. Full ear/head framing remains required. |
| L07 posture, L08 reference gap | OPEN | #766 motion correction is a separate implementation; actual posed/contact evidence needed. F01/F02 remain caption-confirmed, not directly visually reviewed here; no verified age-matched 2014 close-up. No photographic morphology claimed. |

## Next capture and integration decisions

At pinned main both DEV and TST manifest revision values are null (read exact manifests). Keep #727 as the primary runtime blocker. FR2-01 should consider the iris-only result separately from guard and lip variants; do not combine all experimental corrections into a single untraceable change. Keep lip experiment historical. For eyes capture front, side, bilateral 3/4, full ears and throat at fixed scale, clay, material partition and real texture; for throat follow #773 isolated diagnostic without modifying its owning implementation. Request same-profile successor images for torso-v3 and hindpaw refinement, measure existing LM landmarks on actual mesh as required by the standard, not from photos or bounding boxes. Use established VPT-01L workflow only after stage registration; no legacy substitution. FR2-11 makes independent review decision. Retain all original artifacts before expiry via authorized VPT-01G route. The evidence supports an iris colour recommendation and correction to the throat diagnosis, not exact photographic likeness, full gameplay, hardware performance or artistic acceptance.
