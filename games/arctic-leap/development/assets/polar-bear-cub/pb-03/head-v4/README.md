# PB-03 head-v4 — attachment transitions and rigged review

Pinned main: `ddeb71f5bb163b7bb98e5b1196bad077f08738ab`. Repository-licensed original development source.
Refs #601. [Successful V3 rerun](https://github.com/wvsever/IceCrisis/actions/runs/52627071606)
at 2691f8db1ee1a6c8250a0d5b54b619feae84017a. Both archives retrieved;
all 12 PNG sizes/hashes and editable Blender bytes verified.
[Review](https://github.com/wvsever/IceCrisis/actions/runs/52627071606/artifacts/18190880963)
and [component](https://github.com/wvsever/IceCrisis/actions/runs/52627071606/artifacts/18189094298).
Component SHA-256 523e8a7a9b9422e81e505f061dce0742f9d6d769205fe49bd569263cde0d0fcb.

V3 retained 144817 vertices / 144820 quads. Initial full-strength candidate
reversed one triangle, so the existing audit selected 87.5% strength:
17.165 mm maximum displacement, no new collapsed or reversed triangles.
Edge-length ratios 0.5831–2.1060; area ratios 0.4550–1.8823.
This is not artistic acceptance. Actual matched clay views show a raised
orbital ring, an abrupt mouth-corner notch and a discontinuous forehead
contour where protected zones meet the sculpt. Do not integrate V3 as-is.

V4 broadens the guard ramps, reduces magnitude and avoids adding volume
near the bridge/front jaw. It retains the original inner attachment masks,
neck boundary, bilateral symmetry and Z coordinates. V4 is evaluated
from the baseline, not layered on prior revisions. These are conservative
authored hypotheses; no Frost images copied or stored.

The existing envelope review still checks local mesh distortion and
records the selected attenuation. New inverse-field adapter regenerates
the original producer's skin, actual mouth slit, lining, normal/UV maps,
groom, vertex weights, skeleton and animations in a separate Blender
process. It uses the chosen review strength in pre-reach author space;
the regenerated mesh is a different triangulation, not an index
transfer or byte-identical version of the envelope. Convergence is checked,
and the source field is restored even on failure. No canonical code or
registered assets are modified.

The rigged review job saves and exports the genuine regenerated master,
checks the saved rig's names, parents, joint positions and four-influence
normalized weights, verifies GLB skin/clip inventory and self-contained
dependencies, and hashes actual outputs. These checks are a subset of
full Factory/PB-11 compatibility, not proof of deformation or artistic
quality. PB-11 alone assembles integrated DEV; coordinate PB-04 facial
details, PB-06 rig, PB-08 grooming and PB-12 review before TST.

Reproduce using the existing path-filtered PB03 workflow with pinned
Blender 4.5.14. Numerical fixtures:
`python -m unittest -v test_head_profile_v4` in this directory (NumPy).
The workflow first generates exact-head v4 envelope review evidence,
then runs:
```sh
blender -b -t 2 --python-exit-code 1 -P games/arctic-leap/development/assets/polar-bear-cub/pb-03/head-v4/build_rigged_review.py -- \
  --head "$(git rev-parse HEAD)" --review /tmp/pb03-review/report.json --out /tmp/pb03-rigged
```
Actual V4 outputs, compatibility, facial deformation and visual quality
remain unverified until the run. No production model changes, approval
or stage promotion. No exclusive claim or reviewer agreement asserted.
