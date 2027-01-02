# AFR-01 — Glazing photographic baseline and first iteration

DEV, 2 January 2027. Scope: AF-LANDMARK-001 in scene AF-LANDSCAPE-006, shared Factory glazing and coordination with Arctic Engine. No geometry, collision or gameplay changes in this evidence-only increment.

## Original historical witness

[Run 53202868709](https://github.com/wvsever/IceCrisis/actions/runs/53202868709), artifact 18427166661, source `04f2d8419ad00901baa51def74d2993cd1d92aca`, scene revision `r-01e527ccbeadde5a9a9c71d299f7105c`. Downloaded original ZIP SHA-256 `bf095661882a466306603f8acdd6b9ed50a8e404ed90853f74315ba432ef0629`. Both original PNGs were extracted byte-for-byte, checked against captures.json and visually inspected at 1920×1080; receipt backend WebGPU.

| Original | SHA-256 | Observed defect |
| --- | --- | --- |
| office-street--clear-daylight.png | `59ab6dc9469ff48ce53ed1de3d1d407217face8449a8d5f5c6451281a7fb89aa` | Round windows are uniformly dark and flat; upper blinds are visible but read as nearly opaque; side entrance is brown-grey. |
| office-front--clear-daylight.png | `0d4fa02c7640dc06d78ddc5d7f8d46bd1b3fffd8d4f1b97361b6d5a5698b60b0` | Dark unlit panes have little visible depth; warm panes have uneven brown appearance. Terrace doors look dark. |

This witness predates the corrected single opening in the black entrance wall and is **not** an exact-current matched baseline. Preserve that correction, the circular apertures and central transoms, upper band profiles, terrace and all existing opening dimensions. The [photographic review](aguilonius-photo-review.md) records the owner's observations. The [reference manifest](../../games/charge-rage/references/aguilonius-hq/manifest.json) lists user-supplied Street View images, but the original reference bytes were not accessible in this session; no new direct photographic comparison is claimed.

## Fresh baseline requested

Source `01e98b0d3157df5b2ad52fc6856b3cc368484f9c`, clean main at request time. [Request branch](https://github.com/wvsever/IceCrisis/tree/remote-factory/requests/afr01-glazing-baseline-20270102), request commit `ddf8bffa19c0ca20193227dfe84843cb5adf57a8`. Both admitted by REF with layout SHA-256 `bdd30710e42bcaf08bc47abd7b5bcba8f639e30b48cdd268ac7c25996ad7553a`.

- [Street / clear daylight](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-2a7b94da-f0c2-48f8-8621-5dba3b477f32.json): ACCEPTED at inspection, no original yet.
- [Front / clear daylight](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-5dd95e5c-b41b-4bb0-84d4-c7ef4e2f09ab.json): ACCEPTED at inspection, no original yet.

Use the existing REF evidence retrieval; verify and inspect the originals before shader changes for this iteration. Match source scene layout, camera, lighting, dimensions and actual backend on subsequent captures. Retain the immutable original and digest; do not treat successful admission as a successful render. Add office-terrace and neutral-overcast/golden-hour cases as focused follow-up coverage without duplicating requests.

## Source findings and implementation sequence

- `runtime/src/structure.js` already uses a packed material, procedural room intersections, cloth, edge frost, and a glass-specific specular override (0.15), with artificial normal tilt to compensate for the environment map. Preserve the packed material/mesh contract and optimize within the existing path.
- `../arctic-engine/built/glazing.ts` already models an IOR of 1.5, single-interface F0 of 0.04, and four-interface transmission proxy. Coordinate shared optical parameters with AFR-02 and lighting/environment reflections with AFR-03. Do not copy a second renderer or equate opaque depth proxies with true transmission.
- First candidate after baseline: bound pane distortion, account for incidence-dependent reflection/transmission and keep neutral material attenuation separate from interior backing brightness. Avoid multiplying the interior by an excessively dark tint twice. Preserve explicit signal and lamp semantics for non-window uses of the existing glass material; review vehicle, ship and lamp consumers before changing shared behaviour.
- Then assess clear glazing and blind visibility separately; qualify restrained edge frost and condensation as configurable environmental effects, not a blanket opaque tint. Investigate actual transmission only for geometry that has a valid interior/backing and where shared WebGPU and offline CPU paths can be demonstrated. Nominal pane thickness/air gap are estimates, not measured construction specifications.
- For four lossless incoherent identical interfaces at normal incidence, IOR 1.5 implies R=0.04 and T=(1-R)/(1+3R)=0.857142857; reflected share approximately 0.142857. This is a simplified approximation, not a full angular Fresnel or absorption model. Avoid independent additive specular and transmission energy that exceed unity. Do not simply increase reflection strength to hide dark backing.

## Regression scope

Numerical checks: normal and grazing incidence endpoints, finite clamped energy partition, neutral clear-glass attenuation, monotonic grazing reflection, zero frost/condensation defaults and bounded nonzero effects. Test sign/visibility for circular and rectangular panels, no missing colour attributes, unchanged existing lamp/ship semantics, and existing geometry/collision regression suite. Exercise actual WebGPU shader compilation and draw on software adapter; verify the reported backend, no fallback, and unchanged geometry and camera layout. Compare matched original PNGs and record measured observations; test Blender Cycles CPU separately when a compatible reference scene exists.

No shader changes, local builds, new completed captures or photographic improvements are claimed by this increment. Continue with the first rendering candidate once the fresh original baseline has been inspected.

## Iteration 1 — clear-pane backing and angular transmission

Before modifying the shader, retrieved and inspected original exact-baseline front captures from other successful REF requests resolved to source `01e98b0d3157df5b2ad52fc6856b3cc368484f9c`, scene revision `r-e4836f1fdb021179d9f1eb72395bcdad`, layout SHA-256 `bdd30710e42bcaf08bc47abd7b5bcba8f639e30b48cdd268ac7c25996ad7553a`. Both 1920×1080 originals and archive hashes verified:

| Lighting | Receipt | PNG SHA-256 |
| --- | --- | --- |
| Clear daylight | [REF](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-31b7e9a1-84c6-4f20-9b2d-ff11ec903001.json) | `16ef36837aebdb40b70b3d00f34a688934d5c363368325a95921008597f51264` |
| Neutral overcast | [REF](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-8b519762-4bdb-4af7-839a-4f90ad5d4c61.json) | `f6f08a70961e4ae9efec9d3667c72dbf47aaed484122e19c273696041d8ec5b2` |

Both views show uniformly dark clear panes and a brown lit backing. Candidate: raise only the clear-room backing luminance toward neutral (linear floor 0.12, blend 0.85; artistic trial), then attenuate that room proxy with the existing engine's four-interface Schlick model. Preserve curtain classification, signal colours, full-size no-room sentinel, geometry, masks and frost. Keep the existing specular override and normal tilt for this isolated iteration; avoid changing lighting while comparing. This remains an opaque proxy and does not guarantee exact energy conservation in Three's full BRDF. The distant simple material and Cycles rendering are unchanged.

The code branch starts from `0e22edd0846c86bb713015b23f13719bb8ff7404`. Intervening scene/lighting changes can confound comparison; capture the same cameras at both that parent and candidate where necessary, and isolate the window regions. No new visual quality or full WebGPU compilation claim until original candidate captures are verified. Numeric tests exercise the same scalar expressions as the TSL path but cannot replace a rendered frame.

## Iteration 2 — bounded pane normals and blind transmission

The previously requested street baseline succeeded: [REF receipt](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-2a7b94da-f0c2-48f8-8621-5dba3b477f32.json), source `01e98b0d3157df5b2ad52fc6856b3cc368484f9c`, 1920×1080, actual WebGPU. Original ZIP SHA-256 `916d8618d65bb19b23a0f3b1798522d3b66e5c105672e9245ac093f44455d924`, original PNG SHA-256 `571de7c3833f2869f3c7005d45fb3d89f1df87afa61fbaa6443d1048dcac656b`; both verified and the PNG inspected. The circular panes remain almost uniformly grey, entrance glazing reads brown-grey and the upper blinds appear as opaque slats. This is the pre-iteration-1 baseline, not evidence that the first candidate failed.

Iteration 1's [exact-head CI](https://github.com/wvsever/IceCrisis/actions/runs/53218135643) passed including software WebGPU fixture captures. Its specific office post-merge [requests](https://github.com/wvsever/IceCrisis/tree/remote-factory/requests/afr01-glazing-iteration1-review) are ACCEPTED, not completed at inspection. The owner directed further DEV implementation before the captures return. No new photographic improvement is claimed.

Source-based candidate, parent `a13c2ac21df96e1d50d2b3daa40b108bac4392d1`: separate the pane optical weight from the clear backing weight; classified blind-covered room panes now receive the same angular attenuation as clear panes, while the curtain backing stays unchanged. Bound leaf slope and pane bulge independently of size, reduce macro distortion and remove the constant upward reflection bias for classified room windows. Preserve lamps, signals and sentinel geometry treatment, frost, collision and architectural geometry. No new renderer, texture or draw call. Coefficients are conservative artistic trials, not measured construction tolerances. The old reflection tilt compensated for dark environment maps; removing it may expose that defect, so compare with AFR-03's actual lighting and environment before claiming improvement. Large/curved/no-room sentinel panels and the simple distant material still need separate investigation; visible geometric blinds may still occlude the opaque proxy. This PR edits the glass branch only; AFR-02's facade surface additions in PR #1318 are separate.

Tests cover optical eligibility and distortion endpoint/bounds. Compare front and street in identical lighting and camera settings; intervening scene/vegetation/material changes are confounders. Real refraction, condensation, pane thickness and Cycles parity remain open. No completed iteration-2 original capture yet.

## Iteration 3 — restrained interior wall shading and finite lamp ray

Iteration 1 original captures are now complete and independently inspected. Source `14873f64ea1810ad08be3d98987e105b80849966`, model revision `r-e0649df85fe77a2b7bbb548c318841eb`, layout `ec9d568426a46b7a67ab845eb0b0609cc1fb09c236d3327de3628a5459db8efc`. All three PNGs 1920×1080; verified ZIP and image hashes against trusted receipts.

| Original | Run | PNG SHA-256 |
| --- | --- | --- |
| Front daylight | [53267421453](https://github.com/wvsever/IceCrisis/actions/runs/53267421453) | `4e64e9b480a50c285e27174fa54f4f86dc308928cf42a7b805e3021337a10f5e` |
| Street daylight | [53267650071](https://github.com/wvsever/IceCrisis/actions/runs/53267650071) | `017472e8ffd34211a214ea2041584b229ef88a6b6d4baf3d3f652d0110ddcda4` |
| Front overcast | [53266909335](https://github.com/wvsever/IceCrisis/actions/runs/53266909335) | `db0db4186f07e46c91e239904ea3111448a19fc3f688d58d6d9708b97e16235e` |

Street circular panes now have subtle internal tonal variation rather than the flat dark discs of the historical baseline. The front views contain dark organic patches in the panes in both lighting conditions; these read as stains or unrecognizable objects. The entrance remains rather flat, and the geometric blinds still dominate. Layout/model revisions differ, so this is not a controlled isolated A/B test. Iteration 2 passed [Arctic Factory CI](https://github.com/wvsever/IceCrisis/actions/runs/53263539969); these images precede iteration 2.

This increment reduces interior wall noise contrast to a bounded 0.90–1.00 multiplier only in classified room windows, retaining depth-dependent illumination, floor colour and curtain behaviour. It also corrects the closest point to the procedural lamp for a non-unit ray and clamps it to the room segment. This is not a complete occlusion solution or a reconstruction of actual office interiors. AFR-17 owns actual interior objects. No changes to geometry, collision, blinds, weathering or lighting setup; existing signal/no-room paths keep their old shading. No candidate captures or performance claims yet. Compare the front/street windows after merge and monitor whether subdued variation makes the backing too flat.

## Iteration 4 — distant glazing consistency

Iteration 3 merged at `fcd5a83c2fd8600bf2c74c556ac67e5d246a595c`; its final head passed [Arctic Factory](https://github.com/wvsever/IceCrisis/actions/runs/53279343760) and [Arctic Engine](https://github.com/wvsever/IceCrisis/actions/runs/53279343723). No original iteration-3 office capture has been verified yet. The last inspected office evidence remains iteration 1 above.

The simple structure material discarded the encoded tint of every glass pane in favour of fixed linear RGB (0.05, 0.06, 0.07), roughness 0.12 and ordinary dielectric reflection. This could make blinds, clear panes and lit windows visibly change appearance between material paths.

Candidate on parent `3ab6135ce71083660de36b3898d5d70cd651caea`: use the same pane/signal classification, neutral backing, angular transmission, clear roughness and existing shared StructureMaterial specular override for eligible distant windows. Replace subpixel ray-box detail with a bounded representative mean (clear 0.55, blinds 0.85). Preserve previous no-room/oversize and signal treatment, all non-glass shading, material packing, snow blend, collision and geometry. No additional texture sample or rendering pass; one extra scalar varying and angular math are added, so performance must be measured, not assumed. This remains an opaque proxy and does not guarantee a seamless LOD transition; the distant mean is an artistic estimate. The new scalar regression covers clamping, means and transmission endpoints. A controlled camera-distance sweep and software WebGPU draw are required before visual acceptance.

## Iteration 5 — restrained, size-aware edge frost

Iteration 4 merged at `31e0ee15b7f5cc0ccf17fb9ea077b6dbd1748b13` and passed [Arctic Factory CI](https://github.com/wvsever/IceCrisis/actions/runs/53292683521). Both requested iteration-3 originals were rejected with `DAILY_REQUEST_LIMIT`: [front](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-228bd1fd-e8a9-4906-8d37-3f9f829623b7.json) and [overview](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-d1858f65-d181-44bf-bb3d-a65bdff09a6c.json). Do not retry around the quota. No later visual comparison is claimed.

Source-based candidate at `f423d202ef4f69c191635a3de126f12219506f98`: replace the fixed 5 cm frost inset in classified room windows with a band from the packed pane bounds, capped at 12% of the smaller dimension. Lower corners get deeper growth, with modest deterministic grain. Cold proxy scales both reach and coverage continuously, with zero coverage at zero exposure; peak blend is 0.45. Centre remains clear. Retain the old treatment for signal/no-room glass and the existing colour, roughness and emission blend; no new textures, passes, geometry or packed attribute changes. The existing land/wear proxy is not a meteorological simulation, and rectangular bounds cannot reproduce the actual outline of a circular window. Condensation and explicit humidity/temperature controls remain separate work. The simple distant path is unchanged. Add numerical tests for size caps, monotonic falloff, zero exposure and clear centres; require exact-head CI and actual cold/warm matched views before artistic acceptance.

## Iteration 6 — CPU Cycles edge frost parity

Iteration 5 merged at `523aca9297fc22413ad894fdc6a9fd7690f0f3ae` and passed [Arctic Factory CI](https://github.com/wvsever/IceCrisis/actions/runs/53302448557). The previous REF quota rejection remains unresolved; no new capture was submitted around it.

Candidate on `4deb449994f4d3f715d66287bf0fc7ace86f40b0`: extend the existing Cycles backed-glazing material rather than replacing it with transmissive geometry. Decode the packed UV cell after reversing the importer's V flip, recover pane dimensions and land flag from AFMASK, and apply the same size-capped edge-band arithmetic, lower-corner preference, continuous cold proxy and maximum 0.45 frost blend as WebGPU. Match frost colour, roughness and emission attenuation. Cycles uses procedural grain rather than WebGPU's texture, so this is parameter/behaviour parity, not pixel parity. Non-window and signal glass remain unchanged; actual circular boundaries and physical temperature/humidity remain outside this approximation. Add numerical coverage tests using the node arithmetic adapter and extend the existing real Blender graph smoke test. No new render or performance claim until CPU Cycles captures and CI are available.

## Iteration 7 — optional condensation on both renderers

Iteration 6 merged at `efbe732b059e9aa2472b1cdac04cb779eff7d0c3` and passed [Arctic Factory CI](https://github.com/wvsever/IceCrisis/actions/runs/53315782908). Previous daily REF quota rejection has not been bypassed. No new photographs were reviewed.

Candidate on `8ca4ccff7b00726a3eaac8753602ee3c93197e65`: add a separately controlled moisture film, default zero. Runtime hosts may supply `structures: { glazingCondensation: 0.6 }`; Cycles may use `--glazing-condensation 0.6` and records the selected setting in renders.json. Both controls reject nonfinite or out-of-range values. Classified land windows receive a capped 0.18 haze blend, increased toward the lower pane, modulated by existing grain and reduced where frost already lies. Match neutral haze colour, roughness and emission attenuation across backends. Distant rendering uses mean values without a texture fetch. No geometry, signal/no-room glass, gameplay, packed attributes or default weather settings changed. The host control is scene-wide, not a physical temperature/humidity solver; no automatic weather profile mapping or REF parameter added. CPU and WebGPU grain and backing differ. Added numeric, host integration and Blender graph regressions; CI and matched visual evidence still required.

## Iteration 8 — circular-pane frost boundary

Iteration 7 merged at `d09d50fe8947f67a747727f65663452d923746ca` and passed [Arctic Factory CI](https://github.com/wvsever/IceCrisis/actions/runs/53326428121). Candidate starts from `b00c69b2fd03260b2e480304aee0e16195909f94`. No new verified office captures.

The producer tags eligible planar, near-circular full perimeter polygons (at least 12 distinct perimeter vertices, normalized radial deviation below 0.015, near-equal dimensions). Square, curved, large and horizontal sentinel panes remain untagged. Reserve the existing glass-specific U cell offset 64 (ordinary seed cells 0–60) without adding attributes or changing geometry. The round-window generator now specifies horizontal U to make the lower-arc direction meaningful; this changes its UV orientation and sampled dimensions may vary slightly. Both renderers subtract the offset before deterministic seed calculation, preserving original room identity for the same position. Frost uses normalized radial distance scaled by the smaller radius, with increased lower-arc accumulation instead of rectangular corners. This is a conservative planar circular approximation, not arbitrary boundary distance or a true curved lens. Older immutable assets retain rectangular frost; rebuilding DEV content is necessary for the new marker. Older runtimes can draw tagged assets using their original local UVs but will use different procedural seeds and rectangular frost. Do not assume forward visual compatibility. No new texture, draw call or surface ID. Tests cover producer UV tagging at 16/24/48 vertices, sentinel/rectangle exclusion, actual headquarters circular windows at all LODs, radial distance and centre clearance; Blender graph tests still required. Visual verification and performance remain pending. Daily request limit was previously reached; no new request is sent around it.
