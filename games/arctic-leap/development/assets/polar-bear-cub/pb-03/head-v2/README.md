# PB-03 head-v2 — topology-preserving review sculpt

Base main: `7fe12d35f6e6c14a8bef11d289749c089ac2aef3`. Original authored code under repository license.
Prior evidence: [PR #525](https://github.com/wvsever/IceCrisis/pull/525),
[exact-head run 52593789650](https://github.com/wvsever/IceCrisis/actions/runs/52593789650),
[artifact 18176471944](https://github.com/wvsever/IceCrisis/actions/runs/52593789650/artifacts/18176471944).
All twelve PNG bytes and lengths matched the report in the retrieved archive
for head 96748736598ab4690da1aa9301bc0d67857af0d7. Visual inspection of matched
clay and wire contact sheets: v1 lowers part of the forehead but leaves a
visible dorsal ridge/step in three-quarter and side views, rounded front
cheeks and a strong underjaw/throat fold. The raw quad grid is dense and not
designed as facial animation edge loops. The overbright clay and absent
separate face details limit judgment of the orbit/muzzle. These are observations
of the regenerated skin envelope, not the registered GLB.

## Geometry

V2 replaces v1's review-only implicit field offset with an explicit bounded
vertex sculpt on a single baseline surface-nets mesh. Broad dorsal flattening,
lateral rear-cheek compression, a restrained nasal bridge and rear mandibular
lift address the observed shape. Front mandibular volume is retained with a
small downward adjustment. Smooth squared-radius support, signed-X symmetry
and a continuous lip transition reduce local ridges and avoid the old hard
mask switch. No longitudinal displacement; no global head scale change.
Coordinates and strengths are authored hypotheses, not zoological measurements.
No Frost photographs were copied, downloaded or stored; see the merged
adult reference catalogue for external links.

Input is producer model-space before reach, with SHIFT and EYE passed from
bear_rig. Correction is zero at author z <= .365 or y <= .555. Eye/ear/nose
clearances retain the original v1 inner/outer radii. Lip correction is zero
within 8 mm of mouth(z) for z >= .483, with smooth longitudinal onset .463-.483.
No changes to PB-02 torso, PB-04 detail assets, PB-06 skeleton or PB-08 grooming.
Same vertex ordering and face connectivity across both review variants; no
retopology or guarantee of deformation quality. PB-11 owns assembly.

## Reproduce / inspect

Run `python -m unittest -v test_head_profile` here with NumPy. The dedicated
PB-03 review workflow now tests this component, renders baseline and v2 from
the same indexed mesh and produces a separate editable component artifact.
The component is a Blender mesh in producer Y-up coordinates after reach,
with Basis and PB03 head-v2 shape keys; it is unrigged and untextured, not a
recovered master. It is generated outside the repository, reopened, and its
coordinates and face indices checked before recording the SHA-256. No binary
has been committed; use a separate immutable development revision after
verified transfer if the integration owner accepts it.

From a clean checkout with pinned Blender 4.5.14:
```sh
blender -b -t 2 --python-exit-code 1 -P games/arctic-leap/factory/producer/pb03_review.py -- \
  --revision "$(git rev-parse HEAD)" --out /tmp/pb03-v2-review --component-out /tmp/pb03-v2-component
```

Actual v2 Blender output, topology deformation/skin weights, attachment fit,
artistic acceptance and runtime integration remain to be verified. No
production model changes, independent approval or exact Frost likeness claimed.
