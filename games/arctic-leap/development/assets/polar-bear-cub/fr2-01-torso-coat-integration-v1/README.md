# FR2-01 — torso-v3 with regenerated coat review

Refs #727, #770, #840, #841, #886. Base 7dc3a7c4c0602bb9ba245c57b86d40ed7820b545.

Coat registration [run 52934412094](https://github.com/wvsever/IceCrisis/actions/runs/52934412094) succeeded, including clean DEV build. Exact selection 721dd72e71d8f56781089350091a122c28dea527, stage e2b7ec1689c2fe05ddf0c4c14af29b432ba9a34bcf201d95e37883db7dc19de9. #886 was still open at inspection; merge commit required to preserve its ancestry and activate actual automatic DEV capture. Existing registered Frost remains unchanged by this experiment. Independent #866 browser evidence qualifies controlled rest lighting only, not full gameplay.

The isolated FR2-03 #840 pair established subtle torso contour changes (sampled croup -9.48 mm, upper width +7.90 mm), but changed body/UV/skin and groom correspondence. Do not copy previous texture samples, vertices, skin weights or card arrays onto the remapped geometry. #841 corrected guard winding and localized throat atlas defects. Combine the exact existing wrappers, not the exported meshes.

## Three matched drafts

| Variant | Torso-v3 | Guard relief/winding | Atlas rescue |
|---|---|---|---|
| coat-control | off | on | on |
| torso-winding-only | on | on | witness-only |
| torso-coat | on | on | on |

Generate all three using one exact clean checkout and pinned Blender 4.5.14. Compose torso-v3 once after torso-v2 and before the existing limb/head fields. Recompute the groom, skin, UV and bake for each draft. Preserve source/GLB pairs and 54 original matched offline PNGs. The remapped off/on pair must have identical proposed atlas witnesses, actual guard arrays, geometry/rig/animation accessors and contour measurements; only atlas bytes may change. The old witness triangle numbers are not a new identity. Require at least two fresh isolated witnesses; insufficient witnesses block qualification and retain diagnostics, not permission to broaden the atlas rescue. Verify exported orientation, structural validity, independent fresh re-export, compatibility against same-head control and historical Frost, and deterministic candidate LOD reproduction. Measure actual contour delta with FR2-03's existing diagnostic.

Same-head comparisons isolate the selected interventions; current producer may differ from #841's historical checkout. Review actual face/side/clay and posed strain evidence before further registration. Do not mix in unaccepted paw, lip, orbital or iris changes. No stage records, production assets, game code, shared producer or existing evidence changed. No TST nomination or independent artistic/runtime acceptance claimed. CI execution pending at authoring.
