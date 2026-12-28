# VP-02A — distal skin influence locality (increment 3)

Baseline: `74d6518e445f848eb5f84c7b43d6e1493e1b67a0`. The existing global distance weights and smoothing
can retain weights from unrelated joints on lower legs. Those influences
allow another limb or the tail to pull the paw away from its own articulation.
This change filters the existing weights after soft-tissue and face weighting,
before pads inherit weights from the adjacent fur surface.

The nearest same-side fore/hind chain is determined from the existing rest
segments. Unrelated weights are suppressed on clearly separated lower limbs,
with smooth height, midline and fore/hind-confidence transitions. Upper
body, face and ambiguous central regions retain the original weighting.
When no local influence survives full isolation, the nearest existing segment
provides a deterministic fallback. The established four-weight limit remains
in effect. No topology, skeleton, clip or simulation interface changes.

Regression fixtures use the canonical rest landmarks and compare foreign-joint
translation before/after, mirrored transitions and missing local influences.
The author-space distances are provisional weighting parameters, not measured
anatomical movement limits. Existing producer QA builds the actual master and
GLB; independent visual review must compare extreme poses, contact surfaces,
area strain and volume proxies. The fixtures are not real performance or
anatomical acceptance measurements. No candidate publication or promotion.
