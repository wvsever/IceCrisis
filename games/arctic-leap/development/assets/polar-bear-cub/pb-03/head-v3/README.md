# PB-03 head-v3 — continuous cranial contour and mesh diagnostics

Pinned base: `8016604a1b16f1131b390c97b51ea22773c5b721`. Original repository-licensed development contribution.
Refs #576; [V2 run](https://github.com/wvsever/IceCrisis/actions/runs/52617607336),
[review artifact](https://github.com/wvsever/IceCrisis/actions/runs/52617607336/artifacts/18184474987),
[editable component](https://github.com/wvsever/IceCrisis/actions/runs/52617607336/artifacts/18185408424).
V2 artifacts retrieved and all 12 PNG sizes/hashes plus Blender component
size/hash independently recomputed. Source head e4df788c19fc42a7a553bcdcc9f48094c4b71798.
V2 is 144817 vertices / 144820 quads, component 14012377 bytes,
SHA-256 b1a4a2db33d6b99e1560668371e1745723911209387fab5cec89908a790280af,
max displacement 0.013072543267166892 m, reported reopened successfully by CI.

## Actual V2 review observations

Matched front, side and three-quarter clay and wire contact sheets show modest
crown reduction, a residual localized dorsal ridge in three-quarter, broad
rear cheeks and a heavy underjaw/throat fold. Clay is nearly white and
partially obscures surface relief. The regular dense quad grid is an unrigged
envelope, not facial animation edge loops. Separate nose, eye, fur, lip slit,
and posed jaw are absent. Do not equate this evidence to the approved GLB.

## V3 implementation

Start from the same raw producer surface, not by stacking V1/V2 offsets.
Use broader smooth longitudinal bands instead of isolated ellipsoidal bumps.
Reduce crown, rear cheek and submandibular bulk, retain restrained front jaw
and bridge, with no global rescale or longitudinal displacement. Coordinates
are authored hypotheses. Preserve eye/ear/nose and lip masks and the exact
PB-02 seam bounds from V2; PB-04 facial details remain unchanged. Mesh indices
and connectivity are unchanged. Lower review exposure one stop identically
for both variants; compare only within the new matched profile.

The review builder measures baseline/candidate triangulated quad area ratios,
edge length ratios, displacement and newly collapsed or reversed triangles.
It rejects new collapsed edges or triangles and reversed triangle normals.
The first V3 CI run detected one reversed triangle at full sculpt strength.
The builder now tries a fixed, descending set of positive global displacement
fractions in final envelope space, keeping the first passing candidate and
recording the applied fraction, requested displacement and initial rejection.
No gate is relaxed; if no candidate passes within the bounded budget, the
review fails. Reduced strength requires fresh visual assessment.
Baseline degeneracy is separately reported. These local diagnostics do not
prove global self-intersection freedom, deformation quality or retopology.
The existing CPU-only workflow creates matched renders and an editable
unrigged shape-key component, verifies saved coordinate/index equality,
and records the audit with exact-head hashes. V2 source and evidence remain
unchanged and independently reproducible at the historical head.

## Reproduce

Run `python -m unittest -v test_head_profile` here with NumPy.
Use the existing PB03 workflow or run from clean repo root with Blender 4.5.14:
```sh
blender -b -t 2 --python-exit-code 1 -P games/arctic-leap/factory/producer/pb03_review.py -- \
  --revision "$(git rev-parse HEAD)" --out /tmp/pb03-v3-review --component-out /tmp/pb03-v3-component
```

Actual V3 images, distortion metrics, editable bytes and independent artistic
acceptance are pending CI; no production files changed. PB-11 owns assembly;
PB-04 owns detail geometry, PB-06 rig and PB-12 independent diagnostics.
No assertion of agreement or exclusive allocation. Frost references remain
external links only; no exact individual reconstruction or copying.
