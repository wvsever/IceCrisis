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

The candidate is not yet visually verified. Inspect the new originals and record any remaining discrepancies before claiming an improvement. No collision, game logic, PRD stage or release change.
