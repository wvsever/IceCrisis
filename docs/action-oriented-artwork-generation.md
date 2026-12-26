# Action-oriented character generation — proposed production workflow

Status: proposed, opt-in pilot; no changes to accepted artwork, runtime contract or current artwork PRs.
Review baseline: main `c8e48add430aa583de93037ee40a3212af88c262`, 2026-12-26.

## Decision

Separate **artistic generation units** from **delivery units**. Generate coherent action groups from one approved character reference, then deterministically assemble the existing A/B PNG pair. Do not generate full 8- or 16-pose sheets by default for new character work once the pilot is accepted. Do not generate six unrelated walking images either. Existing accepted poses remain the first choice; repair only demonstrated defects.

This is a proposal, not proof that the alternative is faster or produces better art. Retain the current full-sheet route as a fallback and for coherent environment deterioration sequences where it works.

## Repository review

- [manifest.json](../manifest.json) defines eight roles, sixteen character frames each, two 4×2 sheets per role, and 22 sheets/168 occupied cells overall. It defines RGBA PNG, ≥1448×1086 sheet dimensions, ≥20 px clear margins and canonical row-major ordering.
- [Issue #16](https://github.com/wvsever/IceCrisis/issues/16), now closed, records repeated gait poses, rigidly rotated dive, swimming articulation, role ambiguity and alpha concerns. Its historical inventory is not a current release inventory.
- [PR #26](https://github.com/wvsever/IceCrisis/pull/26) still reports gait and aquatic handedness/reciprocity defects after successful binary recovery and margin reduction. [PR #33](https://github.com/wvsever/IceCrisis/pull/33) reports a rejected replacement and only five detached pixels corrected; clothing and reciprocal stroke remain unresolved. [PR #34](https://github.com/wvsever/IceCrisis/pull/34) provides an alternate Operations pair, not independent acceptance. These are PR-reported findings; this workflow review did not independently render their PNGs.
- [PR #31](https://github.com/wvsever/IceCrisis/pull/31) already addresses optimized runtime derivatives. Do not conflate generation strategy with runtime compression or alter its workstream.
- [Artwork Factory](../tools/artwork_factory.py) already splits canonical frames, measures opacity and geometry, and builds exact-head 6/2/16-frame previews; it labels its scale and anchor limits. [Structural validator](../tools/validate.py) detects exact cropped duplicates but cannot decide whether a pose is anatomically correct or distinguish subtly repeated gait. [Binary transfer](chatgpt-artwork-transfer.md) solves publication, not generation quality.
- [Role identity evidence](../validation/role-identity.md) contains provisional mappings. An owner-approved identity reference and authoritative runtime binding, when available, take precedence over guessed assignments. The asset repository does not contain the game engine.

## Character reference contract

Before generating, pin the exact base commit and record the role, owner-approved idle reference path and blob/SHA-256 (or approved reference bundle). Document camera angle, lighting, rendering style, adult/cub proportions, costume colors and details, equipment physical handedness, reference facing direction, intended runtime relative scale, and distinguishing silhouettes. Use consistent references for every action and approved original artwork where available. Do not derive a new identity from a rejected pose. An unresolved identity blocks generation for that role. Never edit immutable reference artwork.

## Generation units (16 frames, 9 groups)

| Unit | Manifest frame names | Acceptance emphasis |
|---|---|---|
| Idle | idle | neutral pose, identity master, scale |
| Walk | walk0–walk5 | coordinated six-phase cycle, opposite lead feet, natural weight transfer |
| Tense | tense | planted stance, recognizable expression |
| Alert | alert0, alert1 | coherent reaction progression, stable equipment |
| Cheer | cheer | gesture and physically supported props |
| Jump | jump | articulated airborne posture, intentional vertical displacement |
| Swim | swim0, swim1 | reciprocal horizontal strokes, shared heading/waterline |
| Sink | sink | intentional sinking posture, coherent equipment |
| Dive | dive | independently articulated entry, not rotated swim |

Generate the walking and swimming phases as synchronized sequences, not unrelated one-off renders. The six walk phases should have contact, down/recoil and passing/rise for one leading leg, then the opposite leg; the exact poses and timing must be checked as a loop, including walk5→walk0. Both swim strokes must visibly alternate relevant limbs; preserve physical handedness even if screen-side changes. For an isolated repair use the approved adjacent frames as reference and review the entire affected sequence again. For single poses use the same character reference. Do not manufacture animation by rotating, mirroring asymmetric gear, warping or stretching existing art. Reference-assisted editing of a specific pose is preferred to regenerating unrelated good frames.

Environment: keep deterioration states in coordinated families anchored to an intact reference and common walkable footprint; do not generate all states independently. UI: generate individual icons or closely related small groups against a common style reference; keep accepted badges unchanged.

## Proposed deterministic assembly stage

Implement as a separate, testable tool (e.g. `tools/assemble_character.py`) before production rollout; this document does not implement it.

1. Accept a complete baseline candidate pair or explicit sixteen source frame files and a manifest of intentional replacements. Pin role, source hashes and canonical manifest hash. Require exact frame names; fail closed on missing, duplicate, extra or noncanonical keys, unexpected paths, symlinks, invalid PNG, non-RGBA, empty foreground or clipped content. Source files are intermediate artifacts, not new canonical candidate paths.
2. Start from full-size source pixels. Use the existing candidate cell size for a scoped repair. For a new pair choose common integer cell dimensions meeting both sheet minimums and margin. Normalize using a single documented character scale; preserve aspect ratio and use explicit per-frame placement. Prefer integer translation and no resampling for existing approved cells. Never independently fit all poses to their bounding boxes.
3. Require explicit semantic anchors: standing foot contact and body center; jump offset relative to standing; swimming body/waterline reference; sink/dive pivot. Record anchors in source and packed coordinates; do not invent runtime offsets from a bounding box. Keep actual runtime placement subject to engine verification.
4. Preserve valid edge antialiasing and real foreground opacity. Reject opaque backgrounds, halos, unsupported floating fragments, clipping, or unintended body translucency. Any alpha cleanup must be bounded and evidenced; do not indiscriminately threshold fur.
5. Compose onto zero-initialized transparent canvases using exact pixel copy (no alpha squaring). Use manifest row-major order. Preserve untouched cells byte-for-byte at the decoded RGBA level when updating a baseline with unchanged geometry. Do not crop or resample good cells to accommodate a failed replacement. Validate the pair using the existing canonical validator and record source/output SHA-256, Git blob IDs after upload, frame bounds, transformations, anchors, replaced frames and per-cell pixel digests. A source-frame change invalidates its prior acceptance, the affected sequence review, and final exact-pair acceptance.
6. Assemble deterministically: same inputs, options, pinned dependency versions and manifest produce identical decoded pixels and expected stable encoded hashes in the same environment. Refuse out-of-bounds placements rather than silently crop. Provide a dry-run and useful diagnostics; never auto-promote.
7. Test complete pair assembly, exact layout, partial replacement preserving all other RGBA cells, semitransparent edge preservation, transparent gutters, incorrect names and duplicate sources, malformed/empty images, negative/out-of-cell placement, clipping, failure atomicity, stable repeat output and rejection of baseline/source hash mismatch. No writes into accepted assets.

Store a small provenance/decision receipt alongside existing role validation evidence (not a new canonical PNG path). Large source intermediates and previews can be retained as private workflow artifacts or in the originating workspace; commit only canonical candidate pairs and scoped permanent evidence permitted by existing publisher. Use existing lossless transfer and exact-head QA. Do not commit transient Base64 or alter transfer protocols.

## QA and pilot

Coordinate with current role owners; do not touch PRs #26, #30, #31, #33 or #34, or regenerate accepted characters for comparison. Pick one consenting workstream with unresolved gait/swim defects after reconciling its current head; the role owner performs the artistic generation. Compare against the exact existing baseline, not a deliberately inferior sheet. Pilot walk and/or swim only, reuse the remainder, and produce the complete pair with unchanged canonical dimensions. Avoid competing branches for the same role.

Before running, record baseline hashes, defect list, role references, and a fixed review rubric. Compare full-sheet baseline and action-oriented replacement on identity, anatomical plausibility, movement mechanics, equipment continuity, opacity, anchor stability and scale; review 6/2/16-frame loops and light/dark/water composites at representative desktop/mobile sizes. Independent reviewer must assess exact hashes and document pass/fail for the original defects and regressions. Runtime-owner verification remains separate. Report generation attempts, rejected attempts, elapsed active work, bytes transferred, number of frames actually changed, and review outcomes; do not count structural pass or subjective agent declaration as artistic approval. If there are multiple viable alternatives, review blind to generation method where practicable.

Pilot acceptance: original targeted defects resolved, no regressions in unchanged or changed frames, complete structurally valid pair, unchanged-cell pixel equality, reproducible assembly, verified lossless publication, independent exact-head artistic approval and no new runtime blocker. A single pilot can establish feasibility, not statistically prove superiority. Repeat on a second role with different equipment before making this the normal route; retain full-sheet fallback. If pilot fails, document failure and keep existing workflow.

## Implementation and rollout

1. Review this proposal and agree on the reference/anchor contract.
2. Implement assembler + regression tests in a tooling-only PR; reuse existing validation and publishing, with no asset changes.
3. Pilot action-specific regeneration on a coordinated, unresolved workstream. Keep the existing per-character PR and independent acceptance gate.
4. After pilot evidence and owner approval, update AGENTS.md to make the workflow default for new character work. Keep final A/B paths, manifest, publisher and runtime derivative contract intact. No mass regeneration.

This proposal changes no PNGs, GIFs, manifest fields, engine code, existing workflows or acceptance decisions. It does not claim independent visual review of current binaries, a completed pilot, measured cost improvement, or runtime compatibility beyond preserving the proposed existing delivery contract.
