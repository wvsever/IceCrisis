# AF-LANDMARK-001 — Aguilonius office photographic review

DEV, 1 January 2027. The owner supplied ten Street View screenshots dated July 2024 and April 2026. They are visual references, not survey drawings; do not redistribute the source screenshots in Git or imply permission to reuse imagery as textures. The asset remains an unbranded Arctic interpretation. Retain the game's fictional site and snow setting; do not treat Belgian summer vegetation as the winter scene target.

## Original evidence

- [Exact-head software WebGPU capture](https://github.com/wvsever/IceCrisis/actions/runs/53176826361), artifact 18416671600, scene revision `r-5e60ce629d3819d770b553e1db440fd4`, source `2e1c7f485cdd1cc09088d64281e3cf5d9af3540d`.
- `office-overview--clear-daylight.png`, 1920x1080, SHA-256 `08508c7d5492d6295adefb2722088bf2bd6b0ce3cbf42465fa6caba90f4670ed`. Downloaded archive SHA-256 and PNG SHA-256 checked against metadata; original inspected. Actual backend WebGPU, SwiftShader, CPU software rendering.
- Overall two-storey silhouette, terrace, gable overhang, four lower windows and external stair are recognizable; the brick reads too light and broad snow masks much of the solar array. The wide overview cannot verify the entrance, garage, facade proportions or charger details.

## Candidate corrections

- Darken the office-only brick and lower plinth; retain texture relief. Neutralize blinds, reduce warm glazing tint for partially lit windows, and narrow/lighten cladding seams. No shared material recipe change.
- Expose the photovoltaic field on both slopes with narrow residual snow along ridge/eaves; this is an artistic Arctic adaptation, not a measured snow model.
- Keep the overview camera unchanged for before/after comparison. Add tighter framing to the existing front, gable and street camera IDs. Build once and capture overview, front, gable, street and chargers at clear-daylight in a single bounded exact-head PR workflow. Single-case REF dispatch remains unchanged.
- Verify the original full-resolution outputs against the reference elevations: white blank gable with staggered panel seams, black brick and neutral frames, roof-wide solar panels, terrace with horizontal stainless rails, four rectangular rear windows plus basement openings, side slit window and pipe cluster, garage access, street-side flat-roof entrance and two arched windows. The supplied photos do not establish exact dimensions or hidden elevations. Do not infer surveyed geometry or certify photorealism from a successful capture alone.

## Second review — merged PR #1226

[Capture run 53178404792](https://github.com/wvsever/IceCrisis/actions/runs/53178404792), artifact 18417392525, scene revision `r-ec2a4715c6bbd27e218cf8d171ef330f`, exact head `b52e4c9cf987d49e49ac523c20d0d037d9c0dad0`. ZIP SHA-256 `5bf48ddc112db74b778cec8b7eaf146338742a4328eb2ebafaf55facab5f7109`. All five original 1920x1080 PNG hashes were checked against captures.json and the images inspected; actual backend WebGPU. The overview shows an improved dark brick and exposed photovoltaic array. The parking elevation has the expected four windows, terrace and stair; the street elevation has the two arches and flat entrance block. Remaining observed defects: street bands are opaque dark blue/brown instead of vertical light grey blinds; the entrance lacks the circle seen in the reference; the arched glazing is overly warm; the terrace edge is too bright; charging posts are too dark; the gable capture is obstructed by a foreground spruce.

## Next candidate

- Generate vertical louver geometry inside the street-side window openings at LOD0, with neutral tinted glass for lower LODs; keep window dimensions and wall holes unchanged.
- Add the circular entrance glazing motif within the existing street-facing opening. Reduce warm tint in the entrance and arched windows.
- Darken the terrace edge while retaining bright stainless rails; lighten the charger body and cap toward the reference gray.
- Reposition the gable camera inside the foreground tree line without moving scenery; retain all other cameras for comparison.
- Add focused geometry and camera tests. No collision, game logic, site layout, PRD stage or release change. The new candidate must be rendered and inspected before making claims about its appearance. Exact dimensions and hidden surfaces remain estimated.


## Third candidate — recessed street arches

Source inspection identifies the previous arches as glass and trim on a solid brick panel, with no masonry opening. Cut the two arch bounding rectangles in LOD0/1, restore their curved spandrels in matching brick, add a 0.22 m jamb reveal and recess the glass. Preserve the recognizable arched frame, crossbars and sill; LOD2 retains a surface approximation. The base is moved 0.08 m upward to avoid the plinth boundary. Dimensions remain artistic estimates, not surveyed measurements. Tests cover glazing position, masonry reveal depth and the absence of brick triangles inside the arch aperture. This is a geometry correction based on source inspection; the second candidate's new visual evidence is not yet available. No game logic, footprint or collision changes.

## Fourth candidate — integration and basement clearance

Both #1228 and #1229 were merged, but #1229 targeted the earlier topic branch after #1228 reached main. The main blob was checked against #1228 and lacked ARCH_DEPTH. Restore the exact tested #1229 model, tests and review record on a fresh main-based branch, keeping the 35-minute PR capture budget from #1228.

[Run 53181289511](https://github.com/wvsever/IceCrisis/actions/runs/53181289511), artifact 18418851611, exact head `cde01533e9898cc7434e4aeeb67f64506eac9b3b`, scene revision `r-5993c6dede02f9c7cea3fad07c38db09`. ZIP SHA-256 `bc4b4989acb9ac7b796a15b757728e8a597592ca93172483fa93eaed2e706361`. All five original 1920x1080 PNG hashes match captures.json; actual backend WebGPU. Original views inspected: the gable is unobstructed, the street bands have louvers and the entrance circle is visible. The basement windows on the parking elevation remain partly buried by drift geometry. The cast-concrete plinth has conspicuous patchy weathering absent in the reference.

- Use the existing smooth coated-surface recipe for the office plinth, not weathered cast concrete. No change to other buildings' material recipes.
- Cap the drift height around the three basement windows to 8 cm, with a blended transition to the surrounding snow bank; preserve the snow scene and garage keep-out. Expose a reusable optional drift-height limit without changing callers that omit it.
- Match the first lower window shutter orientation to the supplied parking facade. All dimensions remain estimates.
- Add a clearance test against both the limit and the existing drift producer at LOD0/1. Keep all existing tests and exact-head five-angle capture. New candidate appearance and tests are not yet verified.

## Fifth and sixth review — basement, hedges and roof trim

Both #1232 and #1233 merged directly to main. Main revision `2ba048802a75f3a54c83db3bb804155428899669` contains the recessed arches, cellar drift cap and hedge coverage generator. Both PRs passed their producer and full landscape capture checks.

- Basement: [run 53186280945](https://github.com/wvsever/IceCrisis/actions/runs/53186280945), artifact 18420354539, scene revision `r-19407d8316edadeb9105411687ae2995`, exact head `41fd6a7eff3277c801301a1d88b8ec6f9c20ba1f`, ZIP SHA-256 `0999a98640d5ae0a958a08547f3ecb9bf8243e5988d6bf7461625598b47d1f71`.
- Hedges: [run 53186123798](https://github.com/wvsever/IceCrisis/actions/runs/53186123798), artifact 18420462441, scene revision `r-8d9702c98cd4430ccc4c63d72a8b5cfd`, exact head `dc93f1676090e6e4817f7550c845c12427529b24`, ZIP SHA-256 `3013eaa4d4c3e03b4b567dba56eebfef02590feb69f031505a8393a39471f1e2`.

Both ZIP digests and all ten PNG hashes verified; manifest passed, 1920x1080 actual WebGPU. Inspected contact sheets show more visible basement windows, smoother lower wall and exposed hedge foliage. These are independent PR-head captures, not a combined main render.

Next candidate: the April 2026 street view shows dark eave trim and a conspicuous downpipe near the projecting white gable; the existing model has a gutter and terrace-side pipe but lacks the corresponding street-side rainwater pipe. Add narrow fascia and verge flashing, a bent downpipe with discrete collars and brackets, and a geometry regression test across LODs. Retain all window positions, roof dimensions, scene placements, game logic and collision geometry. The pipe and trim sizes are artistic estimates. Candidate visual evidence and tests remain to be verified; the new exact-head capture will also include both merged improvements.

## Seventh review — photovoltaic module definition

Merged #1235 passed all three workflows. [Run 53188381683](https://github.com/wvsever/IceCrisis/actions/runs/53188381683), artifact 18421551677, exact head `7ad08e93f71d2d65a13cd722d9c795e4e73bb41a`, scene revision `r-e4d7183622dfe3170af24943681c2dee`, ZIP SHA-256 `0e09e7669b8a5c413b411e168a717f485fa48687e1dca0e47983ce2b2c41e439`. Archive and all five original PNG hashes verified; manifest passed, actual WebGPU, 1920x1080. The contact sheet shows the integrated architectural and hedge improvements, with dark roof trim and street-side downpipe. The roof array still reads as nearly continuous at intermediate distance; the reference has distinct module divisions.

The existing 17-by-3 module layout on each slope is an artistic estimate, not a measured count. Preserve it and the roof envelope. At LOD0 use dark metal module backing and inset glass, at LOD1 flat individually separated glass panels over a dark backing sheet, and at LOD2 the existing continuous approximation. Add a geometry test for module counts, positive separation, surface orientation, glass above frame, and descending triangle counts. Keep snow coverage, camera positions, software WebGPU and existing CI requirements unchanged. New render and tests are not yet verified.

## Eighth review — white gable panel definition

Merged #1237 passed the three workflows. [Original software WebGPU capture](https://github.com/wvsever/IceCrisis/actions/runs/53190485385), artifact 18421838403, exact head `a759d6b998a595ea4e6c70ed0fa8904dd2377dcc`, archive SHA-256 `fa754837e71dab1ccdf768ce64b1d5c6753f2cf219a4bd8669165a218c361154`. The user identified the staggered rectangular cladding as an essential feature. Source inspection confirms the previous 12 mm joints were omitted entirely at LOD2.

Retain the existing normalized staggered joint arrangement, clip joint polygons against the gable roof and perimeter, and use restrained grey contrast and nominal widths of 16/21/28 mm at LOD0/1/2 respectively to limit subpixel loss. These are visual approximations, not measured construction dimensions. Add geometry regression coverage for pattern retention, bounds and outward-facing normals. Preserve the white wall shape, other elevations, camera and collision contracts. Review the actual original PNGs from the existing capture workflow before declaring visual improvement; AI-generated illustrations are not acceptance evidence.

## Ninth review — arch frame finish

Merged #1241 passed all three workflows. [Run 53194994146](https://github.com/wvsever/IceCrisis/actions/runs/53194994146), artifact 18424765710, exact head `6950f958193bbd38bd3640ddb659e744c55e7432`, scene revision `r-97acb2297c99e2fada54298e339fe953`, ZIP SHA-256 `e40908c00d10b039fa682516498ad9aaeb712738d0996a03aa17d109d94c222b`. Archive and all five PNG hashes verified, actual WebGPU. Inspected original gable, front and street views. The staggered white joints are clearly visible and restrained. Street arch frames exhibit irregular bright and dark patches. The old CCW perimeter loft traversed from inner to outer, making its nominal front surface back-facing.

Correct the perimeter winding, provide a narrow smooth light frame at the glazing depth instead of a broad sloping band, and leave the masonry reveal visible. Preserve the openings, glazing, mullions and sill geometry. Specify zero settled snow on the frame and low wear. Add a regression test for positive outward triangle orientation of its front annulus and frame depth. This is a source-based correction to the observed defect; appearance and CI remain to be verified against original captures. No changes to the accepted gable pattern or gameplay.

## Tenth review — street window bands

Merged #1244 passed its three workflows. [Run 53198152161](https://github.com/wvsever/IceCrisis/actions/runs/53198152161), artifact 18424823237, exact head `f518beac62e632f9d7956b05863998ad068378e5`, scene revision `r-4714f3a935f4913b6c9b3a451cd731e0`, ZIP SHA-256 `bd1c4492d28b2d0ea45290028bdecd112791b88d3f315a41f25e1595a2d7de1f`. Archive and all five original PNG hashes verified, actual WebGPU. Street and parking images inspected. Arched frames are now distinct and cleaner; street upper glazing has vertical blinds but the broader white aluminium mullions visible in the April 2026 reference are hard to distinguish. At LOD1/2 the previous rectangular window implementation omitted the front profiles entirely.

Add a dedicated street window-band frame: light perimeter profiles and 115 mm estimated mullions, raised in front of the existing blind geometry, with simplified flat profiles at LOD1/2. Keep the existing opening dimensions, blind arrangement, arch and gable patterns, all other windows and gameplay unchanged. Geometry tests cover profile counts, position, width, depth and zero settled snow. The dimensions are artistic estimates. Candidate tests and new original captures still require verification.

## Reference correction — full circular street windows

The owner supplied two additional April 2026 close-ups and explicitly corrected the previous arched interpretation. The two lower street windows are complete circles, partially hidden behind the hedge, with a single horizontal central transom and no obvious vertical frame. Replace the former straight-sided arches with circular apertures at LOD0/1 and circular glazing and frames at LOD2. Rebuild the square cutout corners and curved masonry reveal, retain light recessed frames, remove the rectangular sills, and retain the separate entrance circle and upper window bands. Circle diameter, height and position remain estimates because the lower portion is partly occluded. Replace arch-specific tests with circularity, central transom, orientation, glazing depth and unobstructed opening checks. The new candidate must pass CI and be inspected in original street-side renders; no AI enhancement.

## Eleventh review — circular windows and entrance shutter

Merged #1245 passed all three workflows. [Run 53200238463](https://github.com/wvsever/IceCrisis/actions/runs/53200238463), artifact 18425819021, exact head `d1a0cd20ae6f049a569f66c1398fca3c7845c9b7`, scene revision `r-3907a4f690c18fbe16cd157072d99d2b`, archive SHA-256 `75150f9523981694e59bffc600ecb299e705c59c2942b7e2a66c1e25b3edee7f`. Verified archive and five PNG hashes. The original street capture shows both circular windows with horizontal central dividers. The left-hand entrance extension still lacks the blue-grey rectangular closed exterior blind and light horizontal casing seen in the owner's April 2026 close-up.

Add the missing feature without altering the extension envelope, door, round windows or gameplay. Use a true recessed opening at LOD0/1, an inexpensive surface approximation at LOD2, pale casing and guide rails, with fine slat joints only at LOD0. The shutter construction and dimensions are visual interpretations of the photograph, not measured specifications. Tests cover outward normals, opening clearance, dimensions, casing and LOD simplification. Candidate CI and original screenshot comparison remain pending.

## Twelfth review — entrance paving and snow clearance

Merged #1250 passed all three workflows. [Run 53202868709](https://github.com/wvsever/IceCrisis/actions/runs/53202868709), artifact 18427166661, exact head `04f2d8419ad00901baa51def74d2993cd1d92aca`, scene revision `r-01e527ccbeadde5a9a9c71d299f7105c`, archive SHA-256 `bf095661882a466306603f8acdd6b9ed50a8e404ed90853f74315ba432ef0629`. Archive and all five original PNG hashes match. The street screenshot confirms the blue-grey shutter and light casing. The entrance currently opens directly onto snow; the April 2026 photographs show light paving outside the glass doors.

Add two adjoining low-profile paved landing sections outside the entrance extension and its side glazing, with thin close-up paving joints and a smoothly blended local snow-height limit. The layout and dimensions are visual estimates of the fictional Arctic adaptation, not a measured site reconstruction. Existing garage and cellar clearance, building footprint, circular windows, cladding, collision and game logic remain intact. Geometry and actual drift producer regression tests cover paving extent, outward normals, snow masks and clearance at useful LODs. Candidate CI and screenshot review remain pending.

## Thirteenth review — single opening in the black entrance wall

The owner clarified that the long black extension wall in the April 2026 reference has only one window, the shuttered opening. Remove the incorrectly duplicated glazed hall opening and its decorative circular motif from that wall. Restore solid matching anthracite material in the entire former opening at every LOD. Retain the separate glazed entrance on the perpendicular return, the two circular windows on the main brick facade, upper window bands, shutter and paving. The existing shutter test now also checks the exact wall surface area, ensuring that the only aperture at LOD0/1 is the shutter and that LOD2 retains a solid backing. No gameplay or collision changes. Candidate tests and captures remain unverified.

## AFR-04 — architectural baseline coverage

The existing five-angle PR capture does not isolate the west elevation, roof, perpendicular glazed entrance, basement openings or garage. Preserve the existing camera transforms and clear-daylight settings, add those five fixed review views and include the existing terrace view in the exact-head PR capture. The existing software WebGPU workflow builds once and validates all eleven original 1920x1080 images. The single-case REF dispatch remains unchanged; AFR-10 can separately extend the gateway if required. The camera coordinates are estimated artistic review positions, not surveyed or matched photographic poses. Inspect original outputs for visibility and framing before relying on them for a comparison.

This increment changes only evidence coverage, not the building or gameplay. The original staggered cladding, circular windows, single shuttered opening and perpendicular glazing are unchanged. Baseline capture and tests have not yet been executed by AFR-04. Do not claim a visual improvement or start photo-dependent geometry modifications until original images and available source reference photographs have been inspected. Keep the camera and lighting transforms fixed for subsequent candidate captures. If an angle is obstructed, correct the camera in a separate baseline increment rather than changing the asset to accommodate it.

## AFR-04 — garage opening and wall snow correction

Merged #1270 baseline: [run 53216527648](https://github.com/wvsever/IceCrisis/actions/runs/53216527648), artifact 18432507657, exact head `86408ea1474cbbcc4efdd8acf44f1a380609c61a`, scene revision `r-2e6d2bf4db3063a154f62a2a55023608`. Archive SHA-256 `0af16c4426a65e2a04a1944dca67380d3db1cb3b165f54548bd5f07eea2ce0c5`; all eleven original PNG and receipt digests and 1920x1080 dimensions independently verified. All five PR workflows passed. Original garage PNG and its receipt are listed in captures.json. Contact sheet and original garage view inspected. The garage door has a conspicuous horizontal band of wall snow through its face. Source inspection confirms the painted steel door was drawn over a solid plinth with no clearance in the wall snow generator. A second snow incursion near the right retaining wall remains for separate investigation after the next capture.

Cut the existing door opening from the plinth at LOD0/1, add a 140 mm estimated reveal with inward-facing jambs, head and threshold, retain the original door width/height and horizontal panel divisions, and suppress attached wall snow across its width. At LOD2 retain the existing surface approximation. No change to building outline, facade corrections, driveway, retaining walls, game rules or collision. The recess depth is a modelling estimate, not a verified measurement; the original source photographs could not be retrieved in this session, so no reference-based dimensional alteration is proposed. Tests cover actual generated geometry, wall snow and LODs. Keep all eleven camera transforms and lighting unchanged. Candidate local tests and original matched render review are pending.

## AFR-04 — garage apron and snow-skirt clearance

Merged #1296: [run 53218903470](https://github.com/wvsever/IceCrisis/actions/runs/53218903470), artifact 18434495049, head `bd403d4c9f19be916db62ea09bd35722a6ef49dc`, scene revision `r-86a0a5c72d5290b32642f7c750aae3ab`, archive SHA-256 `277b024273efee39ab64f2d2339e76e74b823284e35d2967ed6f2bda04fe464d`. All eleven original PNG and receipt SHA-256 digests and 1920x1080 dimensions independently verified; all three workflows passed. Original garage PNG SHA-256 `dbf28176f4dd18bc5d7adc58c37d64216eb859b3ec775baaf9961b8257661090`; actual backend WebGPU, SwiftShader. Original garage close-up confirms the door is recessed, but a horizontal floating snow strip and a large irregular snow sheet still cross the door. The earlier wall-snow test did not cover separate parking-apron and drift-skirt geometry.

Source inspection identifies two additional likely contributors: the coarse parking-apron grid samples a narrow curved excavation (up to 9 m spacing), and drift skirts can project horizontally beyond the mask of the snow surface. Refine only the apron grid axes around the pit, use conservative subcell exclusion, extend the visual snow keep-out behind the recessed door, and include skirt displacement and sampling tolerance in the office drift exclusion. The existing `dug`, driveway dimensions, canopy, retaining walls, ground levels, material choices, paving and collision contract are preserved. No new photographic dimensional claims. Regression tests inspect generated apron and drift triangle samples at all three LODs. This is a source-based candidate; local generator execution and matched original captures are pending. Coordinate with AFR-05 (parking snow-film work in #1317) and AFR-02 (#1318) without replacing their changes.

## AFR-04 — eliminate unsupported plinth snow inside the canopy bay

Merged #1323: [run 53262979974](https://github.com/wvsever/IceCrisis/actions/runs/53262979974), artifact 18451214485, exact head `51db0d36d0f7f2a2809c8976c91694d8528cbe35`, scene revision `r-12d55ea92c7a88b13838487ddf53c81c`, archive SHA-256 `563f66a92ddae3109e9192caf1598b6896548211c4843eaf4964e11cbdc69b00`. Independently verified all eleven original image and receipt digests and 1920x1080 dimensions; three workflows passed. Original garage PNG SHA-256 `35b14ccc22ecab74eddb8b4ddf7d40ed3c7a0076d43be121a77104bc1670f1dc`. Inspected the original garage capture and contact sheet. The floating snow formerly crossing the garage door is gone, confirming the apron/drift exclusion improvement. A rectangular patch of snow still hangs above the excavated floor on the wall under the canopy, and there is a dark discontinuity near the right retaining-wall snow cap. The wall patch matches the source's grade-level wall-snow strip (bottom Y=-0.15) where the adjacent bay floor is Y=-1.65.

Exclude the entire continuous garage/covered-bay interval from grade-level right-plinth snow, with a grid-dependent clearance. This uses the existing lane and bay dimensions and changes neither door, masonry, road, retaining wall nor any collision. Tests sample generated wall-snow triangles at LOD0/1 and check the shared boundary between the two excavations; LOD2 has no wall-snow strip. Preserve ordinary ground-supported wall snow elsewhere. The retaining-wall cap discontinuity is recorded as a separate defect, not assumed fixed. Candidate CI and matched capture inspection pending; no new real-photo measurement claims.

## Migration to a definition

Since 2 January 2027 the office is drawn by `structures/generators/terrace_office.py` from [aguilonius-headquarters.yaml](../definitions/structures/buildings/aguilonius-headquarters.yaml). The constants that this review mentions by name are gone from `landmark.py`; the definition is the only place for them. It changes no geometry: the GLB of every part of AF-LANDMARK-001 is byte for byte the same as at `48bf2fc6`, at all three levels of detail and with the full occlusion bake.

| Correction | Where it stands now |
| --- | --- |
| Clean satin finish of the white cladding and the black block | `materials`: `cladding`, `entrance-wall` |
| Dark office brick, smooth plinth, neutral blinds and glazing | `materials`: `brick`, `plaster`, `blind-*`, `glass-*`, `band-glass` |
| Solar modules that stay visible, 17 by 3 on each slope | `parameters.roof` |
| Staggered rectangular cladding, wider joints far away | component `gable-cladding` |
| Two full circles with one level bar, recessed, no sill | components `round-1`, `round-2` |
| Broad light mullions in front of upright blinds | components `band-1`, `band-2`, material `band-frame` |
| One opening in the long black wall, with a blue-grey shutter | component `entrance-shutter`, the only one on `entrance-front` |
| Glazed entrance on the perpendicular return | component `entrance-glass` on `entrance-return` |
| Dark flashing and the bent street-side downpipe | material `flashing`, component `street-downpipe` |
| Garage door in a recess, no wall snow across it | component `garage-door`; the snow rule is in `components/facades.py` |
| Drive and apron free of snow sheets and skirts | `parameters.garage`; `SunkenDrive.snow_distance`, which the car park uses too |
| Low cellar windows above the drifts | follows from the windows below `plinthTop`: `Plan.drift_limit` |
| Swept paving at the entrance | `parameters.paving` |
| Dark terrace edge, bright rails | materials `terrace-edge`, `steel` |

The twelve office views in clear daylight were captured on software WebGPU before (`48bf2fc6`) and after the move. They are kept with the shared project files, not in Git.

To try another choice, change the definition and capture the office views; to change how something is built, change the component. Dimensions are still estimates and the definition says so.

## AFR-04 — continuous retaining-wall snow cap

Merged #1348: [run 53275157686](https://github.com/wvsever/IceCrisis/actions/runs/53275157686), artifact 18455899366, exact head `e0bc42a6a6a8e85b79d818ed1e237995e64955f4`, scene revision `r-78c23bfea2893218e1e9f86b669f9cf9`, archive SHA-256 `eb6e84fb86e6da6f59b08957862e426f2f965e5fefe5db3e3c9d5e2b64b0bc08`. All eleven original PNG/receipt SHA-256 digests and dimensions (1920×1080) independently verified; three workflows succeeded. Original garage PNG SHA-256 `61c2d067c53fda1c524fe5b3dd55d9911d33a574ffccdff1bdc68c9d3c767570`. The canopy wall is now clear of unsupported grade-level snow. The right retaining wall still shows a conspicuous dark wedge between the thin snow cap and neighbouring snow. Source review of the refactored reusable access component identifies cap edges that descend below the masonry coping and a narrow outer overlap with the separate apron. This is a plausible contributor, not a verified exclusive cause.

Replace that cap with a continuous supported crown, downturned lips and an outward shoulder tapering into the apron. Retain the 240 mm nominal masonry width and add the exact straight/curve tangent to wall/cap sampling. The visual shoulder projects no further into the driveway than its inner wall edge. The definition YAML, driveway profile, building proportions and gameplay collision are unchanged. Test both sides and LOD0/1 for coverage across the crown, edge attachment, shoulder extent and upward triangle winding; LOD2 retains the existing no-cap approximation. The snow profile is estimated seasonal finishing, not a surveyed dimension. Candidate CI and matched visual verification pending.

## AFR-04 — bury retaining-wall snow shoulder in the adjacent apron

Merged #1406: [run 53292984219](https://github.com/wvsever/IceCrisis/actions/runs/53292984219), artifact 18464807899, exact head `2d90c554a80a35b4350eb17e48c0855c3d5772ee`, scene revision `r-20aef002a698ed8e863108d19afca8c6`, archive SHA-256 `de4da8bdf8b591975b6d7102a2e5d1c51f864b4a0bf6eee37f6989d1ce54fa81`. Independently verified all eleven original PNG and receipt digests and 1920×1080 dimensions. Three workflows passed. Original garage PNG SHA-256 `4722790297b3161e879c5a0e1d0710caae128526116ef174186377395616fbd8`. Original garage receipt records office and parking instances at LOD0. The cap covers more of the coping, but a conspicuous dark gap behind its inner white edge remains. The previous shoulder ends 0.38 m outward from the drive edge, with the bottom lip at Y=-0.01; ordinary nearby parking apron height can be as low as Y=-0.08. This leaves an avoidable vertical clearance, in addition to the independent apron sampling margin. The image alone does not establish that this is the only contributor.

Extend the outward snow-only shoulder to 0.65 m from the drive edge and taper it smoothly to Y=-0.14 at its outer surface, with a buried lip another 0.04 m lower. Preserve the supported crown, inward edge, 0.24 m masonry width, exact tangent, definition, driveway and collision. The new outer surface is below the minimum ordinary apron height in this area, and the extension exceeds the local apron sampling/cutout clearance. Tests cover both sides and LOD0/1, burial, descending shoulder, extent and upward winding; no change at LOD2. Dimensions are seasonal visual finishing estimates, not measured real-world geometry. Candidate CI and matched capture review pending; do not mark the remaining gap resolved before inspecting the original capture.

## AFR-04 — preserve steel stair geometry across LODs

Merged #1430: [run 53302832375](https://github.com/wvsever/IceCrisis/actions/runs/53302832375), artifact 18468653487, exact head `05b966f85e26bde12d132c81dc488b3467c94349`, scene revision `r-18d1e51d1cf125ead0343e19863949db`, archive SHA-256 `efc0072709aacf48f3f83cde493e1de35288bae6688685b6249668be15b1feba`. All eleven original PNG and receipt digests and 1920×1080 dimensions independently verified; three workflows succeeded. Original garage PNG SHA-256 `83eb3e3f75323f7dcdfba2a833cd6fa7359b42ee133ffbf53e384540a1294c8f`: door stays clear but the dark gap in retaining-wall snow remains. Record it as unresolved rather than claiming the last shoulder adjustment eliminated it. Original terrace PNG SHA-256 `71a45dace7f871e4f0c6c0a6589400997c01b535d7fa2cfef9e5d888c7c28604` shows the existing full-detail exterior stair and its characteristic open steel flight. The source previously removed two out of three treads at LOD1 and seven out of eight at LOD2, with no rails at LOD2, an independently identifiable geometry defect (not a defect proven by the full-detail image).

Preserve every tread at all three LODs, simplify hidden end faces and face subdivision at distance, retain a low-sided top handrail at LOD2 and include terminal posts even for step counts not divisible by the post spacing. Preserve LOD0's existing silhouette, dimensions, snow and finishes for the 24-step headquarters stair. The YAML definition, terrace, stairs' rise/run, collision and gameplay contracts are unchanged. Test actual tread surfaces, dimensions, heights and terminal posts for 24 and 17 steps at all LODs, with decreasing triangle counts. Candidate CI and screenshot inspection pending. Existing full-detail matched captures will check non-regression; a distance/forced-LOD capture is needed to demonstrate the improved lower LODs visually. No new reference-photo measurement claims.

## Car park: light concrete, a fall, and old trees

Eight street pictures of July 2024 and April 2026 (reference only, not in Git) show very pale concrete with thin dark joints and a slightly greyer lane, ground that falls from the gate along the building, and tall copper beeches and spruces around it. The asphalt with painted bays is replaced by such slabs, and the yard falls 5 in 100 over about 62 m. Fence, hedges, chargers, lamps and cameras stand on the slope. New parts are `beech_full` and `spruce_old` (22 m). Slope, tree heights and places are estimates from the pictures, not measurements.


## AFR-04 — preserve terrace railing silhouette at distance

Merged #1454 final head `930c2aba26ec8a87d0b55445ffdcc64b7500233a`: Arctic Factory and Large files workflows passed. Original screenshots are available for the preceding head `c83b3142007f0c5c43a143a7773a143fafdd58c0` from [run 53316163564](https://github.com/wvsever/IceCrisis/actions/runs/53316163564), artifact 18474159121, scene revision `r-d8589dc1d588b090f2e90a9d0d40e6be`, archive SHA-256 `1bc439ab54cc763892f8dffd83b207aac34835c3afe84872a8edfdf5213e6059`. All eleven original PNG and receipt hashes and 1920x1080 dimensions independently verified. Original terrace image SHA-256 `05fc42f0b588baa572d47b33c94fce5a824817d7cffe330e10f38d8658bbd999`; inspection shows the full-detail staircase and long horizontal railing retain their appearance. The earlier head's Arctic Factory workflow failed and was subsequently corrected before merge; no final-head matched screenshot or lower-LOD visual acceptance is claimed. The previous retaining-wall gap remains unresolved.

The terrace rail is currently omitted entirely at LOD2. Introduce a reusable opt-in continuous railing component: delegate to the existing Kit rail at LOD0/1, and retain the top rail, corner/end posts and sparse intermediate posts at LOD2. Keep the existing path, height, material and radius, and do not alter global Kit.rail defaults, building YAML or gameplay collision. Regression tests exercise actual generated geometry, corner/end posts, envelope, declining triangle counts, and exact LOD0/1 position and triangle equivalence. The improvement is a source-based LOD correction; candidate CI and dedicated lower-LOD visual evidence remain pending.