# VPT-01E — Initial environmental visual review

Status: **observed baseline; improvement candidates; not independent acceptance**.

## Exact evidence

- Workflow: [52779846436](https://github.com/wvsever/IceCrisis/actions/runs/52779846436), job 163366007247 (successful).
- [Original artifact 18252829994](https://github.com/wvsever/IceCrisis/actions/runs/52779846436/artifacts/18252829994), 6,579,327 bytes. Archive SHA-256: `1aca707478bdac03aa4449d2257271bbd09463da01ba6bd94ea98f75ffe1015b`. Artifact may expire; preserve original bytes using the approved VPT evidence lifecycle, not screenshots of screenshots.
- Checkout: `3c4119ad60349cf21daabb44368ef04e66477217` (PR #692 head; not a claim about current main).
- Slice: `landscape-daylight-low`; actual WebGL 2; daylight, low, wide camera, seed 20261227, 1920 × 1080, DPR 1; legacy-approved bear, GLB SHA-256 `d86e532d5623f518baa8fa63ea48d09b697bbaf15d3e9cad491f658377c7512a`.
- Course SHA-256: `c64577594677099e2e33b4427693d810878ffd962fddd737ba98df07187fac37`; tape SHA-256: `f6712e83c7ecfa39f4322adc1ff586a9db39f17bdaac0d239b569b134900756d`.
- The archive was retrieved through GitHub Actions; its exact SHA-256 matched the listed artifact digest. All three original PNGs were decoded successfully at full dimensions, their SHA-256 hashes matched capture-run.json, and all three were visually inspected. The engine receipt reports `verified-served-build-decoded-instance-and-backend`. This is a first-party VPT-01E review, not VPT-01H independent approval.

| Original case (under environment/originals/) | Tick | SHA-256 |
| --- | ---: | --- |
| env-spawn-clean.png | 0 | `55f1653c357438d8b7cfedbbc26f3cdd918c9bf9abe047c83309b043fa556d6c` |
| env-spawn-gameplay.png | 0 | `8a0c5298c3b0580fac9420cc11e4470c5c871ccc98e2bbc70055e04b8cbe68f7` |
| env-tick-2-clean.png | 2 | `88716a28236523ceee20cd20a7dbe4adb878a89c657f980621cc1adc0f267ea7` |

## Visual observations and review backlog

The HUD-free spawn image is the primary reference; the tick-2 image corroborates these stationary composition observations, while the gameplay image establishes HUD context. Normalized regions use percentages of image width/height from the upper-left corner; they locate observations, not segmentation masks. Priorities describe cinematic realism improvement candidates, not blocking gameplay bugs or proof of a high-quality renderer defect.

| ID / priority | Original / region | Observed appearance | Desired appearance and suspected owner | Required follow-up |
| --- | --- | --- | --- | --- |
| ENV-R01 / high | spawn-clean, foreground floe (x 36–90%, y 54–100%) | Several broad intersecting grooves and unusually straight, thin, pale lines across blue patches; the surface can read as a manufactured slab rather than naturally fractured sea ice. | Irregular branching fracture morphology with varied scale and depth; coherent snow/ice transition, preserving collision readability. GPU-05 / ice asset owner. | Matched daylight-low and daylight-high captures; inspect foreground fracture edges at original resolution. |
| ENV-R02 / high | spawn-clean, left/middle water (x 0–57%, y 24–90%) | Long, similarly oriented streaks dominate the broad water surface, giving a relatively uniform texture impression. | More convincing multi-scale wave structure and coherent optical gradients, with stable horizon and readable gaps. GPU-04 / WG-05. | Daylight-medium/high plus drift sequence; judge still composition and motion separately. Low uses sky-only reflections by design, so lack of distinct reflected scenery is not a low-profile defect. |
| ENV-R03 / high | spawn-clean, course corridor (x 24–64%, y 19–49%) | Repeated similarly sized, low, rounded white floes create a stepping-stone impression. | Greater natural silhouette, fracture and surface variation without changing authoritative collision or jump spacing. GPU-05 / GPU-08 / shared environment asset owner. | Matched original gameplay camera and additional scene viewpoints; maintain navigability. |
| ENV-R04 / medium | spawn-clean, horizon and right mountains (x 0–100%, y 0–23%) | Distant ridges look softly blurred and fairly uniform; some right-side mountains have conspicuously planar-looking dark faces. | Layered atmospheric depth, recognizable geological variation and coherent glacial transitions. GPU-08 / VP-06 / Arctic environment asset owner. | Compare daylight-high, overcast and golden-hour separately; no physical scale or LOD cause inferred from pixels. |
| ENV-R05 / medium | spawn-clean, floe edges (x 33–65%, y 34–100%) | Bright narrow foam-like borders follow the ice perimeter, especially the first and second floes. | Less uniform perimeter accumulation, more localized water/ice interaction and plausible attenuation. GPU-04 / GPU-07. | Use drift, splash and wake slices to assess actual temporal behavior; no particle or foam algorithm attribution from stills. |
| ENV-R06 / medium | spawn-clean, bear and shadow (x 44–63%, y 55–75%) | Bear remains recognizable, but the off-white coat has limited separation from the bright floe and the large blue shadow is relatively hard-edged. | Convincing directional lighting, soft contact cues and readable character silhouette. GPU-06 / PB-10. | Keep model fixed for environmental comparisons; compare matched lighting profiles and neutral bear evidence separately. |

Positive observations: visible snow/blue-ice contrast, visible surface cracks, recognizable distant icebergs and mountainous scenery, distinct fish silhouettes in the course, clearly separated floe gaps and readable HUD. No claim of realistic fish anatomy from these small silhouettes.

## Coverage limits

Only one landscape profile on software WebGL 2 is reviewed here. The two clean stills are only two ticks apart; do not infer wave continuity, drift quality, wake dynamics or fish animation. Submerged geometry, refraction correctness, localized snow/breath, high-quality reflections, weather isolation, ice-edge close-ups, underwater views, polar night/aurora and native WebGPU presentation are not qualified by this evidence. No screenshot is a before/after pair against another revision; no benchmark or production approval is implied.

## Next bounded captures

1. `environment:landscape-daylight-high`, WebGPU and WebGL 2, same immutable checkout and authorized model. This separates profile limitations from persistent scene issues.
2. `environment:landscape-golden-hour-medium` and `environment:landscape-aurora-medium`, explicitly selected backend, to inspect atmospheric depth and character readability.
3. `environment:drift-daylight-medium`, `environment:fish-leap-daylight-medium`, `environment:splash-daylight-medium`, and `environment:wake-daylight-medium` after #687 reconciles registry-driven CI routing. Do not silently substitute a different slice.

The VPT-01A workflow has a successful representative environment lane, but still lists 15 environment slices rather than the pinned 22-entry registry. Track that integration in #687. Keep captures optional and bounded; do not claim matrix completion. Each renderer/asset owner should use original case hashes and matching configuration for a targeted change, then recapture and compare. Route this record to VPT-01H for independent review.
