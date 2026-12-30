# VPT-01L — integrated adult bear paired capture

Status: technical evidence planning only; blocked on [PB-11 registration #727](https://github.com/wvsever/IceCrisis/issues/727). Follow [visual playtesting](visual-playtesting.md), [lifecycle](polar-bear-lifecycle.md), [adult direction](adult-polar-bear.md) and [PB-12](pb-12-photorealism-verification.md).

At inspected main 204aeb7269301122e9619e47244b5da05a46d53f both stage manifests are empty. PB-11 #707 merged the assembly recipe, not registered stage bytes. Run 52770737396 artifact 18250150747 is an offline assembly archive, not a browser baseline; metadata alone does not establish its integrity or visual quality. PB-11 must publish and register both immutable integrated DEV revisions (prior comparator and corrected assembly) including the GLB and matching levels derivative; keep TST nomination separate. Do not select the legacy bear as an adult revision.

## Read-only preflight and dispatch

From a clean full-history checkout of the exact game commit containing the planner:

```sh
cd games/arctic-leap/game
node --test vpt-adult-pair.test.mjs
node vpt-adult-pair.mjs "$GAME_SHA" DEV "$BASE_SELECTION" "$BASE_REVISION" \
  "$CORRECTED_SELECTION" "$CORRECTED_REVISION" > /tmp/adult-pair-plan.json
```

All variables are full immutable hashes supplied by PB-11; the planner reuses ENV-03's actual Git byte resolver and rejects missing stages, moving refs, mixed stages, identical bear bytes, mismatched companion assets and invalid TST game checkout. It emits exact workflow inputs but does not dispatch. Keep the plan and inspect both build receipts. Use the existing optional workflow, not another renderer or workflow. For an authenticated operator using GitHub CLI, dispatch the phase's baseline and correction input objects separately, e.g.:

```sh
jq '.phases[] | select(.name == "preflight") | .baseline' /tmp/adult-pair-plan.json |
  gh workflow run arctic-leap-visual-playtesting.yml --repo wvsever/IceCrisis --ref main --json
```

Repeat for correction, and only after both preflights pass, wave 1 (gameplay and anatomy-slice) before selectively proceeding to later waves. Verify workflow ref/interface compatibility with the chosen game checkout. Record run IDs and attempt numbers, not a moving latest link. Each side requests a fresh isolated build and the phase's explicit backend coverage; preflight does not render. Do not equate preflight success with browser success.

## #668 prioritized comparison

Historical #668 legacy rear gameplay observation concerns rounded, indistinct hind feet, not proven absence of claws. Compare the adult pair first: seed 20261227, tick 0, steady camera, low daylight, 1920x1080 DPR 1; keep original gameplay frames and matched rear and bilateral paw preview images. The current VPT-01A interface exposes bounded neutral, isolated, geometry, feature, metrics and topology routes. Use the planner waves below instead of the full catalogue, which contains explicit unsupported cases. Preview is not neutral orthographic evidence. WebGL2-only diagnostic overlays must not be presented as WebGPU captures. Capture locomotion/catch/recovery via existing animation slices separately; preserve actual clip/time/contact, camera, settings and replay receipts.

For each matched case verify exact game checkout, actual loaded GLB and derivative hashes, selected stage, revision, Factory commit, actual backend, presented LOD/material/groom and PNG dimensions/hash. Inspect original lossless PNGs; use the VPT-01G comparator for supported imports and reject mismatched configurations, missing cases or inaccessible originals. Compare per-backend, never substitute one backend's evidence. Route actual remaining anatomy/groom findings to PB-05/PB-08/PB-09/PB-11 and independent acceptance to PB-12; VPT-01H owns infrastructure acceptance. No promotion or anatomy changes in this workstream.

Completion requires original matched adult images, actual technical runtime evidence and observable correction/regression assessment. A plan or synthetic fixture pass is not qualification.

## Capture waves (planner revision 2)

| Wave | Paired routes | Backend |
| --- | --- | --- |
| 0 | Build preflight | Both selections; no browser rendering |
| 1 | Targeted gameplay, anatomy:slice | Both |
| 2 | Preview, isolated coat, isolated geometry | Both |
| 3 | Reference, features, extended, geometry, metrics | Both |
| 4 | Isolated topology, wireframe, skeleton | WebGL2 only |
| 5 | Locomotion, catch, recovery | Both |

The planner emits 17 separate phase pairs, not an instruction to dispatch all 34 runs at once. Begin with wave 0, then wave 1; select later routes based on findings, retain identical settings and inspect both sides before extending coverage. The `evidenceImport` field identifies the currently supported VPT-01G importer routes (targeted gameplay and anatomy:slice) versus additional archives requiring independent verification/review. Do not pass an unsupported archive to the slice importer or label its output as complete. Coordinate broader importer coverage with VPT-01G. The existing game test command now executes the planner regression fixtures; it does not dispatch browser capture. Both registered stage revisions are still required before real adult evidence can exist.
