# PB-04 — muzzle whiskers v1 (DEV)

Original procedural facial component, review only, under the repository license. Inspected base: `fa5c223295717ca803c6f35b5d1445c2105ff694`. No external photographs, models or textures used. No change to canonical assets, stage manifests, runtime assets or the existing producer.

## Geometry and integration

Reuse the existing asymmetric follicle pattern from bear_coat.FOLLICLES (8 left, 9 right). Find roots by bracketing the outermost lateral skin-field crossing, derive normals from the field, embed the first centre slightly beneath the skin, and reject unsuitable roots and centreline penetration. Generate independently tapered closed hexagonal tubes, with curved centreline, varied 12–20 mm author-space length parameters and 0.10–0.19 mm root radii. These are provisional artistic values, not measurements of Frost or the adult model. The geometric maximum is 17 strands × 108 triangles = 1,836 triangles before any downstream LOD. Rejects are recorded, not silently replaced or interpreted as accepted geometry.

Input is shifted pre-reach rest space. Apply the producer's shared bear_rig.reach exactly once; mesh outputs are exported-rest coordinates. Intended attachment is the head joint, not jaw or lid; component metadata is not actual skinning. PB-03/PB-11 must reproject and verify roots on the selected integrated DEV skin; source-field projection does not prove fit against a decimated, posed or fur-covered mesh. PB-08 must review visibility through facial fur and PB-09 must qualify material response and subpixel stability. No change to shared grooming or runtime shaders. Do not copy the full component into production or nominate TST independently.

## Verification

Run from the root:

```sh
python -m unittest discover -s games/arctic-leap/development/assets/polar-bear-cub/pb-04/whiskers-v1 -p test_whisker_geometry.py -v
blender -b -t 2 --python-exit-code 1 -P games/arctic-leap/development/assets/polar-bear-cub/pb-04/whiskers-v1/build_review.py -- --revision "$(git rev-parse HEAD)" --out /tmp/pb04-whiskers-review
```

Four NumPy unit tests passed locally on synthetic ellipsoid fixtures (surface projection, normals, closed manifold and winding, taper, deterministic topology, reach, asymmetry and invalid-root rejection). Committed source and test Git blobs were checked against tested local files: `867dc286491691e33bde63b123af1e961aebd29c` and `bb02d418b60b4d7431b61368756484c9cfd301a1`, respectively. This is not a test of the actual producer skin or a Blender result.

The pinned Blender 4.5.14 builder saves an original unrigged editable component outside the repo, creates eight paired neutral/side-lit muzzle clay renders, and records root rejections and hashes. Blender is unavailable in the authoring environment; the builder, actual root acceptance, master creation and renders have not been executed. Compare actual fur-on neutral and gameplay lighting, idle and open-mouth poses; check intersecting strands, silhouette, restrained visibility, skin seam, actual WebGPU/fallback response, and LOD cost. No artistic or runtime pass claimed. Reference catalogue: [adult bear specification](../../../../../docs/adult-polar-bear.md), links only. PB-12 independently reviews the actual integrated TST revision.
