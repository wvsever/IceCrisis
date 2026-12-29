# PB-12 review-only static evidence

Refs #496, #265 and [PB-12 protocol](../docs/pb-12-photorealism-verification.md). This review runner is separate from the Factory production-candidate pipeline and browser gameplay verification. It reads only the owner-registered shipped bear at the exact checked-out Git head. It does not modify asset files, open editable masters, publish artwork or issue acceptance receipts.

## Run

The dedicated **Arctic Leap PB-12 static evidence** workflow runs only on its own code/workflow PRs, or by manual dispatch on a selected revision after integration. It uses the existing checksum-pinned Blender archive cache and free CPU runner. No changes to existing required checks or other workflows. Repeat by dispatch after owner-approved bear replacement; no automatic expensive render on every unrelated PR.

Locally, with Blender 4.5.14 installed:
```sh
HEAD=$(git rev-parse HEAD)
python3 -m unittest discover -s games/arctic-leap/review -p test_pb12_static.py -v
python3 games/arctic-leap/review/pb12_static.py --head "$HEAD" --preflight
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --threads 4 \
  --python games/arctic-leap/review/pb12_static.py -- --head "$HEAD" --out /tmp/pb12-static-new
```

The output must be a new directory outside the repository. The fixed profile renders six orthographic directions at 768² in each of fur-on, fur-off and clay modes. Fur geometry is hidden, not just its shader. Camera, neutral lighting, bind pose, resolution and render settings are fixed across all views. The profile uses the current bear's verified eye-end axis and explicit material partitions; unknown partitions or geometry outside the framing require a reviewed new profile, never silent refitting. The manifest binds each original PNG to its SHA-256, exact Git head, actual GLB hash and Git blob, camera and lighting. Retain the artifact with its exact workflow run and independently hash the manifest; inspect the original images before recording visual findings. No image resemblance metric or photo references are fetched.

## Baseline reconciliation

Main inspected at `7adf3218eb663af4ff638bd399861247b8ea8e07`; the registered bear changed since PR #500. Registry declares SHA-256 `d86e532d5623f518baa8fa63ea48d09b697bbaf15d3e9cad491f658377c7512a` and Factory revision `9459e9e3329bdb04b0bacd0de84122f9ca0b723aba0388b3ecad1d9329cba4ad`. Connector-observed actual GLB blob `0cc7e963e7c670d392e41229bcacd0c257c468cc`, header length 6,094,416 bytes; facial material accessor positions support +Z glTF (Blender -Y) muzzle end. The runner independently recomputes both hashes before rendering; previous visual hypotheses remain unconfirmed. This increment supports static S01 and partial S02 only: bind pose, no floor, no topology/skeleton overlay, no facial/paw detail crops, wetness, animation, actual gameplay or physical GPU evidence. It is not a replacement for existing Factory structural/visual QA. Successful capture is CAPTURED_NOT_REVIEWED, not OBSERVED_PASS or acceptance. Keep #496 open.
