# Authored anatomical region review hints (#65)

Optional core GLB root extras:
```json
{"arcticLeapAnatomy":{"version":1,"jointRegions":{"pelvis":"torso","front-paw-L":"front-left-paw"},"declaredOverlapPairs":[["torso","front-left-paw"]]}}
```

This example is illustrative, not canonical joint naming or artwork. The exact runtime SHA-256 binds metadata; no descriptor schema or revision algorithm change. Joint names must uniquely identify actual skin joints in the GLB and the imported armature. Region labels are author-defined identifiers, at most 24; declarations are unordered pairs, unique, and never suppress a crossing or coplanar overlap. The renderer does not infer a body part from a name, authenticate an author's intention or grant acceptance. Missing metadata stays explicitly unmeasured.

A vertex is assigned only when every positive evaluated vertex-group influence belongs to a single mapped deform region on exactly one applicable armature. Unknown or invalid weights, missing mapping/armature or unweighted vertices are unmapped; competing regions are mixed. A triangle must have three vertices of one region to receive that label. These are conservative skin-influence proxies, not actual authored per-face segmentation or verified anatomy. Fins, eyes, fur cards, blend boundaries and rigid/unweighted pieces may remain unclassified. The normal crossing algorithm and original bounded witnesses remain authoritative; region summaries count all detected transverse and coplanar pairs, including unresolved pairs and author-declared overlaps. Partial sweeps remain partial. Component occupancy is not anatomically classified.

The extra extraction is capped at 200,000 vertices and 1.6 million influences per pose, 1 million vertices and 8 million influences per model, independently of existing geometry budgets. On exhaustion discard the incomplete region labels and keep geometry diagnostics; elapsed seconds and process peak RSS are recorded. No quadratic region inventory (at most 300 unordered region pairs). An imported transient skinned tetrahedron must show one uniformly mapped triangle and three mixed triangles. Regression tests exercise invalid metadata, mixed and unmapped weights, transverse/coplanar pairs and non-suppression. Real anatomical calibration and independent artistic review require actual production assets and remain blocked.
