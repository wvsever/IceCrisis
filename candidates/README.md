# Ice Crisis 2.3 — second sprite pack (PARTIAL DRAFT)

This is not the complete requested delivery. It contains 8 distinct sheets / 54 populated sprite cells out of the requested 22 sheets / 168 sprites. All eight PNGs are 1448 × 1086 RGBA. No canvas or sprite was upscaled. The generated images were post-processed by extracting their dominant alpha components, removing disconnected low-alpha debris, and repositioning the sprites on the original-sized transparent canvases, with at least 20 pixels of verified clear margin inside each populated cell. Some sprites were downscaled (uniformly across both sheets of each role) to fit; see manifest.json. The raw renders had edge artifacts; the cleanup is automated and does not guarantee every subtle fringe is gone. Review against in-game lighting before integration.

## Frame order (row-major, zero-based)

### characters/developer-a.png, characters/rescuer-a.png (4 × 2)
Row 1: idle, walk0, walk1, walk2.
Row 2: walk3, walk4, walk5, tense.
Standing frames share a cell-relative bottom anchor. Walk phases are intended mappings, not verified gait mechanics; the generated steps may repeat or deviate from specified heel/weight transitions. Validate the loop in-game.

### characters/developer-b.png, characters/rescuer-b.png (4 × 2)
Row 1: alert0, alert1, cheer, jump.
Row 2: swim0, swim1, sink, dive.
The upright standing poses share a bottom anchor; airborne/swimming poses are centered. Runtime waterline, movement and collision anchors must be configured separately.

### Deviations: characters
- Developer: both selected sheets have bare fur on the lower body and paws instead of the original pack's trousers and boots; this is a visible continuity failure. Hoodie, glasses and backpack are broadly consistent, not exact. The developer walk cycle is not verified to be a full anatomically correct six-phase loop.
- Rescuer: the walking sheet includes eyeglasses and exposed paws; the action sheet has gloves and does not consistently show the same glasses. Suit and equipment differ in detail. This is a draft continuity failure. No visible cross emblem is intended. Walking phases are approximate.
- A few wide poses may have been clipped in the original generation; the margin cleanup cannot reconstruct missing content. Do not treat these as accepted animation masters.

### environment/floes-wide.png, environment/floes-tall.png (4 × 2)
Row 1: shape A intact, melting, cracked, critical.
Row 2: shape B intact, melting, cracked, critical.
The wide and tall sheets have differing camera elevations, but the specified top-face aspect ratios and invariant outlines are not precisely verified. Some critical stages appear segmented, not fully contiguous. The generated views and thickness vary slightly between stages.

### environment/berg-wide.png, environment/berg-tall.png (2 × 2)
Row 1: melting, cracked.
Row 2: critical, empty (transparent).
These are approximate low/high-angle variations, not a geometrically exact pair. The flat top is broadly maintained; slight variations in outlines, thickness and texture remain.

## Missing files (not generated successfully)
- characters/lead-a.png and lead-b.png
- characters/consultant-a.png and consultant-b.png
- characters/colleague-a.png and colleague-b.png
- characters/project-manager-a.png and project-manager-b.png
- characters/auditor-a.png and auditor-b.png
- characters/cub-a.png and cub-b.png
- environment/breakup.png
- ui/achievement-badges.png

The image generator returned duplicate ice/developer sheets and promotional composites instead of these files. Those have been deliberately excluded. No low-resolution mockups, reused original-pack assets, or placeholder sprites are presented as completed work. The ui folder is intentionally empty. Validate the character drafts and environmental stage transitions before using them in the game.
