# FR2-09 — verified dielectric source and staged coat map isolation

## Exact original source evidence

#874 is merged; all six latest exact-head workflows at `da36d1a5c4cdaf8fc77fa3f6106afe2a5a8ac64d` passed. Retrieved [run 52949704917, artifact 18322174345](https://github.com/wvsever/IceCrisis/actions/runs/52949704917/artifacts/18322174345) and verified archive SHA-256 `c820d4c59c11e8a098dc8f2ef59f020e04321b24eb7b8081281736317a90074a`, ZIP CRC, both candidate model hashes and all 12 original PNG hashes/lengths/512x512 dimensions. Cross-checked original reference hashes against the #841 archive; independently compared all 884 accessor payloads, mesh/node/skin/animation/scene contracts and decoded AO/roughness channel arrays. All equal. Corrected source master SHA-256 `d8ec46f677770d8c2578efef851eca756f0aa0610bc46d24bf2cc24bb015e5f6`; GLB SHA-256 `beeaf479574a25e59c5a7ea5da6a07ec8b9edac56b14d1b327917b74235cd0b6`. Both coat and mouth explicitly have metallicFactor 0. No changed decoded AO or roughness samples. The fresh re-export receipt passed.

Descriptive differences in the six original matched offline PNG pairs (8-bit RGB, whole 512x512 frame; not calibrated reflectance or an aesthetic threshold):

| View | Cards | Changed pixels | Mean absolute channel difference | Max channel difference |
|---|---|---:|---:|---:|
| Face | on | 7813 | 0.010747 | 2 |
| Face | off | 8017 | 0.010976 | 2 |
| Side | on | 2667 | 0.003637 | 2 |
| Side | off | 2682 | 0.003674 | 2 |
| Hindpaw | on | 13996 | 0.019224 | 3 |
| Hindpaw | off | 13544 | 0.018571 | 1 |

The source correction is technically qualified by these checks, not a substantial visual improvement. Recommend FR2-01 preserve the original comparison and integrate the exact reviewed graph correction when regenerating, retaining #797's runtime safeguard. Do not copy the candidate into an existing registered revision. New source registration needs matching derivative and stage validation. PERF-01 #895 edits the shared producer; no shared producer changes here.

## Actual registered adult browser observations

Downloaded [run 52934519854, artifact 18318035234](https://github.com/wvsever/IceCrisis/actions/runs/52934519854/artifacts/18318035234). ZIP SHA-256 `2d22ff4bb0aeae656464905d9d806b7643e824d800e8595d6010fe3f2b818dce` matches API metadata, CRC clean. All 16 canonical PNGs independently matched SHA-256 and 640x360 dimensions. Receipt records actual WebGPU, head and selection `ee5f304d4acb2f3665f8147111f3ac32a92febbc`, DEV revision `51af657afaad8ab5760dc554696909d59b331854398c84f97a3f0104eb1f588d`, GLB `c74c44f436088cd3c6719153b7c65e1b439c453170a4c6a274091a4359ec6711` and levels `30b4d3642f036560bb3c0045f68a06e34d2ebe9c6c6c5b13f4fe4a32f522d990`. Visually inspected original daylight-dry and daylight-no-direct: broad irregular darker coat texture on neck/shoulder/flank persists without direct light, corroborating AR-04 #906. No direct-glint coefficient correction justified by this observation. Not gameplay, no physical GPU or WebGL2 image inspection in this session.

## Next bounded experiment

Pinned main `15dee42356f1b1df22a860653523e47701dca9fb` now selects the #886 corrected coat DEV `e2b7ec1689c2fe05ddf0c4c14af29b432ba9a34bcf201d95e37883db7dc19de9`. Its GLB is the combined winding/atlas model, not the later dielectric source export. Reuse FR2-10's optional, actual two-backend fixture and immutable stage selector; no new workflow jobs or mandatory checks. Add eight original frames per backend (daylight dry/no-direct for authored, AO scalar zero, normal scale zero, fresh authored repeat). Each session reloads the same exact GLB and matching levels; verify response hashes, actual requested backend, camera, projection, pose, exposure, light and wetness settings, shell layer count, draw and triangle counts. Both controls modify only the decoded fixture instance before shared TSL fur material creation. Observe the actual live coat and shell material scalars, retain texture reference identities, preserve intentional shell normal-map omission, and require zero metalness. Do not flatten the base-color map: runtime hair coverage itself depends on red-channel color, so that would confound the comparison. No changes to groom, render graph or actual game.

Store separately named original PNGs and a hash-bound receipt; baseline repeat measures variation rather than imposing a fabricated pixel threshold. A zero-difference result is admissible and may indicate the relevant shader path does not use that input. Inspect actual original pairs and compare repeat variation before proposing any authored contrast correction. Extra optional capture workload is four fresh sessions and eight originals per backend, not a measured runtime speedup. Ordinary PB-10 case inventory unchanged. Exact-head new execution pending; no material improvement claimed. Coordinate FR2-10, AR-04 #906, VPT-01L/A and FR2-01. #727, #770 and #496 remain open; no acceptance or production promotion.

## Evidence transport correction

Initial exact-head run [52960893871](https://github.com/wvsever/IceCrisis/actions/runs/52960893871) failed in both controlled lighting jobs: Chromium's `Network.getResponseBody` could not retrieve a model response after navigation, including in the existing PB-10 test. Several original FR2-09 frames had already been captured; the full receipts did not complete. Both tests now verify the exact requested loopback model and derivative response bytes before forwarding them to the browser using Playwright's routing boundary, with status, origin, duplicate-request and immutable SHA-256 checks retained. Browser delivery is observed independently and receipt shape is unchanged. This removes dependency on the CDP response-body cache without substituting an independent request or changing the scene, model or capture cases. Corrected-head execution and full paired-image review remain pending. The shared PB-10 transport-only changes are separate from FR2-10 #913's exposure work; reconcile its shared fixture/spec before merging either PR.
