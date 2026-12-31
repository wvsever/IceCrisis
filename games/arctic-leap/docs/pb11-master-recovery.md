# PB-11C — editable master recovery

Baseline main: `ead6d58ec0696c16c4c8c29b17cbc3aebc2cc86b`. PB-11B #532 is merged; its exact-head Actions runs report success. The approved register still identifies revision `9459e9e3329bdb04b0bacd0de84122f9ca0b723aba0388b3ecad1d9329cba4ad` and GLB SHA-256 `d86e532d5623f518baa8fa63ea48d09b697bbaf15d3e9cad491f658377c7512a`.

**Update, 31 December 2026:** the original Windows master of the approved revision has since been found (`master.blend` SHA-256 `a38c54c3ba0589127b227b1aa0f96d02f933589ca71e35b03b45f0ec6bb7fe68`). [The extraction plan](../../../3d-factory/docs/extraction-plan.md#originals-to-keep) says where it is and where it goes. What follows is about the Linux baseline, which stays a different bear.

## Actual recovered bytes

[Producer run 52551637891](https://github.com/wvsever/IceCrisis/actions/runs/52551637891) completed successfully for source commit `820725ea9b8581d800546b9ede4f0bfa30e6fa71`. Downloaded artifact [18157732929](https://github.com/wvsever/IceCrisis/actions/runs/52551637891/artifacts/18157732929), producer input, 77,334,861 bytes. Archive SHA-256 computed from downloaded bytes matches GitHub metadata: `945ec14f92e235a1342180d60d8ac2dc958d0a30bf688fbcb8d9bda2559ca47a`. Listed expiration: 2027-01-28 15:28:39 UTC.

Selected the three original files from the exact ZIP member prefix `candidates/characters/polar-bear-cub/5c66629f306dd3b132c2552da3e45870746c56844cc64b3c75c552daa24c8a29/`.

| File | Bytes | Independently computed SHA-256 |
| --- | ---: | --- |
| candidate.json | 990 | b7ab3ce4f0d60955ba43ed0979460fd2ad9121053f75ff1afe3ba5905db77ba9 |
| master.blend | 18227499 | be749966873fce674244eab3b6968af761c4bb6f25308bf2e5f80b352a43748b |
| model.glb | 6094156 | 1b9218ba74ebe7b21d42034cc830d91402f3899fad0bacff0e4680e8f739d301 |

Source and runtime digests agree with the extracted descriptor; it declares no dependencies and Blender 4.5.14. Source signature is BLENDER-v405; GLB header is version 2. Parsed actual GLB JSON: three meshes, one skin with 37 joints, five materials, eight images, 55,434 indexed triangles, and idle, walk, run, crouch, launch, airborne, catch, land, swim, climb. These are byte-level observations, not fresh canonical validation or visual review.

## Critical identity distinction

This is **not the original owner-approved Windows master**. [PR #491](https://github.com/wvsever/IceCrisis/pull/491) and [PR #499](https://github.com/wvsever/IceCrisis/pull/499) explicitly record platform-dependent hair-card positions and coat textures. Both the recovered revision and runtime digest differ from the owner register. The Linux master is eligible as an isolated review-only development baseline; it cannot represent the exact shipped asset or be used as evidence of its source equivalence. The exact Windows descriptor/master must be recovered separately from the original builder or trusted storage.

## Reproduce the extraction

Download the original artifact from the link above using authorized GitHub access. Python 3.11+:

```sh
python games/arctic-leap/factory/pb11_recover.py /path/to/producer-input.zip /tmp/pb11-linux-baseline
```

This checks the entire archive digest, three exact member paths, file sizes and digests, descriptor identity, dependency declaration and header signatures before writing a fresh external directory. No extract-all, network access, repository writes or overwrite. The historical approval values are pinned for this specific recovery, not a dynamic approval decision. Reconcile current main and owner register before any later integration.

The direct extraction and digest computations were executed during this investigation. The new reusable script has not yet been executed in CI. Blender is unavailable in the investigation environment; no source inspection or fresh re-export was performed. No binary has been committed to the repository. Preserve the recovered package before artifact expiry; a subsequent scoped development PR may publish exact bytes only through verified lossless transfer and the development lane. Do not copy third-party references.

## Next steps

1. Recover the exact Windows master if possible; run PB-11B against its exact registered descriptor and bytes.
2. Independently validate the Linux development pair in Blender 4.5.14 and with the canonical validator. Keep its original three-file candidate directory isolated from the recovery report when calling validateCandidate.
3. Establish explicit development baseline selection, source inspection and compatibility witnesses before integrating PB component contributions. Compare the Linux source against the approved runtime without treating platform differences as artistic defects.
4. Retain immutable revisions; never modify production GLB, levels, approval register or candidate publication state through this recovery.
