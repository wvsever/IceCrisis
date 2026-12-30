# PB-04 — budgeted opaque eye optics v1 (DEV)

Original procedural numerical prototype under the repository license. Inspected base: `8067f74712e42b178d7a6fe7473129025a0b77b1`. Follow-up to #603; the previous immutable [layered reference](../corneal-optics-v1/README.md) is not modified. No external images, geometry, textures, runtime source, stage records or approved asset changes.

## Candidate

One opaque surface (14 rings, 28 segments, 756 triangles per eye) preserves the existing analytical outer envelope and eye-local UV convention. Collapse the two-interface reference into a single effective refracted ray (IOR 1.336) and one iris-sphere intersection, with independent front dielectric Fresnel reflectance using IOR 1.376. Sample the existing iris texture by the returned UV; no screen-colour lookup, separate corneal mesh or transmission render pass is required by this algorithm. This is an analytical approximation, not physical transmission through an actual model.

Fade the refracted UV correction smoothly over projected eye diameters of 6–20 pixels and toward the modeled cap rim (0.50–0.70 rad). Skip the iris intersection entirely when the correction weight is zero. Keep the dielectric reflection continuous at the rim. A bounded footprint-dependent roughness heuristic (0.10–0.26) is proposed for subpixel specular filtering. Thresholds and filtering are provisional, not hardware- or image-qualified. The caller must supply projected diameter and an angular normal footprint in radians; no actual derivatives, temporal filter, view transforms or shader integration are implemented here.

## Executed local verification

Seven NumPy tests passed against exact Git blob copies:
- layered reference `2eed027cfba5abd91f16e7d2d32164a9ac88808b`
- opaque prototype `c80938dfcf1a4efb313ce7e69b71b5eff089a9aa`
- tests `f739b3af7243ebb547582a3582bbbc8e38920528`

| Numerical result | Value |
| --- | ---: |
| Triangles per eye, layered reference | 2272 |
| Triangles per eye, current producer | 783 |
| Triangles per eye, candidate | 756 |
| Central-cornea sample count | 720 |
| Missing paired intersections | 0 |
| Maximum Euclidean normalized UV error | 0.0009281201 |
| RMS Euclidean normalized UV error | 0.0005224506 |
| Maximum UV error in 256px texels | 0.237599 |
| Maximum absolute front reflectance error | 5.56e-17 |

Sampling covers ten polar surface angles from 0 to 0.45 rad, eight azimuths, and nine incident directions per point (normal, 30 and 60 degrees in four tangent-plane directions). Errors compare unblended analytical UV to the layered numerical reference, not rendered images, interpolated triangle UVs, actual material response or the entire cap. Front Fresnel agreement follows from the shared front-interface formula. Separate tests check size/rim continuity, inactive ray skipping, monotonic roughness, finite inputs and mesh budget. The maximum measured error is not a global optical error guarantee.

Reproduce from repository root with NumPy:

```sh
python -m unittest discover -s games/arctic-leap/development/assets/polar-bear-cub/pb-04/opaque-eye-optics-v1 -p test_opaque_optics.py -v
cd games/arctic-leap/development/assets/polar-bear-cub/pb-04/opaque-eye-optics-v1
python -c 'from test_opaque_optics import compare; import numpy as np; e,f,m=compare(); print(len(e),m,e.max(),np.sqrt(np.mean(e**2)),f.max())'
```

## Handoff and limits

PB-03/PB-11: confirm the selected integrated eye radius, eyelid fit, normals, mesh and optical basis; author-space → reach → export exactly once. PB-09/WG-03: port the math to a shared opaque node material only after agreeing on rest-frame eye basis, normal/view interpolation, texture sampling, footprint estimation and material energy accounting. Do not double-add Fresnel over the existing clearcoat; use one coherent dielectric response. PB-10: compare actual direct/indirect light, moving highlights, daylight and polar night. PB-12: independently review exact TST evidence.

No Blender export, actual GPU shader, render, physical hardware benchmark or visual acceptance has been performed. The numerical workload and triangle reduction are not measured frame-time improvements. No runtime-ready model or actual material replacement is claimed. Preserve existing legacy eye material until the DEV candidate is integrated and qualified.
