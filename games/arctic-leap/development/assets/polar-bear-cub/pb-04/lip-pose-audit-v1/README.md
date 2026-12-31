# FR2-05 sampled mouth pose audit — 2026-12-31

Pinned main 048a92ec59b1f801585a3364fb02a6eb79e93556. This review-only utility compares the exact baseline and lip candidate exported by merged PR #839. It does not modify any model, stage pointer, runtime, shared producer or existing CI workflow. Requires local NumPy and SciPy; no new mandatory dependency.

## Actual evidence

- #736 run 52790210600 artifact 18258640514 archive SHA-256 0ad7efd8a92c5498d06ef5d6791891f78abb9c64b2a7c45568bdf46b75112dd5: 24 decoded PNGs verified for size, dimensions and SHA-256 against assembly receipts. Lip relief visually marginal; persistent thick dark seam.
- #839 run 52912583206 artifact 18307738706 archive SHA-256 8aacad108ef1743e1c951d9056a7f119cd1dcd66ca7d8a6864a93664b7ffc950: ZIP CRC and 24 original PNG hashes/lengths/dimensions verified. Source head 469fdcfcc9a5af6b5ae126071527765505d551db. The matched face coat/clay comparison shows marginal change; retain registered geometry until further evidence. Original GLBs SHA-256 c26580230f6827db20be1b93def0d1fc8791679aba0770b7ba33e98f66d8578f and c39519a8703e6cfae9c6e63dfd2f0033987feefaab7fe9812eae16cc94bb74ec.
- #841 run 52912673466 artifact 18308906124 archive SHA-256 cc0a59685fad9d24114923867e0da14efba69fa9707fc5d46c05f1850303c93e: ZIP CRC and 36 PNG hashes/lengths/dimensions verified. Matched face cards-on and cards-off show the two dark throat triangles disappear with the atlas fix; no obvious clay difference. The combined GLB 493f6f32ec488970f829a7ca326e3072f96830895c18e130dc12a90ecbc556ad is unchanged-interfaces against its winding-only control, review-required against registered Frost (guard geometry and walk/run samples). Recommend FR2-01 review and immutable DEV registration of the correction, paired actual native WebGPU and WebGL 2 captures, and explicit motion/LOD qualification. Do not equate merged component code or passed CI with registered corrected runtime. #727 remains open.

## Numerical mouth result on #839

Actual GLB readback and sampled global-space linear skinning using identical animation input/output arrays, same rig and inverse bind matrices, indices, UV and joint indices. 702 changed exported mouth vertices out of 3303; 1280 affected triangles. All exported key times and midpoints, 970 samples across ten clips, 1,241,600 affected triangle/sample combinations. Zero baseline near-degenerate samples, zero newly collapsed or oppositely oriented triangles (relative to paired baseline at each sample). Worst sampled displacement 0.725083 mm (catch). Minimum/maximum area ratio 0.974408/1.030447 (catch). Lower jaw weight delta at rest 0.002361376. This is numerical comparative evidence only, not a guarantee of interpenetration-free lips, continuous-time closure, physical scale beyond the exported metre-space convention, runtime rendering or artistic improvement. The broad compatibility receipt remains review-required; no promotion.

| Clip | Samples |
|---|---:|
| idle | 577 |
| walk | 53 |
| run | 27 |
| crouch | 29 |
| launch | 19 |
| airborne | 49 |
| catch | 29 |
| land | 41 |
| swim | 65 |
| climb | 81 |

The local utility successfully ran on the exact pair and rejected a wrong expected SHA before writing a receipt. A failure returns a nonzero exit; output is exclusive-create. It deliberately supports only the exported core GLB subset with contiguous unnormalized accessors, four joint influences, TRS and STEP/LINEAR samplers. It is not a general glTF validator. No Blender/browser screenshots or collision checks are produced by this utility.

Reproduce by extracting both original model.glb files from artifact 18307738706 as baseline.glb and lip.glb, then run:

```sh
python audit_pose.py --baseline baseline.glb --candidate lip.glb \
  --expected-baseline-sha256 c26580230f6827db20be1b93def0d1fc8791679aba0770b7ba33e98f66d8578f \
  --expected-candidate-sha256 c39519a8703e6cfae9c6e63dfd2f0033987feefaab7fe9812eae16cc94bb74ec \
  --out result.json
```

Next: FR2-05 investigate lip-to-skin seam and pigment/lighting isolation rather than repeating tiny relief changes, review closed/open matched poses and collision clearance. FR2-01 owns integrated registration, FR2-09 material work, FR2-11 independent acceptance. No shared producer or approved asset changes.
