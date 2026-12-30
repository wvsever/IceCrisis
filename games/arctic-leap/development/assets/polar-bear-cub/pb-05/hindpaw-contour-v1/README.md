# FR2-06 hindpaw contour v1 — isolated DEV experiment

Pinned main: `58e83e04b453603c9f70f34dc1bb27e0ca7abcb1`. Refs #668, #727, #707, #575, #625, #645. Original procedural source only; no modification to an approved model, stage pointer, rig, groom, collision or existing tests.

## Original evidence inspected

- [Legacy WebGPU gameplay](https://github.com/wvsever/IceCrisis/actions/runs/52740635985/artifacts/18236763380): original first engine-spawn PNG, SHA-256 `57f14100daa40ddd5b6bbb0023a36d338e42816b34d53cd539f85a5edcf8d10d`, archive CRC clean. Hind feet appear rounded/narrow at gameplay scale; toes and claws are not distinguishable from the camera. This does not prove missing digits or claws.
- [Integrated Blender assembly](https://github.com/wvsever/IceCrisis/actions/runs/52770737396/artifacts/18250150747): archive SHA-256 `6d19add739ce3254de299fa31eb43603e86cbf1e6f09bf11bfea7b9403cde3bd`, CRC clean. Inspected matched rear and hindpaw clay/cards-on views of integrated and Frost variants. Frost still has a rounded heel, continuous dorsal silhouette and low-relief toe separations; some of the long cards obscure the distal transition. Pads/claws visible in profile. No compelling paw contour change from limb-v1, which intentionally stops at Y=.105. Frost clay hindpaw SHA-256 `e317197507afa8fab7fa2e6cc079c064f6e2e66c8b6ccd18a8557ac09f781254`; Frost cards-on hindpaw SHA-256 `fcd5ccf65c4e184bf4f9fb8f041992858f1e5dd2017bf488573fb737dab48884`. This is offline evidence, not proof of a registered adult runtime defect.
- Reference links: F01/F02 and F03/F05 in adult-polar-bear.md. No third-party image copied. The dated Misha article and filmmaker gallery were located; detailed individual paw measurements unavailable.

## Proposal

A conservative experimental dorsal-only field: lateral heel shoulder (up to 3 mm added signed field) and four restrained web valleys (up to 2.5 mm). The input is the existing five hind digit landmarks and exact ankle frame; no changes to toe reach, foot placement, contact plane or claw roots. Zero below Y=.052 and above Y=.103; no forepaw change in producer frame. Field values are authored controls, not measured anatomical displacement or tissue physics. Regeneration may change mesh/weights; contact and pad embedding still require actual checks.

From this directory run `python -m unittest -v test_hindpaw_contour.py`. FR2-01 alone may integrate as a separate review recipe after the existing limb wrapper:

```python
from hindpaw_contour import review_field as hindpaw_field
bear.field = hindpaw_field(bear.field, bear_rig.SHIFT, bear_rig.ANKLE,
                           bear_rig.HIND_OUT, bear_face.toes(False))
```

Include the component file hash in the dependency record and keep the original integrated Frost recipe as comparator. Regenerate skin, weights, attached surfaces and groom together; never transfer component vertex indices. FR2-03: preserve upstream leg seam; FR2-07: verify contact, pad embedding, claws and evaluated gait; FR2-08: inspect distal groom without disguising geometry; FR2-01: immutable DEV integration and matched renders. Do not double-apply toe splay or change existing pad-contact tolerances.

## Required qualification

Compare matched rear, side, hindpaw dorsal and sole clay/cards-on at exact camera/light and original PNG hashes. Inspect crouch, launch, land and walk, including both feet, pad/skin rim attachment and unchanged floor contact; require full rig/GLB validation. Once #727 resolves, capture actual paired WebGPU and WebGL2 browser rear gameplay and close-up views with the same seed 20261227, tick 0, camera, low daylight, 1920x1080 DPR 1, plus pose views. Keep #668 open until the visual finding is independently resolved. No new master/render or runtime comparison claimed by this source-only increment.
