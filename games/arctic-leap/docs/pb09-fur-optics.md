# PB-09 — live polar bear optics increment

Base: `0921502765c35076bc4a98b46bc9ed50f2953340` (main, merged PR #488). Scope: live fur material and matching legacy recipe, synthetic browser test; no geometry, grooming authoring, animation, lighting, renderer lifecycle, assets or gameplay changes.

## Reconciliation

The game scene selects `Fur.grow(..., nodes ? nodeHair : undefined)`. The separate GPU-03 NodeBearCoat/NodeCoatSkin/NodeCoatShell/NodeCoatLock witnesses do not establish that the scene uses those materials. The live TSL shader already implements a filtered strand atlas, layered underfur and guard hairs, directional lobes, indirect occlusion, bounded transmission, ivory tint, wet clumping and weather inputs. Preserve these and the UV1.xy/UV2.x groom vector, UV2.y clumping and measured lock coordinates; no competing PB-08 format. Clamp the existing clumping channel in both recipes.

## Increment

Previously paw powder survived full local wetness, cards did not receive powder, and powder only changed colour. A single bounded mask now affects colour, roughness, direct fiber lobes, transmission and indirect highlights; both paw and upper powder vanish at full local wetness. Use the existing coverage and tip coordinates for cards, a conservative rest-height proxy instead of card normals, and a pale coat mask for bare anatomical areas. Filter patch variation with the existing pixel footprint. The constants are artistic approximations, not measured optical properties. No added texture samples, uniform bindings, passes, geometry or mandatory GPU CI. The legacy GLSL recipe remains aligned.

## Evidence and limits

Run from game: npm ci; npm run typecheck; npm test; npm run test:browser -- e2e/fur-pb09.spec.ts. The witness invokes the actual runtime nodeHair/Fur path on a synthetic skinned sphere; the WebGPURenderer is explicitly initialized on each requested backend and fails on a mismatched backend. WebGPU unavailable is an explicit skip, not a pass. Existing GPU validation scopes, readback and console checks remain; PNGs and JSON attach to the test run. Three configured quality budgets, dry/wet/powder/backlit/distant and full-wet powder rejection are covered. CPU submission and render-plus-readback wall times are single samples, not GPU timestamps or hardware performance qualification. No result or screenshot has been produced in the authoring session. The witness is not the adult bear or lock-card artistic qualification; actual canonical bear, legacy GLSL browser fixture and hardware comparisons remain required. Do not mark PB-09 complete or claim photorealism solely from a passing synthetic test.
