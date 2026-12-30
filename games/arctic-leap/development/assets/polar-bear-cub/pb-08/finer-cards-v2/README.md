# PB-08 DEV — finer guard cards v2

Base main: `20b39396adcd0ce3d583383ad49906d9895a54aa`. Isolated original DEV component, not an integrated DEV/TST nomination or PRD asset. Follow the [lifecycle](../../../../../docs/polar-bear-lifecycle.md) and [grooming contract](../../../../../docs/pb08-regional-groom.md). PB-11 owns assembly; PB-09 owns runtime fur optics.

## Actual v1 evidence

PR #585 merged; its five exact-head workflows passed. Downloaded [review artifact 18187600429](https://github.com/wvsever/IceCrisis/actions/runs/52619092149/artifacts/18187600429) from the successful [run 52619092149](https://github.com/wvsever/IceCrisis/actions/runs/52619092149), head `971b8f81f09c090bad62af286f6c80371db6c2af`. Recomputed SHA-256 for all 24 inventory files against report.json and visually inspected the 21 regional renders. The regenerated master SHA-256 is `8180f3e5d2611a81c92e9ed7f271bcc6d7f6b1e11a84852ba3abc38dff0b5b92`, export `08afcbdc5be507ded0d650c9b09ec7f0cf672b7d42ce5e0ec4e93d56fad2e1b1`. Neither is the registered runtime or recovered original master. The observed legacy reference runtime hash in that run is `d86e532d5623f518baa8fa63ea48d09b697bbaf15d3e9cad491f658377c7512a`; consult the exact register separately.

| Diagnostic region | Unique vertices | Median tip length (mm) | P95 (mm) |
| --- | ---: | ---: | ---: |
| Face | 1709 | 0.0 | 28.1 |
| Neck | 1740 | 46.1 | 73.8 |
| Upper trunk | 1629 | 40.7 | 45.8 |
| Lower trunk | 2229 | 47.2 | 64.3 |
| Limbs | 3158 | 55.1 | 66.7 |
| Paws | 6703 | 7.2 | 28.6 |

Actual source totals: 17,168 body vertices; 20,700 card vertices and 13,800 card triangles (3,450 cards). Face and paws include bare surfaces; coarse fixed bins are not anatomical segmentation or physical hair counts.

**Observed defect:** shoulder, back and belly card-on close-ups show prominent dark, broad blade-like tufts and exposed planar edges. These are markedly less visible with cards hidden. The side silhouette looks shaggy; retain the ventral fringe but reduce broad flat shapes. This is an offline comparison, not proof that the same defects have identical severity in the live shell renderer. Do not assign primary cause to a shader, shadow, texture or geometry alone.

## Candidate

`card_profile.py` wraps the existing producer's anchored card-row function only in the isolated review process. Narrow card width to 58–72% of prior width depending on upward/downward normal, compress the normal component of roll by 45% before normalization, and taper additional width toward the tip (50% additional reduction at the tip). Preserve root selection, row count, triangle count, upper-row centres, centreline length/rise, UVs, weights, shell payload, skin geometry, and shading. Existing anchoring calculates local burial on narrowed cards. The root row centre can change with burial; no curved-surface or animated intersection guarantee. Coefficients are conservative experimental artistic controls, not measured morphology. No increase in geometry budget or runtime operations.

The v2 wrapper reuses the unchanged v1 builder and verifier for identical camera settings and diagnostic presentation; explicitly records variant identity and hashes of its Python sources. The existing scoped workflow now renders the v2 variant rather than unnecessarily regenerating v1. Compare the candidate with the retained v1 artifact only after checking sourceHashes (producer and capture profile), tool version, pose, view/light settings and recorded reference identity. If relevant dependencies differ, regenerate the unmodified v1 baseline at the candidate head before attributing differences to this change. Preserve both artifacts. The profile remains the v1 camera/profile ID; variant identity is distinct.

## Reproduce

From this directory, in clean exact-head checkout, with pinned Blender 4.5.14:

```sh
python -m unittest -v test_card_profile
blender -b -t 4 --python-exit-code 1 -P review.py -- \
  --expected-head "$(git rev-parse HEAD)" --out /tmp/pb08-v2
python review.py --verify --expected-head "$(git rev-parse HEAD)" --out /tmp/pb08-v2
```

Two NumPy tests passed locally against the exact producer anchor function (Git blob `d17f1115d40f043322c99d5ff09404281e3da464`): reduced width/roll, tapered tips, root plane margin, preserved upper centres, deterministic nondegenerate triangles. Committed tested blobs `5cf94f22df2041ddcab26a84b75b943d99aa2c15` and `afe40ba8553dea1ca7e7a44123954832ba2e2ec8` match. Candidate Blender output and visual improvement remain unverified until exact-head CI and actual comparison. Reassess coverage loss and silhouette thinning; revert or adjust the profile if necessary. No third-party photos copied, no new binary committed, no change to shared producer or registered model. Original procedural contribution follows repository provenance and licensing.
