# AR-04 — Fiber optical response, first review increment

Pinned base: `c8bdf2e26c285190f280a2d653c3a8221e1142d3`. Runtime scope: active `nodeHair()` / `FurLight` in fur-node.ts, shared TSL helper in shaders/fiber-optics.ts. No model, atlas, grooming, weather simulation, stage, light profile, gameplay or legacy GLSL modifications.

## Investigation

The active shader already contains shifted directional lobes, depth and grazing attenuation, colored indirect occlusion, guard/underfur share, wetness, snow, submerged color, and far lobe broadening. Its half-vector lobes lack explicit radial agreement and its direct wet glint can reach a high amplitude. Existing opt-in NodeBearCoat is not a second production path to expand. FR2-09 [#794](https://github.com/wvsever/IceCrisis/pull/794) attributes persistent under-jaw patches to undersampled atlas islands after controlled diagnostic isolation in [#773](https://github.com/wvsever/IceCrisis/pull/773); do not conceal that problem with light boosts. FR2-01 registration [#727](https://github.com/wvsever/IceCrisis/issues/727) remains a dependency for adult-stage browser evidence.

## Optical model and limitations

Marschner et al., [Light Scattering from Human Hair Fibers (2003)](https://www.graphics.stanford.edu/papers/hair/) separates longitudinal and azimuthal scattering and R, TT, TRT paths. d'Eon et al., [An Energy-Conserving Hair Reflectance Model (2011)](https://eugenedeon.com/pdfs/egsrhair.pdf) treats rough dielectric cylinders with normalized angular response. Chiang et al., [A Practical and Controllable Hair and Fur Model for Production Path Tracing (2016)](https://media.disneyanimation.com/uploads/production/publication_asset/152/asset/eurographics2016Fur_Smaller.pdf) extends internal paths and absorption. [Epic real-time hair/fur](https://www.unrealengine.com/tech-blog/an-early-look-at-next-generation-real-time-hair-and-fur) describes the need for strand scattering and self-shadowing.

The shader uses view-space tangent T, L and V. Radial cosine is (L·V - (T·L)(T·V)) / sqrt((1-(T·L)^2)(1-(T·V)^2)), with epsilon protection, axial confidence fade and footprint averaging. Modulate existing shifted R-like, TT-like and secondary/TRT-like terms by bounded broad azimuth weights. Reduce excessive wet specular amplitude and reserve diffuse amplitude for the direct glints; never add emission. Coefficients are artistic initial values, not measured Frost fiber optical constants. Existing indirect colored occlusion and shadow envelope are approximate multiple-fiber transport, not dual scattering or volumetric self-shadowing. The response is not a normalized BSDF or proof of energy conservation; the reserve is only an amplitude heuristic. No new texture taps, dispatches, buffers or per-frame allocations; actual shader cost unknown. Existing WebGL 2 legacy shader remains unchanged; optional effect divergence is explicit; validate existing fallback playability, not feature parity. Shared TSL helper is available to future strand renderers, not automatically installed in them.

## Qualification plan (not executed)

1. Exact-head game typecheck, unit tests (radial oracle), strict actual WebGPU rendered-frame shader validation and existing WebGL 2 regression lane. Record skips or failure; unit oracle is not GPU equivalence.
2. FR2-01/VPT-01L register immutable adult DEV comparison selection. Capture baseline and candidate game commits with the same verified model revision, actual backend, seed/tick, camera, LOD, exposure, viewport and weather. Use the existing capture catalogue/profile controls, do not invent case IDs. Neutral daylight, overcast, direct sunlight, golden hour, polar night; dry, wet, drying, snow; close fur, full silhouette, face/paws, gameplay distance and LOD boundary. Capture original PNGs with SHA-256 and exact run/artifact IDs. If a profile or isolated weather witness is unavailable, route to VPT owner and report the gap. No substitute legacy image.
3. Inspect patch visibility, highlight shape and color, wet/dry contrast, temporal stability, dark anatomy, self-shadowing and silhouette; compare clipped luminance and highlight-area distribution with matched exposure. Capture original images and avoid interpreting atlas defects as shading failures. AR-02/03 own strand geometry and dynamics; AR-08/09 own lighting/performance integration; FR2-08/09/10 own coat/asset/lighting coordination. FR2-11 (#496) independently reviews before any acceptance; FR2-12 coordinates matched evidence (#770).
4. Report observed native GPU pass timing if supported, frame distributions on representative physical integrated/discrete devices, comparable draws/triangles and resource counts; software timing is diagnostic only. No invented hardware budget. Record missing timing support rather than estimated performance claims.

Status: proposed runtime change with tests; no executed CI, original matched adult captures, hardware cost or independent acceptance yet. Keep scope separate and do not merge on a subjective improvement claim.

## Second increment — backend angular witness

Base `70ba77696fcb2d68d2ad3308a19d1d3544cf99a6`. PR #799 merged at `86fd9bc46a576a24211b2e29b4e4aed3a03b0503`. Its original Game QA [52847199487](https://github.com/wvsever/IceCrisis/actions/runs/52847199487) and software graphics capability QA [52847199594](https://github.com/wvsever/IceCrisis/actions/runs/52847199594) report success; newer reruns were in progress/queued at inspection. These run statuses are not adult model acceptance.

Add isolated fixture ar04-fiber-optics.html to the existing GPU-02 shader-foundation test without renaming tests or modifying GPU-09 coverage gates. On both actual TSL backends, render 11 uniform samples to a linear render target; compare RGB against independent frozen scalar expectations with two-byte quantization tolerance, check opposite radial directions, perpendicular directions, axial degeneracy, near-axial fade, distance fade, axis reversal, light/view swap and repeated input. Capture native shader diagnostics, cold fragment source characters and absence of steady recompilation. This is a synthetic helper witness, not a full coat or legacy GLSL comparison. Source character counts are not GPU execution time. No runtime parameter change or new workflow. Existing portable WebGPU unsupported behavior and strict software lane apply. Exact-head test execution pending; actual adult-stage original screenshot evidence and physical GPU timing still outstanding.

## Third increment — registered Frost controlled optical comparison

Inspected main `048a92ec59b1f801585a3364fb02a6eb79e93556`. #824 merged at e07158de894165df6d62d13bc8b42225c45cce8f. Exact PR head d15dcf30acd3b675f2324722a34872d52383724a Game QA [52906372380](https://github.com/wvsever/IceCrisis/actions/runs/52906372380) and strict graphics [52906372319](https://github.com/wvsever/IceCrisis/actions/runs/52906372319) passed, including Require actual TSL backend fixture witnesses in software WebGPU job 163793055843. Artifact metadata: 18306405891 (software WebGPU, includes TSL fixtures); original attachment bytes not inspected here. No hardware timing claim.

FR2-01 #788 merged; the current main DEV manifest resolves to the registered Frost revision. [Clean build verification](https://github.com/wvsever/IceCrisis/actions/runs/52846203983) is reported successful for both selections. Use **the same Frost model for both shader variants**, not the earlier anatomical comparator.

- Game control: c8bdf2e26c285190f280a2d653c3a8221e1142d3.
- Game treatment: 4a2978758664eccd85b536261609dcc062886f61 (direct child; #799 modifies only fur-node.ts plus helper, test and documentation).
- DEV selection commit for both: 5fd2f275a2cc4d26b00f5947756de7ddf5f0a9de.
- DEV revision: 51af657afaad8ab5760dc554696909d59b331854398c84f97a3f0104eb1f588d.
- GLB SHA-256: c74c44f436088cd3c6719153b7c65e1b439c453170a4c6a274091a4359ec6711.
- Levels SHA-256: 30b4d3642f036560bb3c0045f68a06e34d2ebe9c6c6c5b13f4fe4a32f522d990.

Both game revisions have identical staged environmental capture spec, config and registry blobs. Preflight each through current arctic-leap-visual-playtesting.yml, then only launch compatible bounded slices on passing preflights. Use workflow inputs commit=control/treatment, model_stage=DEV, model_selection_commit and model_revision above, build_run=off, backend=webgpu. For preflight use profile=preflight, catalogue_slice=all. For first matched captures use profile=comprehensive and catalogue_slice=environment:gameplay-daylight-medium then environment:gameplay-recovery-daylight-medium (dry and water transitions). Subsequent bounded lighting context slices: environment:landscape-overcast-medium, environment:landscape-golden-hour-medium, environment:landscape-aurora-medium. Daylight is the existing game profile, not separate calibrated neutral and direct sun profiles; aurora is an available night profile, not every polar-night condition. Landscape framing may be insufficient for coat detail; do not score unobservable fur. VPT-01L/A owns dispatch/capture; no automatic registration event assumed for #788, and no new workflow or synthetic main push. Existing connector has no dispatch action. Do not equate an initial current-main capture with shader-only causality.

After authenticating original archives and decoding images through existing VPT controls, run game/e2e/visual-capture-environment-compare.mjs on each matched pair (no allowed asset changes). Then run game/ci/ar04_optical_pair.py with both original capture-run.json receipts, both original PNGs, exact case ID and a JSON region file (same manually confirmed rectangle bounds; format from fr2_lighting_regions.py). The wrapper reuses FR2-10 measurements and rejects differing model settings, runtime asset inventory, state, pose/camera, non-native backend and corrupted bytes. Report signed RGB/luma shifts and saturated display-code area fraction changes, not HDR clipping or a subjective improvement score. Regional metrics are diagnostics, not segmentation. Maintain independent #496 review. No capture execution or new original pixels inspected; no physical GPU cost established. Scoped Python tests exercise synthetic PNGs and negative mismatches only.

## Fourth increment — original Frost component-isolation review

Inspected main `7dc3a7c4c0602bb9ba245c57b86d40ed7820b545`. #853 merged at 6af6e9cabad2ca571da4c349ac5896a4130d4305; all seven exact-head workflows reported success. That does not establish that the newly added Python unit tests ran. REF-05/#878 is merged, but the operation registry still says disabled-until-owner-approval-and-live-qualification and resource budgets unset-block-admission-until-REF-04-qualifies. The admitted visual.capture design is fixed to adult-dev-initial, not an arbitrary environmental slice or shader comparison. No request or activation attempted.

Downloaded original WebGPU controlled fixture [run 52934519854](https://github.com/wvsever/IceCrisis/actions/runs/52934519854), [artifact 18318035234](https://github.com/wvsever/IceCrisis/actions/runs/52934519854/artifacts/18318035234): 992760 ZIP bytes, SHA-256 2d22ff4bb0aeae656464905d9d806b7643e824d800e8595d6010fe3f2b818dce matches API metadata; ZIP CRC passed, all 16 original case PNGs decoded at 640x360 and matched receipt hashes. Exact head ee5f304d4acb2f3665f8147111f3ac32a92febbc, selection commit same, registered DEV revision 51af657afaad8ab5760dc554696909d59b331854398c84f97a3f0104eb1f588d, GLB c74c44f436088cd3c6719153b7c65e1b439c453170a4c6a274091a4359ec6711, levels 30b4d3642f036560bb3c0045f68a06e34d2ebe9c6c6c5b13f4fe4a32f522d990, requested=actual WebGPU, zero reported browser/external/resource errors. Fixture authored rest pose, medium, fixed exposure 2.2, 9 shell layers, one lock mesh, 11 calls/127665 triangles (including non-bear draws), software rendering only. WebGL2 archive was verified by VPT-01H separately, not by this reviewer.

Manually inspected neutral, daylight, wet, direct-only, no-direct, overcast, golden hour, polar night and hidden control images. Dry neutral/overcast coat appears cream/ivory with broad irregular shading; daylight has cooler reflected color. Wet coat is darker; no obvious uniform metallic highlight at this scale. Direct-only illuminates a narrow upper silhouette while most visible flank is black. Mottling persists with direct light disabled. These are fixture observations, not photorealism acceptance or a diagnosis of a particular indirect shader term.

Fixed original-resolution manual half-open rectangles (not reusable after any camera/model change):
```json
{"neck":[274,138,289,151],"shoulder":[301,144,321,165],"flank":[352,151,380,177],"dorsal":[337,127,359,135]}
```

Measured from original decoded pixels using 0.2126R + 0.7152G + 0.0722B display-code luma, mean / P90−P10 (0–255). This is not scene-linear radiance or additive transport.

| Case | Neck | Shoulder | Flank | Dorsal |
| --- | ---: | ---: | ---: | ---: |
| neutral dry | 139.41 / 18.14 | 141.45 / 12.93 | 138.87 / 15.21 | 181.25 / 23.93 |
| daylight dry | 139.91 / 12.21 | 139.69 / 11.51 | 131.45 / 14.51 | 149.54 / 34.18 |
| daylight no direct | 139.91 / 12.21 | 139.69 / 11.51 | 131.45 / 14.51 | 128.87 / 15.21 |
| daylight direct only | 0 / 0 | 0 / 0 | 0 / 0 | 64.05 / 118.46 |
| daylight sky only | 80.78 / 42.50 | 95.17 / 26.08 | 101.32 / 18.86 | 121.92 / 13.72 |
| daylight bounce only | 107.77 / 22.93 | 96.21 / 25.86 | 72.36 / 24.00 | 16.61 / 23.14 |
| daylight wet | 130.14 / 14.72 | 129.74 / 13.28 | 121.60 / 16.93 | 125.55 / 30.62 |
| overcast dry | 122.90 / 39.71 | 136.62 / 26.50 | 143.90 / 21.00 | 172.59 / 12.86 |
| golden hour dry | 75.58 / 19.08 | 79.85 / 13.72 | 77.82 / 13.65 | 85.96 / 12.65 |
| polar night dry | 24.64 / 6.14 | 21.85 / 7.93 | 15.04 / 6.86 | 9.77 / 6.22 |

Exact RGB comparison daylight dry vs no-direct: neck 0/195 changed pixels, shoulder 0/420, flank 0/728; dorsal 153/176. Thus direct AR-04 glints cannot explain the visible variation in those three shadowed regions for this lighting/camera. The evidence does not distinguish baked albedo/normal/AO, groom coverage, indirect transport, or their interaction. Do not remove direct scattering or increase exposure to mask mottling. Prioritize a matched coat correction (FR2-08/09 #886 review), then controlled indirect-component comparisons and original shader-only A/B as already specified. A different light direction is needed for direct-lobe acceptance on the visible flank. Full HD actual playable captures and physical GPU timing remain outstanding.

Added optional offline ar04_fixture_optics.py for subsequent verified FR2-10 fixture originals, checking fixed camera/pose/quality/exposure, same component settings and PNG hashes before regional summaries. Authenticate archive and use existing fr2_lighting_evidence.py first. No additional CI workflow or runtime coefficient changes; the above values were measured locally from the downloaded original archive, not from executing the newly committed script. New helper test execution pending. Maintain FR2-11 independence.
