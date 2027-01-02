# tests

CI tools and cross-component checks, owned by AF-CI. Unit tests of a component live beside it in its own `tests/`. Fixtures are synthetic and created in temporary directories; no production assets.

| File | Role |
| --- | --- |
| release_guard.py | Fails if anything in `games/`, `arctic-engine/` or `3d-factory/` names, imports, links to or carries Factory content other than the pictures in its list `APPROVED` and the files in its list `LISTED`, if code there names a Factory tool, if `development/` or `assets/` hold more than their README, if the registry holds PRD, or if `runtime/` uses a legacy WebGL API |
| check_captures.py | Verifies one `runtime/capture.mjs` output directory: PNG integrity and size, SHA-256, exact case list, backend, commit, the package's producer commit, errors |
| ci_report.py | `run` measures a command; `summary` merges measurements, asset sizes and capture counts into Markdown and JSON |
| test_*.py | Passing and failing cases for the three tools |

## Commands

Run from this directory with Python 3.11 or later. Only the standard library is needed.

```sh
python -m unittest
python release_guard.py [--root DIR] [--store STORE] [--games-only] [--clean-checkout]
python check_captures.py DIR --commit SHA --cases fjord-overview:golden-hour,... --size 1920x1080
python ci_report.py run --log stages.jsonl --name build -- COMMAND...
python ci_report.py summary --title TITLE --log stages.jsonl --timings timings.json --assets geometry=DIR --captures DIR
```

`check_captures.py` refuses captures from a modified `runtime/`, and packages built from modified files or another commit. `--allow-dirty` and `--allow-dirty-package` lift these two rules for local use only.

`release_guard.py` skips the content of `node_modules`, `.git` and `__pycache__`, but never a link with such a name. `--clean-checkout` checks their content too. `--store` also compares every file in those three folders by SHA-256 with a store or package.

## Workflows

| Workflow | Trigger | Jobs |
| --- | --- | --- |
| [arctic-factory.yml](../../.github/workflows/arctic-factory.yml) | Pull requests that change `arctic-factory/`, or manual | Contracts, scenes and guards |
| [arctic-factory-producer.yml](../../.github/workflows/arctic-factory-producer.yml) | Pull requests that change what the producer reads, or manual | All producer tests under Blender's Python ([run_tests.py](../producer/run_tests.py)) and two identical fixture builds |
| [arctic-factory-runtime.yml](../../.github/workflows/arctic-factory-runtime.yml) | Pull requests that change the viewer or what it reads, or manual | Runtime on software WebGPU with fixture captures |
| [arctic-factory-release-guard.yml](../../.github/workflows/arctic-factory-release-guard.yml) | Pull requests that change `games/`, `arctic-engine/` or `3d-factory/`, or manual | The guard of the base branch reads these folders of the head; no code of the head runs. The base must already contain the guard |
| [arctic-factory-visual.yml](../../.github/workflows/arctic-factory-visual.yml) | Manual only | Full landscape build, comparison of its files with `games/`, eight cameras per lighting profile, verified report |

Artifacts are kept for 14 days, also after a failure. The visual workflow is review evidence, not a required check.

## Limits

- On pull requests the guard has no store, so it misses a texture copied under another name. The manual visual workflow compares with the full build; do the same locally with `--store`, or check a built package with `python -m af_contracts verify-package DIR --store STORE`.
- No check here detects a file that was re-encoded, resized or edited, base64 or compressed content, a path or ID assembled at run time, or text in Markdown. These need review.
- The guard forbids every reference from `games/`, `arctic-engine/` and `3d-factory/` to `arctic-factory`, except in Markdown, comments included. An approved game integration must change the guard in the same reviewed pull request.
- The evidence checker proves completeness and integrity, not where an image came from or how it looks. Receipts are not signed.
- Peak RSS covers the largest waited-for process. Chromium's GPU process is not included.
- Captures use a CPU software adapter and say nothing about hardware performance.

Follow [Factory instructions](../AGENTS.md) and [roadmap](../docs/roadmap.md).
