# PB-04 — inner-ear cartilage v1 (DEV)

Review-only original procedural component; not a production candidate or accepted adult model. Base inspected: `8faf51db1815cbcb748848f9e28fbc0550b14fbb`. Provenance: original authored mathematical surface relief for IceCrisis under the repository license; no imported images, meshes or textures. No editable master, binary asset or render is claimed in this revision.

The existing producer's ear is a smooth union with a single ellipsoidal bowl. This component proposes a more differentiated conchal recess and restrained cartilage fold without enlarging the ear or moving its root. The offsets are limited to ±3 mm in the current provisional author frame; they are artistic hypotheses, not anatomical measurements. A slight side-dependent variation affects only the interior. No unique animal markings are reproduced.

## Interfaces

PB-03's [head envelope review](../../../../../factory/producer/pb03-head-review.md) protects the existing ear center (.089,.726,.346) within 34 mm. PB-04 uses that region, excludes the posterior wall and outer aperture, and preserves the existing ear bone root (.072,.710,.349). Input uses producer pre-reach rest positions after SHIFT (0,0,-.10), +Y up, +Z forward. Compose the offset with the existing skin field only in a development review. Reassess the exact adult geometry, root, skin weights and final reach transform with PB-03/PB-06/PB-11 before assembly. PB-08 owns fur length/density and the existing ear recess mask; no grooming change is made. Neither the producer nor game imports this component.

## Review

From repository root, with NumPy and Blender 4.5.14:

```sh
python -m unittest discover -s games/arctic-leap/development/assets/polar-bear-cub/pb-04/ear-cartilage-v1 -p test_ear_profile.py
blender -b -t 2 --python-exit-code 1 -P games/arctic-leap/development/assets/polar-bear-cub/pb-04/ear-cartilage-v1/build_review.py -- --revision "$(git rev-parse HEAD)" --out /tmp/pb04-ear-review
```

The builder requires a clean tracked checkout and exact HEAD, generates matched original local clay crops for both ears under neutral and side lighting (16 views), and records revision, component hash, geometry counts and render hashes. Crops deliberately have cut edges; these are neither rigged meshes nor runtime evidence. Verify visible fold and recess, rounded silhouette, unchanged ear base and no unintended ridges. Review with fur-on and posed complete model before integration. Actual render execution and visual comparison are outstanding; Blender and test execution were not available during authoring. No runtime WebGPU claim.

References: [adult polar bear specification](../../../../../docs/adult-polar-bear.md), especially F04 (gallery candidate; identity/year not separately verified). Open external source pages only; no download or reuse. No new photographic comparison was performed in this increment.

Do not publish to candidates/, assets/ or game/public/. Preserve the owner-approved runtime bytes. PB-11 alone assembles reviewed components; PB-12 independently assesses original exact-revision renders. Whisker geometry and physical corneal optics remain separate work.
