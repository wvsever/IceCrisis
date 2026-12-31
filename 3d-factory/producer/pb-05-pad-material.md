# PB-05 — Papillae and local paw-pad material

Base: adf7f739d34599349517ce4fe7eb0282a7d37060; follows merged #494 and #523.

Species-level rationale: [Cochrane Polar Bear Habitat](https://www.polarbearhabitat.ca/post/_feet) describes papillae and fur on polar bear feet. The implementation is original procedural art, not copied imagery, histology, measured Frost morphology or a friction model.

Existing pads used generic volumetric grain shared with the rhinarium. The revised PAD-only baker uses continuous rounded irregular papilla-like bumps, fine mottling, restrained dark coloration and predominantly matte roughness. The fore/hind local frame follows existing wrist/hock placement and mirrors left/right. The rear heel receives subtle tonal/roughness variation; the existing broader forepad, longer hind sole and separate heel geometry are not changed. The 2.8 mm pitch and relief amplitude are authoring controls, not validated biological dimensions. Baked texture resolution may limit visibility.

No new geometry, displacement, texture slots, runtime shaders, dependencies or collision changes. No change to NOSE or FUR texels. PB-08 owns fur grooming; PB-09 owns runtime shading. Reconcile against their exact heads before integration.

Regression checks cover deterministic chunking, mirroring, frame recovery, bounded output, continuous cell boundaries and PAD-only selection. Existing producer QA must verify actual generated maps and exact-head model. Inspect matched underside, neutral dorsal and side close-ups for matte pad appearance, distinguishable texture at usable camera distances, clean edges, no aliasing or over-darkening. Post-bake texture resolution and visual quality remain unverified. No production model replacement or approval is claimed.
