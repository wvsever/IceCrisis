# AFR-15 — Harbour photographic baseline

## Iteration 1: original capture access

Starting revision: `a13c2ac21df96e1d50d2b3daa40b108bac4392d1`. The existing settlement is AF-LANDSCAPE-002. It contains jetty_timber and jetty_concrete from AF-PROP-001, cargo props, houses, fishing vessels and offshore platforms. The separate quay_wall and pontoon generators in structures/harbour.py must also be assessed in their actual consumer scenes or a part preview. Do not confuse these with the settlement's quay.

The REF landscape operation also admits offshore-platform and offshore-field views; these are preserved alongside the five harbour views. This change admits five fixed settlement/harbour cameras through the existing DEV-only, main-ancestry-checked software WebGPU capture pipeline. No asset geometry, placement, collision, material or gameplay changes are made. The two new camera positions are candidates; inspect their original captures for framing and obstructions before using them as matched benchmarks.

| Camera | Inspection |
| --- | --- |
| settlement-overview | Elevated harbour composition and scale |
| settlement-harbour | Low boat view, water transitions and quay faces |
| settlement-village | View from land towards the harbour |
| harbour-quay-deck | Eye height on the concrete quay; fittings and paving |
| harbour-overhead | Near-nadir dock layout and water/land transitions |

## Reference photographs (external links only)

- Norway: [Tromsø winter harbour, Harald Groven](https://commons.wikimedia.org/wiki/File:Troms%C3%B8_havn_(49851771736).jpg) — seasonal waterfront and snow.
- Greenland: [Port of Nuuk, Quintin Soloviev](https://commons.wikimedia.org/wiki/File:Port_of_Nuuk_(SIKUKI_-_Nuuk_Harbour_AS).jpg) and [Nuuk fishing harbour, Ivar Hagendoorn](https://www.ivarhagendoorn.com/photos/nuuk-harbour/) — working port and equipment.
- Iceland: [Ísafjörður harbour, Barry Marsh](https://commons.wikimedia.org/wiki/File:Isafjordur_Harbour,_Iceland_(48758473166).jpg) — harbour context.
- Svalbard: [Port of Longyearbyen, Bernt Rostad](https://commons.wikimedia.org/wiki/File:Port_of_Longyearbyen.jpg) — cargo handling; [harbour panorama, Joxean Koret](https://commons.wikimedia.org/wiki/File:Harbour_of_Longyearbyen.jpg) — setting and scale.

These are reference candidates, not copied textures or verified visual comparisons. Check source licences before importing bytes.

## Capture and iteration

After this PR merges, request each fixed camera with the same exact main revision, clear-daylight and WebGPU through remote-factory/docs/agent-instructions.md. Use original 1920x1080 PNGs and verified receipts. For local CPU comparison run from arctic-factory/scenes after setup_cloud.sh:

```sh
$AF_BLENDER_PYTHON review_landscape.py --scene AF-LANDSCAPE-002 --out /tmp/afr15-before --cases settlement-overview:clear-daylight,settlement-harbour:clear-daylight,settlement-village:clear-daylight,harbour-quay-deck:clear-daylight,harbour-overhead:clear-daylight
```

Repeat with a new output directory and --before /tmp/afr15-before after each scoped generator change. Preserve source, seed, camera, light, renderer, settings, original hashes and observed defects. Use existing part preview for standalone fittings not present in the scene. Inspect real outputs before ranking geometry, wet concrete, salt, rust, snow, fenders, ropes, cranes and cargo improvements. Coordinate materials/objects with AFR-09, water with AFR-08 and ships with AFR-14. Keep existing gameplay bounds, use CPU-compatible generation and do not claim physical GPU performance.

Status: baseline capture access implemented; no original screenshot inspected, no visual improvement verified, no local CI or renderer execution in the connector-only session. This is DEV work, not acceptance.
