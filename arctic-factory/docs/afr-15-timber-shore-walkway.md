# AFR-15 — Iteration 7: timber shore walkway

## Measured DEV basis

Original run [53321320367](https://github.com/wvsever/IceCrisis/actions/runs/53321320367), artifact 18475961091, head `68b0cb22fadcb484a50d29e05ab49455ec2c0225`. Archive SHA-256 `f3d3f50ae0c5fb635cb9b9be43d58c195be99bed4f568e166838ac15574a1269`. Re-read its original harbour-access-review.json. Current main pinned at `c9da83b2a881c36e852744890d30579191a0e18e`. The pier shore end is (503, -3036) in scene X,Z, deck datum 1.8 m. Actual LOD0 terrain (including boulders/ledges) at three samples:

| Lateral offset | At pier end | 12 m towards shore |
| --- | ---: | ---: |
| -0.8 m | -1.920467 m | 1.322312 m |
| 0 m | -1.114865 m | 1.313018 m |
| +0.8 m | -0.633844 m | 1.577868 m |

## Implementation

Use one original-design YAML definition of the existing girder-bridge generator: 12 m long, 3.2 m wide, two 6 m spans, timber trestle with cross braces, timber planks, timber railing, existing steel plate girders and concrete end walls. The bridge's local X axis is aligned to scene +X at (509, -3036), connecting the nominal end of the existing pier to (515, -3036). The existing pier is unmodified. The girder datum 2 m and placement y=-0.29 m align the nominal plank top (2+.09-.29) with the 1.8 m pier deck. The existing LOD0 wheel boards have a small further height offset. Only the new harbour part is selected for building in this landscape. No new mesh algorithms, runtime shaders, game-owned collision or navigation changes.

## Remaining work

The 12 m landward end is still 0.22–0.49 m above the three sampled terrain points. This candidate spans the water gap but does not yet complete a flush shore landing. The measured transects cover only the central 1.6 m of the 3.2 m deck: confirm edges, support placement and possible rock intrusion from new original captures and full terrain samples before adding the landing. The concrete quay is separate; its central terrain rises to 5.87845 m after 12 m, with a steep step after 10 m. Do not extrapolate a route through that rock.

Tests added for definition resolution, nominal transforms, finite geometry, timber and LOD reduction. No local execution of candidate generator tests or renders in this connector session. Review the existing five harbour cameras at exact PR head; inspect the new walkway and its interfaces. DEV experiment only, not a navigation or construction claim.
