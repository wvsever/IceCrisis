# PB-04 — layered corneal optics v1 (DEV)

Original isolated procedural experiment under the repository license. Inspected base: `796887d6e6b8f3e69891cfc69541d8cdc83593b1`. No external photographs, models or textures. Existing producer, registered GLB, stage records and runtime shaders are unchanged.

The legacy runtime uses opaque clearcoat. This component instead separates the dark procedural iris from a closed corneal cap. The front cap retains the existing 13 mm eye radius, optical axis and 4.5% central bulge, with a provisional recessed iris at 12.3 mm radius. Outside the cap the iris surface is recessed; its fit against the actual eyelids and sclera needs review. No dimensions are represented as measured adult polar bear anatomy.

The numerical reference traces air → cornea (IOR 1.376) → aqueous medium (IOR 1.336) → iris, using Snell refraction and unpolarized Fresnel reflectance. It rejects rays leaving the modeled cap. It does not model multiple reflected paths, absorption, full ocular anatomy or wavelength-dependent dispersion. The Blender glass-shell visualization uses an isolated glass/air approximation, NOT the numerical aqueous-medium model or an exact reproduction of the WebGPU material. The opaque comparison also uses a reconstructed equivalent geometry, not the registered GLB.

## Executed local checks

Seven NumPy tests passed against the committed source and test Git blobs `2eed027cfba5abd91f16e7d2d32164a9ac88808b` and `8ef61f11f2c304df4515086a38ee9a8975221856`. Verified Snell's law, Fresnel normal/grazing behavior, total internal reflection, view-dependent UV shift, rim exit rejection, analytic normals, consistently oriented closed shell and UV bounds. At normal incidence the reference gave front reflectance 2.5043% and two-interface direct transmission 97.4745%; one oblique sample shifted iris UV by 0.007576. These are mathematical prototype results, not measured visual quality.

The unoptimized prototype has 1,536 shell and 736 iris triangles per eye (2,272 total), exceeding the current 783-triangle producer eye. This is intentionally a close-up DEV experiment, not a budget-compliant replacement. Reduce geometry, assess aliasing and compare against an opaque/analytic approximation before runtime admission.

## Reproduction and integration

```sh
python -m unittest discover -s games/arctic-leap/development/assets/polar-bear-cub/pb-04/corneal-optics-v1 -p test_optics.py -v
blender -b -t 2 --python-exit-code 1 -P games/arctic-leap/development/assets/polar-bear-cub/pb-04/corneal-optics-v1/build_review.py -- --revision "$(git rev-parse HEAD)" --out /tmp/pb04-optics-review
```

The exact-checkout Blender 4.5.14 builder generates a separate unrigged editable component with the original procedural iris texture, eight paired isolated eye crops (axial/oblique and neutral/low-key), numerical optical samples and output hashes. Blender execution, master generation and renders remain unperformed. Low-key is a controlled comparison, not a verified polar-night game profile.

PB-03/PB-11 must check fit and eyelid clearance against the integrated adult head. PB-09/PB-10 must review actual eye reflection, iris readability, lighting consistency, transparent-pass cost and WebGPU/WebGL2 parity before any runtime proposal. Preserve the existing head attachment and apply the shared reach transform once. PB-11 owns assembly and TST nomination; PB-12 independently reviews the integrated candidate. Do not copy this experiment into PRD or replace registered runtime bytes. No production authorization or visual acceptance is claimed.
