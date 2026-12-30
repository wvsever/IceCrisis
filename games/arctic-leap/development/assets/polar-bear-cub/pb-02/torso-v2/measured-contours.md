# PB-02 V2: measured exported contours

Evidence: [review run 52620850132](https://github.com/wvsever/IceCrisis/actions/runs/52620850132), PR #596 head c267ee766b7829070c3153a5c44a3d6f71c54cf2. Original baseline and V2 GLBs were downloaded from the two successful render jobs. The comparison used triangle-plane intersections in the rest-pose Bear body primitive (no fur cards), in the GLB coordinate frame, with upper width measured above y=0.33 m. Stations are authored model coordinates, not biological anatomical landmarks.

| Witness | z station (m) | V2 minus baseline (mm) |
| --- | ---: | ---: |
| Dorsal croup height | -0.30 | -24.27 |
| Dorsal croup height | -0.25 | -18.59 |
| Upper loin width | -0.15 | +21.85 |
| Upper loin width | -0.10 | +30.33 |
| Upper thorax width | +0.05 | +18.09 |
| Upper thorax width | +0.10 | +10.36 |
| Midline underside height | 0.00 | -11.07 |

All four directional witnesses pass on the downloaded GLBs. Blender reports the same 42,865 total vertices and 55,504 total triangles for both outputs. The exported Bear body primitive actually has 22,688 baseline and 22,322 V2 vertices (33,834 triangles each). Export splitting/remeshing means equal Blender totals do not establish topology parity; do not copy per-vertex correspondence or skin weights based on the counts.

The V2 clay silhouette shows a less pronounced rump and a fuller thorax. V2 remains a provisional component, not a zoologically validated or independently accepted adult body. No numeric optimum is asserted. Preserve the baseline, V1 and V2, and use PB-11/PB-12 integration, bind/pose and independent visual diagnostics before production selection.

The matched review workflow now measures the same sections on each fresh pair after exact-head artifact verification. It publishes a JSON report including the GLB hashes and directions; loss of a direction fails that scoped V2 review, not independent artistic acceptance. No runtime model, rig or production authority changes.
