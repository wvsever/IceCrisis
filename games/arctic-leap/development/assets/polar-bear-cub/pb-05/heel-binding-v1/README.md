# FR2-06 heel-pad surface binding experiment

Pinned main `7dc3a7c4c0602bb9ba245c57b86d40ed7820b545`. Refs #668, #790, #838, #862. All seven exact-head #862 workflows passed. Original [run 52934424229 / artifact 18316458253](https://github.com/wvsever/IceCrisis/actions/runs/52934424229/artifacts/18316458253), ZIP SHA-256 `bc01e1ec0a603e7b508645118171ed2aff36c9a0766ab56cc6f27b4c59b013f2`, CRC clean, reports independently parsed. Baseline JSON SHA-256 `7f4dee7baa0c9b80c9f988e71117bdb10e0f31ef58d2d7f89b9f4f51fa886ac5`; hindpaw JSON `958d1bcbe157b34321973cb681d33814ffc42c4d2e7023c8f7752009e556d4f5`. Each variant: 16 matched pose samples, 26 pads and 20 claws at every sample; 396/396 source rim vertices matched. Both report contactQualification=false.

## Findings (millimetres, maximum oriented nearest-skin projection unless noted)

| Case | Baseline | Hindpaw-v1 |
| --- | ---: | ---: |
| Left heel pad 24, rest | -1.571 | -1.571 |
| Left heel pad 24, launch frame 9 / land frame 0 | +10.070 | +10.070 |
| Right heel pad 25, launch frame 4 | +6.539 | +6.545 |
| Right main pad 23, launch frame 4, unsigned max distance | 4.524 | 8.938 |
| Left hind claw 14, run frame 6 | +3.946 | +3.591 |
| Right fore claw 5, walk frame 13 | +5.397 | +5.395 |

Left heel at launch/land: 12/14 outward rim samples; rest 0/14. Main pad 23 unsigned worsening primarily reflects inward offset, not evidence of outward detachment. These are local nearest-triangle proxies, not proof of actual separation, penetration, contact forces or authored-motion defects. Both variants share the heel issue; hold dorsal v1 integration. Producer bear.weigh currently copies each pad vertex's nearest skin vertex weights, so discrete binding is a plausible contributor, not proven cause.

## Isolated experiment

Use the original #790 baseline saved master only. Re-run the same attachment audit with no intervention and then with triangle-interpolated weights for the 142 exact mapped vertices of the two heel pads (24/25). Closest point on corresponding hind-paw non-pad skin, barycentric interpolation, deterministic top-four normalized weights. Reject nonlocal influences, incomplete correspondence, degenerate triangles or unexpected write sets. Verify exact unchanged rest coordinates and all non-heel weights. No change to claws, joints, clips, collision, game, approved files, stage pointers or prior contact tests. In-memory only; the original master and GLB digests remain checked and no new candidate master is saved.

The four source regression tests cover vertex/midpoint interpolation, deterministic influence limit, invalid support, and bilateral equivalence. Workflow runs these tests and both audits on exact PR head using pinned Blender 4.5.14, retaining both JSON reports. Compare matched frames, pad IDs, coverage and signed/unsigned metrics; reject a recommendation if heel metrics do not improve, if new defects appear, or if pad geometry is distorted. No arbitrary new contact tolerance or threshold. If promising, FR2-07 must review actual posed skin/weights and original close-up images, FR2-01 owns any new immutable integrated master. Claw root outliers are a separate coordinated follow-up. Historical source artifact 18281211705 expires 2027-01-29; fail closed if unavailable. No new Blender execution or improvement demonstrated by this implementation.
