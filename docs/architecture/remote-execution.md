# Remote Execution Factory: integration plan

The [specification](../../remote-factory/README.md) stays as it is. This page says how the rest of the repository uses it. The work is in [AF-R05](../programme/statements/AF-R05.md).

## Today

Schemas, routing, checks, ledger, evidence client and a capture adapter for Arctic Leap exist and have tests. The request workflow is switched off with `if: ${{ false }}` and has never run. `operations.json` knows one operation, `visual.capture`, without budgets. The other ten names are plans.

Agents that can push a branch or start a workflow already get pictures from the existing workflows. The gateway matters for agents that can only commit files through a connector. That is why it does not hold up anything else in this programme.

## Which document rules

The [trusted-writer decision](../../remote-factory/docs/intake-security-decision.md) and the root development-first policy rule for DEV. Text in `operations.json`, `gateway.py`, `ref-02-dispatch-transport.md` and `scheduler/README.md` that still asks for owner activation or enforced path protection is older. AF-R05 changes the code; the documents carry a note since REFAC-00.

## Steps

1. **One real request.** Enable `visual.capture` for Frost with fixed budgets. Done when a request made through the connector returns original pictures with a receipt.
2. **A second adapter**, a fixed view of an Arctic Factory landscape, to show that the protocol is not tied to Arctic Leap.
3. **One operation for all games.** When AE-10 has its shared capture core, `visual.capture` takes the game as a parameter and the adapters shrink to a list of views.
4. Builds, tests and Blender renders follow when somebody needs them.

## Boundaries

- The Remote Factory carries requests, limits, receipts and evidence. What a good picture is, and which views count, belongs to the game or factory.
- Adapters import from a component only through a file that the component names as its public entrance. Today these are `polar_bear_stages.cjs` and `static-bear.mjs`; [the extraction plan](../../3d-factory/docs/extraction-plan.md) keeps their paths working.
- No second capture tool, no paid runner, no secrets, no release or promotion.
- Artifacts expire after 7 to 30 days. Evidence that must last is copied to the shared project files before that, with a manifest in Git ([decision 0006](decisions/0006-large-files-stay-out-of-git.md)). Records, and a few pictures that show the result, may be committed.
