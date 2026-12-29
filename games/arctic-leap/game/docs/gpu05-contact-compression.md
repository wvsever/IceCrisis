# GPU-05 transient paw compression

The node snow material reads the existing six Contact ellipses and scalar strengths. The four paw soles, in world metres, are synchronized alongside the depths in updateContact(), after Contact.update() and before any view of that frame. No new simulation state or footprint events are introduced.

The first four ellipses produce bounded compacted centres and shallow raised-rim bump signals, gated by upward snow coverage and distance from the paw sole (full weight within 0.06 m, zero beyond 0.14 m). Overlapping pressures use a maximum rather than unbounded accumulation. Compaction modestly darkens snow and lowers its roughness; medium/high profiles reuse the existing derivative bump evaluation. Low retains the authored normals. Belly and chest still contribute their existing ambient occlusion, but never compression.

This is transient shading, not vertex displacement, actual support-height change, or a persistent footprint. VQ-09 owns persistent print effects. VQ-06 owns granular relief and the legacy snow material. GPU-01 owns playable renderer integration; call updateContact() once per presentation frame after Contact.update(). No scene, authored model, collision or course modifications.

The existing strict software WebGPU / WebGL2 material fixture adds matched paw-pressure versus compression-disabled captures, cross-level and body-pressure negative controls, and a released-contact control. Pixel hashes and draw/triangle counts distinguish compression from the existing AO. The pressure stimulus is synthetic and fixed, not a gameplay replay. Hardware timings and playable visual validation are still required.
