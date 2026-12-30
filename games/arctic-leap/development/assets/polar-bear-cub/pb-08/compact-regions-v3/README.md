# PB-08 DEV — compact regional groom v3

Base main: `3c46bfe4c8a8a45c71d267b1211ed4273c9877d8`. Isolated original DEV component; no integrated DEV/TST nomination or production approval. Follow the [lifecycle](../../../../../docs/polar-bear-lifecycle.md) and [grooming contract](../../../../../docs/pb08-regional-groom.md). PB-11 owns assembly; PB-09 owns live optics.

## Verified v1/v2 comparison

PR #606 is merged at corrected head `e6e8f0fc844434126c2a7ff16479284078c81f9f`. All five workflows at that head succeeded; the earlier head's review failed and is not the evidence used here. Retrieved the [v2 review artifact 18190692456](https://github.com/wvsever/IceCrisis/actions/runs/52630203303/artifacts/18190692456) and [v1 artifact 18187600429](https://github.com/wvsever/IceCrisis/actions/runs/52619092149/artifacts/18187600429). Recomputed all 48 listed file sizes and SHA-256 digests, checked report heads, and inspected the paired regional images. V2 GLB SHA-256: `0f161a7c049731e8187621cc2b3d2009863329fdb541304887addc321195b131`; master: `81f2cc3a963d71d2a78d9fb1d524a6de35e779056073581b65f9d2bb6a411aab`. These are regenerated drafts, not the registered source/runtime.

The recorded camera, lights, render settings, profile and reference runtime hash match. Of the listed common source hashes only `factory/producer/pb03_review.py` differs; it is a separate head-review script, not the selected producer or capture entrypoint. Minor regional bin-count differences and tiny control-render differences exist, so the two exports are not asserted to be byte-identical apart from cards. Treat image comparisons as diagnostic, not independent controlled artistic acceptance.

Mean absolute RGB-channel difference (0–255, entire 512×512 frame) between each variant's cards-on and cards-off views:

| View | V1 | V2 |
| --- | ---: | ---: |
| Side | 2.516 | 1.355 |
| Shoulder | 14.687 | 8.337 |
| Back | 9.697 | 5.481 |
| Belly | 20.327 | 12.113 |
| Face | 0.164 | 0.119 |
| Ear | 2.032 | 1.687 |
| Forepaw | 2.363 | 1.559 |

The narrower v2 cards visibly reduce broad dark blades but some conspicuous wisps remain behind the ear, on the neck and forelimbs. Lower image difference measures reduced card contribution, not anatomical accuracy; excessive thinning is also a possible defect. V2 still has 17,168 body vertices and 3,450 cards (20,700 vertices; 13,800 triangles). Neck P95 tip length is 73.8 mm, limbs 66.7 mm, upper trunk 45.8 mm. These are coarse export-space diagnostics of this authored geometry, not adult biological targets.

## Candidate

Retain v2 card geometry. Wrap the existing producer fur-length function, using its anatomical masks in pre-reach rest space. Shorten exposed neck by up to 16%, adjacent shoulder by up to 8.8%, and exposed lateral limbs above the paw by up to 18%. Smoothly gate the adjustment by normal, lateral position and height, protecting the underside, head/ear masks, central belly and distal paw. Combine overlapping reductions by maximum, not sum; zero remains zero. Direction, clumping, shell encoding, textures, rig, anatomy, animation, and the card count budget remain unchanged. The producer's existing length-dependent root eligibility/weighting may redistribute cards, so root identity is not promised; any scarcity must fail through the existing generator. Length variation affects both shell tips and card sampling, and is subsequently mapped through the existing export-rest transform. Final export-space length reductions need measurement; the percentages are author-space artist controls, not measured outcomes.

The cumulative v3 entrypoint applies v2 and v3 only within the isolated review process and binds both variant source identities to the report. It reuses the same v1 diagnostic camera/profile and exact-head verifier. The existing scoped workflow renders only v3 and reruns the v2 and statistics regressions. All three new local NumPy tests passed against synthetic mask fixtures, covering bounded overlap, protected zones, smooth paw transition and zero lengths. Tested Git blobs: `832220e724a62356c701a27ee97e06ae89ad80d6`, `3e7a99386def8552a24720af9767f5f01039e3fb`. Actual v3 Blender render, distribution statistics, coverage and runtime shell appearance remain pending. Compare v3 against retained v2 with source/profile dependency reconciliation; if meaningful dependencies differ, regenerate the unmodified comparator. Inspect neck, shoulders, forelimbs, ventral fringe and distal paw before PB-11 handoff. No artificial anatomical claims, photographs or binary commits.

## Reproduce

From this directory with NumPy and checksum-pinned Blender 4.5.14, in a clean exact-head checkout:

```sh
python -m unittest -v test_length_profile
blender -b -t 4 --python-exit-code 1 -P review.py -- \
  --expected-head "$(git rev-parse HEAD)" --out /tmp/pb08-v3
python review.py --verify --expected-head "$(git rev-parse HEAD)" --out /tmp/pb08-v3
```

PB-11 #629's initial torso/shoulder assembly is separate. Rebind and verify the groom on that exact revised geometry rather than assuming these review-only coefficients are qualified there. No shared producer or registered runtime changed. No wet/snow, physical GPU, pose stability or independent artistic acceptance claims.
