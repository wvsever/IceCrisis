# FR2-08 — Frost guard-card / coat-map cause isolation

Review-only, successor to #757; refs #496 FR-05, #707, #718, #736, #757 and #727. Base inspected: 58e83e04b453603c9f70f34dc1bb27e0ca7abcb1. No shared producer or runtime changes.

## Verified original evidence

[Run 52829994658](https://github.com/wvsever/IceCrisis/actions/runs/52829994658), [artifact 18275630267](https://github.com/wvsever/IceCrisis/actions/runs/52829994658/artifacts/18275630267), exact head 6546e4b42ce1c875dfcfb24e64189469869c8e0d. Archive 28,286,004 bytes, SHA-256 d9e7096a55daf998b84704b0195a64add481b09fbf03c85d681cf8b7099079fb; downloaded and recomputed digest, checked ZIP CRC and all 36 original PNG SHA-256 values, sizes and 512x512 dimensions against assembly manifests. Viewed all six matched view sets. Expires 2027-01-29; rerun requires original unexpired artifact or an authorized exact-byte handoff, never a substitute. All seven exact-head PR runs reported success.

Guard-relief-v4 modifies 2,576/3,450 cards (maximum displacement 0.0278067342 m in the model's export scale); root and original-row witnesses match. Both sets of six cards-off and clay images are pixel-identical (decoded RGB). Card-associated darkening diagnostic: per view count pixels with (cards-off RGB minus cards-on RGB) dot (0.2126,0.7152,0.0722) > 20, on original 8-bit RGB values, whole frame. This is a descriptive proxy, not a perceptual score; includes genuine shadows, background/silhouette changes and expected shading.

| View | Baseline | v4 |
|---|---:|---:|
| face | 73 | 60 |
| side | 4646 | 3421 |
| front | 4389 | 4025 |
| rear | 4082 | 3526 |
| forepaw | 2834 | 2748 |
| hindpaw | 11892 | 10948 |

## Defect disposition

- **FR2-08-A / throat, high:** sharp triangular marks under the jaw persist in both original cards-off images and disappear in clay. Not explained by guard cards; coat texture/normal/shading interaction is suspected, not proved. FR2-09 and FR2-04/05 should inspect underlying maps and geometry; do not keep shortening throat cards to address this defect. Original guard face-cards-off.png SHA-256 5b94d98fa9582f5326816f5f781341dbce64ccd04cd67929acab95e6d1de19ac (see original manifest for variant-specific hashes).
- **FR2-08-B / flank and chest, high:** visible dark streaks and coarse planar tufts with cards; much smoother with cards hidden. V4 reduces but does not resolve them. Side, front and rear controls are primary evidence.
- **FR2-08-C / distal limb transition, high:** conspicuous dark tapered card roots on forelimbs and hindlimbs, absent with cards hidden. Paw silhouette and pad/claw anatomy are independent issues for FR2-06. Do not mask them with longer fur.

Source investigation: producer bear.py uses bear-coat baked base color/normal/ORM and a separate bear-fur cutout atlas; bear_coat.py uses deterministic stratified roots, rolled card rows, a 19-strand-per-cell RGBA atlas and transported body normals. Exact guard GLB bear-fur is MASK (implicit glTF cutoff 0.5), no doubleSided flag, roughness 0.85; bear-coat uses normal and base-color/ORM textures. Blender cutout graph rounds the texture alpha. These are actual source/export observations, not proof of causal attribution. Existing compatibility report is review-required for fur geometry/UV correspondence; no blockers listed, not accepted.

## New bounded diagnostic

Use the original guard master and matching GLB from the pinned run, verify exact master/GLB/assembly hashes and original review renderer hash before rendering. Reload the master for every case; never save the scene. The original fixed camera, lighting, Cycles/CPU profile, seed, resolution and rest pose are reused. Produce twelve original PNGs with matched controls: face cards-off plus separate normal, base-color and roughness/metallic neutralization; side/hindpaw cards-on plus separate guard shadow suppression, neutral color retaining alpha, and soft alpha replacing only ROUND. Normal-off retains other maps; ORM diagnostic changes only the roughness/metallic inputs (not an AO diagnosis). These are offline interventions, not a proposed runtime shader or accepted asset. Record camera/light match, original reference PNG hashes, new image hashes and immutable source identities. No producer rebuild or new GLB; no claim of improved fur until actual output inspection. Blender exact-head execution pending at submission.

FR2-09 owns material/runtime changes; FR2-08 owns groom geometry and regional distributions. FR2-01 should retain the previous assembly recipe pending review and coordinate exact DEV baseline and v4 nomination plus VPT dry/wet/LOD browser evidence. FR2-03–07 retain geometry, rig and animation ownership. Performance: targeted twelve renders of one saved master, no redundant generation; actual timing pending. No third-party photos embedded, no changes to approved assets, stage registration, runtime or production authority.
