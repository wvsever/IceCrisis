# FR2-03 — hash-bound body contour review v1

Pinned main `c8bdf2e26c285190f280a2d653c3a8221e1142d3`; torso-v3 #769 merged at `a320c21d7052923cb186e36965d55033f78add39`. The PB-11 assembly still selects torso-v2; the DEV pointer is null. Do not mistake the merged overlay for a generated model.

## Measured original Frost comparator

Actual extracted GLB from [run 52770737396, artifact 18250150747](https://github.com/wvsever/IceCrisis/actions/runs/52770737396/artifacts/18250150747), assembly head `5fed6fa04f7a75893c827d785e270477f853a407`. Recomputed SHA-256 `c74c44f436088cd3c6719153b7c65e1b439c453170a4c6a274091a4359ec6711` equals the assembly receipt. Rest body primitive: 22,366 exported vertices and 33,838 triangles. No fur geometry in these measurements.

The script intersects triangles at eleven longitudinal stations. Width is measured above GLB Y=0.33 m; depth is dorsal maximum minus ventral midline minimum, not a closed cross-section area. Signed imbalance is positive-X half-width minus negative-X half-width; these are coordinate sides, not an anatomical left/right naming assertion. Slopes are finite differences, not surface curvature. Stations are in GLB coordinates, not calibrated biological landmarks or exact author-space overlay control centers.

| Z (m) | Dorsal (mm) | Ventral midline (mm) | Depth (mm) | Upper width (mm) | Signed width imbalance (mm) |
| ---: | ---: | ---: | ---: | ---: | ---: |
| -0.30 | 659.48 | 273.53 | 385.95 | 390.10 | -0.33 |
| -0.25 | 666.92 | 283.70 | 383.23 | 379.16 | 0.19 |
| -0.20 | 669.59 | 281.17 | 388.42 | 354.55 | -0.46 |
| -0.15 | 667.18 | 275.06 | 392.12 | 349.22 | -0.15 |
| -0.10 | 663.05 | 271.55 | 391.49 | 350.40 | 1.05 |
| -0.05 | 669.51 | 273.64 | 395.87 | 365.09 | 0.16 |
| 0.00 | 681.45 | 283.02 | 398.42 | 384.16 | -2.60 |
| 0.05 | 690.17 | 318.31 | 371.86 | 382.24 | -0.83 |
| 0.10 | 702.83 | 341.09 | 361.74 | 371.93 | 0.50 |
| 0.15 | 719.84 | 382.68 | 337.16 | 318.66 | 2.10 |
| 0.20 | 736.66 | 444.33 | 292.33 | 245.57 | 2.30 |

Largest sampled absolute width imbalance: 2.603 mm. No gross lateral width imbalance in these slices; not proof of surface symmetry. No unilateral sculpt correction warranted from these data. Central ventral height rises 35.28 mm from Z=0 to 0.05 m, then another 22.78 mm to 0.10 m; interpret against the matched clay views and limb-root landmarks rather than declare a defect from slope alone. The visible rump peak and torso width distribution now have measurable comparison witnesses.

## Reproduction and limits

Run from this directory:

```sh
python -m unittest -v test_measure_body
python measure_body.py --baseline /path/to/verified/frost/model.glb --out /tmp/fr2-03-baseline.json
python measure_body.py --baseline /path/to/matched/before.glb --candidate /path/to/matched/after.glb --out /tmp/fr2-03-pair.json
```

Local run: four synthetic numerical tests passed, then the new script measured the actual original Frost GLB. The local parser reproduced the relevant existing PB-02 parser/intersection logic; repository CI and the exact-checkout rerun remain outstanding. No candidate GLB available, no new Blender render, no topology/rig/groom acceptance. No hardcoded biological threshold or automated artistic verdict. A different file hash is necessary but does not establish a geometry change; compare measurements and inspect original images. Reject identical byte inputs; incomplete bilateral sections fail rather than return zeros.

FR2-01 should assemble two otherwise-identical Frost recipes on the same pinned checkout, with torso-v3 as the sole changed component; this historical GLB is contextual until a same-recipe matched pair is available. Record exact input/output hashes and existing technical qualification reports. Compare the section deltas, dorsal/ventral slopes and width imbalance, inspect original matched clay and cards-on images, and review shoulder/pelvis motion with FR2-05/06 and fur fit with FR2-08. A positive implicit-field offset is not a guaranteed geometric displacement. VPT-01L captures remain gated by #727. No rendering, assembly, stage, production or existing component changes.
