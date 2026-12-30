# tests

CI tools and cross-component checks, owned by AF-CI. Unit tests of a component live beside it in its own `tests/`. Fixtures are synthetic and created in temporary directories; no production assets.

| File | Role |
| --- | --- |
| release_guard.py | Fails if a game names, imports, links to or carries Factory content, if `development/` or `assets/` hold more than their README, if the registry holds PRD, or if `runtime/` uses a legacy WebGL API |
| check_captures.py | Verifies one `runtime/capture.mjs` output directory: PNG integrity and size, SHA-256, exact case list, backend, commit, errors |
| ci_report.py | `run` measures a command; `summary` merges measurements, asset sizes and capture counts into Markdown and JSON |
| test_*.py | Passing and failing cases for the three tools |

## Commands

Run from this directory with Python 3.11 or later. Only the standard library is needed.

```sh
python -m unittest
python release_guard.py
python check_captures.py DIR --commit SHA --cases fjord-overview:golden-hour,... --size 1920x1080
python ci_report.py run --log stages.jsonl --name build -- COMMAND...
python ci_report.py summary --title TITLE --log stages.jsonl --timings timings.json --assets geometry=DIR --captures DIR
```

`check_captures.py` refuses captures from a modified `runtime/` unless you pass `--allow-dirty`, which is for local use only.

## Workflows

| Workflow | Trigger | Jobs |
| --- | --- | --- |
| [arctic-factory.yml](../../.github/workflows/arctic-factory.yml) | Pull requests that change `arctic-factory/`, or manual | Contracts, scenes and guards; producer under Blender's Python with two identical fixture builds; runtime on software WebGPU with three fixture captures |
| [arctic-factory-visual.yml](../../.github/workflows/arctic-factory-visual.yml) | Manual only | Full landscape build, eight cameras per lighting profile, verified report |

Artifacts are kept for 14 days, also after a failure. The visual workflow is review evidence, not a required check.

## Limits

- The guard runs only when `arctic-factory/` changes. A pull request that changes only a game does not trigger it.
- The guard reads source text. It misses a path assembled at run time and a renamed binary without a Factory marker. Check a built package with `python -m af_contracts verify-package DIR --store STORE`.
- The guard forbids every reference from `games/` to `arctic-factory`, comments included. An approved game integration must change the guard in the same reviewed pull request.
- The evidence checker proves completeness and integrity, not where an image came from or how it looks. Receipts are not signed.
- Peak RSS covers the largest waited-for process. Chromium's GPU process is not included.
- Captures use a CPU software adapter and say nothing about hardware performance.

Follow [Factory instructions](../AGENTS.md) and [roadmap](../docs/roadmap.md).
