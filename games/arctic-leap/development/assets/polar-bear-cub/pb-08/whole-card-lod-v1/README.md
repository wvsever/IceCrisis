# FR2-08 — whole-card LOD experiment v1

Pinned main 048a92ec59b1f801585a3364fb02a6eb79e93556. Refs #805, #835, #843, #847, #727 and #770. Isolated offline experiment only: no shared Factory simplifier, runtime rendering, stage, production or strand architecture changes.

## Verified baseline

[Run 52908200798](https://github.com/wvsever/IceCrisis/actions/runs/52908200798), [artifact 18306777345](https://github.com/wvsever/IceCrisis/actions/runs/52908200798/artifacts/18306777345), head 35e918089652989a32e80f48b896b23d707e25c0: seven successful workflows. Downloaded archive SHA-256 a91f1a59a4ecba567ff3fb3f8f4d956acfb01c65384e6ad9cebb95009f097f5a, CRC clean; independently recomputed derivative hash 30b4d3642f036560bb3c0045f68a06e34d2ebe9c6c6c5b13f4fe4a32f522d990. All four effective levels retain all 13,800 correctly oriented guard triangles with identical index digest. Total triangles 55,508 / 37,805 / 28,952 / 23,642. At the coarsest level, guards constitute 58.37% of model triangles, not a measured frame-time share. Existing simplifier rejected half-detail guard geometry: sampled relative deviation 0.03918 against 0.01 limit; do not relax existing quality thresholds.

Independent inspection of exact v5 GLB from #805 confirms 3,450 disjoint complete cards, each six vertices/four triangles, three UV rows with root at v=.99 and tip at v=.01. Root-to-tip lengths 25.93–81.57 mm. A 40 mm rest-space cell grid has 814 occupied cells. The tested grid size and trial budgets are engineering choices, not Frost morphometrics.

## Experiment

Keep full near-detail as the control. Produce nested 1,725- and 862-card subsets; retain the longest representative in each occupied cell first and distribute remaining selections deterministically in spatial rounds. Preserve whole card geometry, positive winding, original per-vertex attributes, skin weights, materials, animation and texture bytes. The exact original GLB is pinned by SHA-256. Append a new guard index accessor to temporary GLBs; prove the original BIN prefix and all other JSON fields are unchanged. Retain all original vertex data, so no claimed vertex-memory saving. This is separate from the canonical .levels and from AR-02 strand ribbons. A full-detail fallback is required until actual projected quality is demonstrated.

Render all three variants through the same pinned Blender glTF import and neutral rest review, with six views including two reduced-projection side views and a full cards-off control for each view (24 PNGs). These imported GLB images are comparable within this experiment, not pixel-equivalent to the prior native Blender-master renders. No runtime shells, animated, wet/snow, gameplay or physical GPU evidence. Verify image hashes, model hashes, imported triangle counts, exact camera/light equality and selected card IDs. Do not publish temporary models or use them as canonical candidates. CI and matched visual review pending.

## Coordination

FR2-01 should prioritize integrated v5 + #794, whose throat atlas correction is now independently verified by FR2-09 in #847. Keep current v5 geometry full detail until review; this experiment must not delay baseline registration. Coordinate later distance/quality thresholds, temporal behavior and physical GPU profiling with AR-02, VPT and performance owners. No independent artistic or runtime acceptance.
