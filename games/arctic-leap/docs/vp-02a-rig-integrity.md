# VP-02A — rig solver integrity (increment 1)

Baseline: `b171d7ba32f58419baacf5758d0873a02254d3c8`. The existing producer provides paired scapulae,
forelimbs, hindlimbs, paw/toe chains, pelvis, chest, two neck joints, facial
joints and soft-tissue lag. This change retains the named hierarchy, rest
landmarks, weights, canonical clip names, durations and simulation interface.
It changes no candidate or accepted asset.

The author-space two-bone solver now rejects invalid segment lengths, undefined
target directions and undefined bend planes rather than silently propagating
NaN. For highly unequal or unusually short segments its anti-lock margins stay
inside the reachable interval. No arbitrary pole is chosen: the animator must
provide an anatomically meaningful bend plane.

The existing producer QA job exercises the real authored clips. New regressions
cover singular inputs, asymmetric lengths, repeated solutions, finite joint
positions, proper rotations and preservation of each limb segment at every
authored frame. Existing transition, contact and clip-duration tests remain.
Numerical tolerances are floating-point invariants, not anatomical or GPU
performance targets.

These checks do not prove skin-volume preservation, natural joint-angle limits,
muscular realism, or physical GPU performance. Follow-up work should measure
regional surface strain, local compression and skinning cost against actual
editable masters and exported GLBs, coordinate anatomical changes with VP-01A
and motion/contact changes with VP-02B/C, and retain exact-input rendered
comparisons for independent review. Production publication remains stopped;
no acceptance or promotion is implied.
