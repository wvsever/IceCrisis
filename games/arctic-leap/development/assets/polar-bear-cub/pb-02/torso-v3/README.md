# FR2-03 torso-v3 — incremental DEV proposal

Pinned main: `58e83e04b453603c9f70f34dc1bb27e0ca7abcb1`. Reconciled open PRs #758/#762/#763 (visual testing, not torso). Prior torso-v2 remains immutable. Integration owner FR2-01 alone decides whether to assemble this proposal. No stage or runtime changes.

## Original evidence actually inspected

[PB-11 run 52770737396](https://github.com/wvsever/IceCrisis/actions/runs/52770737396), [artifact 18250150747](https://github.com/wvsever/IceCrisis/actions/runs/52770737396/artifacts/18250150747); downloaded ZIP independently SHA-256 verified: `6d19add739ce3254de299fa31eb43603e86cbf1e6f09bf11bfea7b9403cde3bd`. Assembly head `5fed6fa04f7a75893c827d785e270477f853a407`, Frost descriptor directory `85fbc1f35e56e37f0d66c3d038bb704060a5ba006553969b3e73b5092f40619f`. Assembly reports GLB SHA-256 `c74c44f436088cd3c6719153b7c65e1b439c453170a4c6a274091a4359ec6711`. The original six side/front/rear clay and cards-on PNGs were decoded and individually verified against assembly.json; no screenshot substitution.

| Observation on these exact offline renders | Proposed hypothesis/control |
| --- | --- |
| Side: prominent rounded croup, shallow central ventral contour | Modest dorsal rump reduction and midline abdominal fill |
| Front: bulky shoulder/chest and steep neck transition | Restrained neck-root relief; no lateral limb or head editing |
| Side: uniform trunk mass | Small rib volume addition behind shoulders |
| Rear: no obvious gross asymmetry, prominent rounded pelvis | Preserve lateral pelvic mass; measure actual symmetry after remeshing |

Clay confirms geometry contribution; fur cards accentuate apparent coat bulk, which belongs to FR2-08. Limb, face and paw defects remain with their specialists. These are artistic hypotheses based on model evidence and the adult target in [adult-polar-bear.md](../../../../../docs/adult-polar-bear.md), not zoological measurements or verified individual likeness. F01/F02 original source was inaccessible in this session; no third-party photography downloaded or copied. Original three-quarter/top views and actual Frost browser screenshots remain missing. Compatibility report is review-required (geometry/UV, skin and groom remapping); no acceptance.

## Proposed field change

Use the existing torso-v2 wrapper first, then `torso_refinement.review_field(existing_field, bear_rig.SHIFT)`, then the existing limb/head modifiers. Do not apply twice or substitute this for V2. Signed offsets at authored control centers are approximately +12 mm rump, -9 mm ribs, +7 mm nape, -12 mm central belly (positive removes volume). These are implicit field values, NOT measured vertex displacement. Smooth gates protect distal limbs, lateral lower limb domain, tail and head region; incremental delta is bilateral. Full model symmetry is not established by this overlay. Chest/limb transitions remain subject to FR2-05/06 agreement; avoid expanding the support without review.

Local numerical tests: four passed on NumPy; sampled 76,384 author-space points, observed delta range -11.9464 to +11.8540 mm. Tested protected-domain exact zeros, bilateral symmetry, finite bounded samples, continuity at selected boundaries, shift/dtype and input immutability. No Blender executable in this session, no fresh mesh, posed tests or candidate render. Numerical tests are not proof of topology parity, correct rig/groom mapping or artistic improvement.

Run `python -m unittest -v test_torso_refinement` from this directory. Integrator should verify the exact overlay and compare two otherwise identical Frost recipes (not integrated-vs-Frost with multiple changed components). Keep original baseline bytes and record component hashes, actual model SHA, changed geometry, topology/connectivity, skin/UV/groom compatibility and deformation reports. Reuse PB-02 contour witnesses as descriptive measurements, not V2 directional gates for V3. Capture same side/front/rear clay and cards-on views plus dorsal and three-quarter views when supported. Review adjacent limb transitions and walking/crouch/landing with FR2-05/06. FR2-02 reviews against F01/F02; FR2-08 checks coat follows skin. Request VPT-01L matched authorized DEV browser captures on WebGPU and WebGL 2 once #727 is resolved. No production modification or promotion.

Refs #727, #496.
