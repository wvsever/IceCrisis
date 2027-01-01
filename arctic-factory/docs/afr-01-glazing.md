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
