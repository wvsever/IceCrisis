# Sampled catch eligibility review

Issue #95. This standalone, deterministic review consumes a previously generated v10 scene-review.json; it does not change rendering, gameplay, existing prescribed attachment controls, or release gates. The active producer render-profile work (#232) owns the renderer/preview integration boundary.

## Inputs and invocation

Obtain the exact-head scene report and its independently verified SHA-256 from the review artifact. An explicit JSON profile is required, with exactly four fields:

```json
{
  "version": 1,
  "landmarkMappingSHA256": "<exact report landmarkMappingSHA256>",
  "maxAnchorDistanceMetres": 0.25,
  "maxMouthSurfaceDistanceMetres": 0.15
}
```

The numbers are **illustrative review thresholds**, not calibrated gameplay values or defaults. Choose thresholds based on the exact mapped anatomy and intended capture geometry. Limits must be finite nonnegative numbers no larger than 5 m (resource/sanity bound); zero is allowed. The profile binds the complete revision/runtime-hash landmark mapping. A null mapping produces an unsupported result, never a successful decision.

```sh
python3 games/arctic-leap/factory/scene_catch.py \
  --report /path/to/scene-review.json \
  --report-sha256 <independently-verified-report-sha256> \
  --head <exact-scene-commit-sha> \
  --profile /path/to/catch-profile.json > /path/to/catch-review.json
```

The evaluator validates exact report bytes, head, v10 contract, asset identities, mapping digest, baseline schedule, original landmark witnesses and prescribed alternative evidence. It considers the three catch-stage baseline poses only. A candidate is eligible only when **both** the mouth-to-fish-anchor distance and mouth-to-fish-surface distance meet their explicit limits. It records each failed criterion and selects the earliest eligible sample; if none qualifies, no sample is selected. A prescribed attachment alternative never overrides an ineligible decision. Input report/profile byte budgets are 16 MiB/64 KiB. Output is canonical JSON with input digests, explicit thresholds, results and negative acceptance flags.

## Limits

This is evidence evaluation, not automatic gameplay catch or simulation. It does not determine contact between an open mouth and fish volume, evaluate orientation, estimate continuous motion, apply attachment, claim capture ownership or authenticate a reviewer. An observed eligible sample is not a guaranteed catch; lack of one does not prove no catch between samples. Mapped points and reviewer thresholds remain unverified. The exact head and report digest must come from an independently trusted artifact, not simply be copied from untrusted input. Unknown report versions fail closed; later profile/report changes require explicit compatibility review. Integration with the render pipeline can follow after the overlapping producer changes merge. No extra rendering or CI timeout changes.

The existing integrated scene QA runs the new CatchTests through test_scene_effects.py to avoid competing edits to the workflow and test_scene_sequence.py. Positive, negative, boundary, unmapped, stale-binding, tampered-evidence and missing-frame cases are covered.
