# AF-LANDSCAPE-001 — Greenland Cinematic Fjord

First integrated reference scene; Greenland-inspired rather than a claim of exact surveyed geography. Objective: recognizable Arctic fjord at realistic scale, with a coherent glacier terminus, rugged mountains and foreground water/ice. No source area or numeric performance target is approved yet.

## Minimum component set

- Licensed terrain crop or clearly labeled original terrain for initial prototype; exact dataset receipt required for real terrain claim.
- Layered distant ridges and near coastal cliffs with snow masks.
- One glacial terminus with deep crevasses, irregular seracs, believable waterline.
- Distinct rock, snow and glacial ice PBR materials.
- Foreground sea ice and one authorized iceberg/floe revision if applicable; no replacement of existing approved 3D models.
- Scene placement, neutral daylight and golden-hour lighting recipes, fixed reference cameras and clear game adapter anchors.

## Delivery sequence

AF-DATA selects and reviews source; AF-ARCH freezes minimum contract; AF-PROD and AF-MAT produce compatible components; AF-COMP assembles scene; AF-LOD derives runtime assets; AF-CI captures fixed views; AF-QA independently reviews; AF-INT qualifies native WebGPU in an isolated build then individual game adapters. AF-PERF records before/after costs and original image comparisons.

## Reference cameras

| ID | View |
| --- | --- |
| fjord-overview | Wide overview, layered landscape and horizon |
| fjord-waterline | Low boat camera along clear channel |
| fjord-bear | Third-person bear perspective |
| fjord-glacier | Mid-range glacier front |
| fjord-crevasse | Close-up fracture and material |
| fjord-coast | Shoreline, rock and snow transitions |
| fjord-ridge | Distant ridge silhouette and atmosphere |
| fjord-seam | Near tile join and LOD transition |
| fjord-overhead | Near-nadir view of the channel and surrounding slopes; approximately 2.9° off vertical |

Capture neutral overcast and clear daylight; matched golden-hour overview and waterline; optional polar night after core approval. Camera numerical transforms are frozen in a scene descriptor after layout is established, not invented in this plan. Compare original images to lawful reference links and review for scale, geology, material response, repetition, depth and gameplay readability.

Success: reproducible isolated TST scene, complete immutable dependency closure, original exact-backend images, no unresolved critical defects, qualified actual WebGPU frame, measured resource baseline and independent review. This does not authorize PRD release. Use the accepted reference as visual standard for later scenes.
