# Deterministic character assembler — pilot instructions

Implements the assembly stage of [PR #35](https://github.com/wvsever/IceCrisis/pull/35). This is an opt-in tool; it does not change default generation policy, approve art, publish files or modify the engine.

## Inputs

Use a private working directory outside the repository. Prepare actual single-frame RGBA PNGs with transparent margins at the intended common character scale. The assembler deliberately performs **no resizing, cropping, mirroring, alpha cleanup or pose generation**. If generated art needs scale normalization or isolation, perform and review that upstream and document it in scale_note. Use a single approved character reference for every group. A full generation requires all sixteen manifest frames; a repair requires both exact baseline sheets and only the intentionally replaced frame(s). For a repair, A/B cell geometry is taken from each baseline (including uneven grid boundaries), and every untouched decoded RGBA cell is preserved exactly.

Example plan.json for a targeted diving repair (replace all angle-bracket placeholders with actual values):

```json
{
  "role": "auditor",
  "base_commit": "<40 lowercase hex digits>",
  "manifest_sha256": "<sha256 of exact repository manifest.json>",
  "reference": {
    "path": "reference.png",
    "sha256": "<sha256>",
    "approval": "<owner approval evidence URL or identifier>"
  },
  "scale_note": "Native prepared pixels; match the reviewed baseline scale. Record any upstream normalization here.",
  "baseline": {
    "a": {"path": "auditor-a.png", "sha256": "<sha256>"},
    "b": {"path": "auditor-b.png", "sha256": "<sha256>"}
  },
  "cell_size": null,
  "frames": {
    "dive": {
      "path": "dive.png",
      "sha256": "<sha256>",
      "offset": [40, 35],
      "anchors": {"body_center": [170, 140], "pivot": [175, 90]}
    }
  }
}
```

The example is illustrative, not a real auditor repair or measured placement. Coordinates are integer pixels: source origin top-left, offset is the source canvas top-left within the destination cell. All source pixels must fit, including transparent padding. Anchors are supplied by the artwork agent, not inferred from bounds. Standing frames require body_center and foot_contact; jump requires body_center and standing_reference; swim requires body_center and waterline; sink/dive require body_center and pivot. Points must lie inside the source canvas. Record anchor semantics consistently with the role reference. Unchanged baseline anchor metadata is unknown to this tool and remains null; retain any existing independent evidence separately. For new art set baseline to null, cell_size to a common [width,height] meeting manifest dimensions, and provide every canonical frame. All source paths are workspace-relative regular files; do not use symlinks.

```sh
python -m pip install -r requirements.txt
python tools/assemble_character.py --plan /tmp/pilot/plan.json --out /tmp/assembled --dry-run
python tools/assemble_character.py --plan /tmp/pilot/plan.json --out /tmp/assembled
```

The output parent must exist and resolve to itself; output directory must not exist and must be outside this repository. Dry-run validates and encodes in temporary storage but creates no output directory. Successful assembly publishes a complete local directory containing the canonical role A/B filenames and assembly.json. The latter records declared source reference and revision, verified input/manifest hashes, local and packed anchors, affected action groups, per-cell hashes, actual output dimensions, SHA-256 and expected Git blob SHA-1. Confirm the latter against GitHub after publication. Encoded repeatability is scoped to the same Pillow/codec environment; decoded equality is checked on readback. The existing requirements allow a range of Pillow versions; record the exact environment and do not assume cross-version encoded equality.

## Review and publication

The tool rejects source clipping, inadequate clear margins, duplicate sources and visible duplicate poses, invalid files, unexpected keys, and canonical structural failures. It does **not** determine identity approval, anatomical correctness, semantic correctness of supplied anchors, halos, detached foreground components or whether body translucency is intentional. A human must assess these using exact-pair Artwork QA, light/dark/water composites, and complete loops. The base revision and approval reference are declarations; verify them against GitHub/owner evidence before publication. No existing validation or transfer gate is weakened.

For an accepted pilot candidate, use the existing scoped binary publisher and exact-head Artwork QA as documented in AGENTS.md. Commit the receipt only in the permitted role validation directory. Use the existing role PR after coordinating with its agent; do not create a competing character branch. An action-group replacement requires fresh review of its entire sequence and the complete pair, even if other pixels remain unchanged. Independent artistic and runtime acceptance are separate gates.

## Pilot sequence

1. Confirm a consenting role owner and pin their exact baseline and approved reference.
2. Select one deficient sequence (walking or swimming), prepare related frames at common scale, and assemble against the baseline. Do not regenerate unaffected frames.
3. Confirm unchanged-cell digests, lossless publication and canonical QA; compare old/new exact-pair animation previews and record attempts, active work, bytes and acceptance as defined in the proposal.
4. Repeat on a second role with different equipment before making this the normal generation route. No automatic promotion.

The existing Artwork QA workflow discovers test_assemble_character.py alongside the other tests. The synthetic regression fixtures exercise packing only, not artistic quality.
