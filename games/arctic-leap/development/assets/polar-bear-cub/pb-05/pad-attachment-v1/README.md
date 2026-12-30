# PB-05 pad attachment v1 — evaluated DEV proximity audit

Pinned main 3ce88b5e7271aedaff8620116f25c8d3af242547; follows merged #625. Prior exact-head [run 52681432860](https://github.com/wvsever/IceCrisis/actions/runs/52681432860) reports successful load-0 and load-1 jobs with both review artifacts registered for head 77646869441f806e00edd180dd3888dedc3a1a59. Their image pixels were not independently inspected in this session.

New read-only audit consumes the load-0 review master and its exact-head report. It identifies 26 original pad components and their open attachment rims from actual generated topology, matches surviving authored vertices to the exported Blender body, reports coverage, excludes pad triangles from the local skin query and evaluates rest, crouch, launch and land using existing shape keys and armature. It records local closest-surface distances and outward normal projections for each pad at neutral and full cosmetic load. Missing correspondence or invalid samples fail closed; tangent-repair losses are reported rather than silently imputed. The nearest local surface and its normal are diagnostics, not a closed-volume inside/outside test. Positive offsets can flag suspect rim exposure but do not establish detachment. No arbitrary biological threshold is imposed before actual evidence review.

All-paws full load is an artificial stress case, not an anatomically correct animation curve. PB-07 owns motion/load timing; PB-06 owns joints and weights; PB-11 integrates qualified source. No changes to geometry, existing immutable DEV components, rig, gameplay, TST or PRD.

Run unit tests from this directory with NumPy. After generating and verifying the existing load-0 master in a clean pinned checkout, execute:

    blender -b -t 2 --python-exit-code 1 -P audit_pads.py -- --expected-head HEAD --review /tmp/pb05-neutral --out /tmp/pb05-audit/report.json

The existing PB-05 workflow runs this audit once on load-0 and uploads its JSON separately. Actual measurements and Blender execution remain pending for this new revision; inspect matched visual evidence and clearance changes before deciding whether local pad geometry or weights need correction.
