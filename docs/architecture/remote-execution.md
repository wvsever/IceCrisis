# Remote Execution Factory: integration

The [specification](../../remote-factory/README.md) stays as it is. This page says how the rest of the repository uses it. The work is in [AF-R05](../programme/statements/AF-R05.md).

## Today

The [gateway](../../remote-factory/docs/gateway.md) takes a request, starts the workflow and collects the receipt. `operations.json` knows three operations, each with a budget: `visual.capture` for Frost in Arctic Leap, `landscape.capture` for one view of an Arctic Factory landscape, and `games.capture` for one part of the [fixed views](../programme/baselines/README.md) of the original five games or the pickup of Charge Rage. Bear Left Rally and `AF-LANDSCAPE-002` are not yet allowlisted; the registry, not the number of games or landscapes, defines coverage. The other names are plans. [#876](https://github.com/wvsever/IceCrisis/issues/876) holds the evidence of real requests.

Agents that can push a branch or start a workflow already get pictures from the existing workflows. The gateway matters for agents that can only commit files through a connector. That is why it does not hold up anything else in this programme.

## Which document rules

The [trusted-writer decision](../../remote-factory/docs/intake-security-decision.md) and the root development-first policy rule for DEV. Records that still ask for owner activation or enforced path protection are older.

## Implemented and next steps

1. `visual.capture`: bounded Frost DEV capture.
2. `landscape.capture`: one Arctic Factory landscape view.
3. `games.capture`: fixed game views via the shared gateway; `visual.capture` remains the distinct Frost operation. Use the exact parameter names and activation in [operations.json](../../remote-factory/contracts/operations.json), not the earlier proposed unified operation.
4. Builds, tests, benchmarks and Blender renders remain planned unless enabled in that registry. Performance work must preserve original evidence, truthful backend reporting and bounded execution.

## Boundaries

- The Remote Factory carries requests, limits, receipts and evidence. What a good picture is, and which views count, belongs to the game or factory.
- Adapters import from a component only through a file that the component names as its public entrance. Today these are `polar_bear_stages.cjs` and `static-bear.mjs`. The first is in `3d-factory/` now.
- No second capture tool, no paid runner, no secrets, no release or promotion.
- REF artifact retention is governed by the operation registry and the receipt's actual expiry. The current registry sets `artifactDays` to 14; do not assume artifacts survive until retrieval. Evidence that must last is copied to the shared project files before that, with a manifest in Git ([decision 0006](decisions/0006-large-files-stay-out-of-git.md)). Records, and a few pictures that show the result, may be committed.
