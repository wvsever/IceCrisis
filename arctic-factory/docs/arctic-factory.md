# Arctic Factory — master plan

Owner direction: establish a separate reusable Arctic environment factory alongside the existing 3D Factory. First target is AF-LANDSCAPE-001, a Greenland-inspired cinematic fjord. The goal is credible Arctic scale, geology, ice optics, light and composition at actual gameplay camera distances, not a photorealistic still that cannot run in a game.

## Scope

Produce reusable terrain tiles, mountains, coastlines, glaciers, sea ice, snow and rock materials, static environmental landmarks, scene compositions, environment lighting inputs and associated LODs. Existing 3D Factory retains ownership of its approved bear, fish, floe and iceberg bytes; reference exact authorized revisions rather than copying or replacing them. Coordinate future new iceberg/floe environmental variants as distinct IDs with explicit ownership. Character rigs, wildlife animation, game physics, boat control, networking and dynamic renderer effects are not Factory assets.

## Non-negotiable outcomes

1. Reproducible CPU-based offline generation from authorized inputs, with editable sources and immutable provenance.
2. Physically scaled geometry, coherent terrain, geologically credible snow and ice, and optimized runtime derivatives.
3. Portable scene contracts, no runtime dependency on Blender, external services or another game's code.
4. WebGPU-first presentation with actual backend receipts and controlled fallback.
5. Fixed-camera evidence at neutral and cinematic lighting, plus actual gameplay perspectives and independent review.
6. DEV/TST isolation and no PRD publication until separately authorized.

## Decisions and open gates

Use a top-level arctic-factory directory because the consumers are peers. Prefer real DEM data when suitable; use deterministic synthetic terrain only for fixtures or explicitly labeled artistic source, never misrepresent it as surveyed geography. Licensing, dataset selection, numerical performance budgets and production authority must be qualified before corresponding production commitments. The initial docs do not authorize dataset downloads or create a release-ready pipeline.

See [architecture](architecture.md), [catalogue](catalogue.md), [roadmap](roadmap.md) and [acceptance](acceptance.md).

## Direction since 31 December 2026

The games are in development without a release plan, and the owner wants them to make full use of the Factory. Last Bear Standing and Arctic Rescue join as consumers. Use in development builds is allowed under [these rules](lifecycle.md#use-in-development-builds-of-the-games); publication stays closed. See the [roadmap](roadmap.md#next-the-games-on-foot-owner-direction-31-december-2026).
