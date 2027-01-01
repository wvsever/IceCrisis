# AF-R05: Remote requests that really run

**State.** Merged. Three DEV operations are enabled in [operations.json](../../../remote-factory/contracts/operations.json): `visual.capture`, `landscape.capture` and `games.capture`. Real execution evidence is linked in [#876](https://github.com/wvsever/IceCrisis/issues/876); see the [programme](../README.md) for merged PRs. Further operations and performance improvements are separate work.

**Objective.** An agent that can only commit files gets original pictures back, first of Frost, then of any game.

**Why (original assignment).** The request workflow was disabled before AF-R05. This is historical context, not a current activation blocker.

## Before you start

- None. It can start at once.

Read:

- [Integration plan](../../architecture/remote-execution.md)
- `remote-factory/docs/intake-security-decision.md`, `implementation-plan.md`, `acceptance-criteria.md`

## Boundaries

Yours:

- `remote-factory/`
- `.github/workflows/remote-factory-*.yml`, `ref-*.yml`

Not yours:

- What a capture shows: AE-10 and the VPT work
- The production rules
- The place of the stage resolver: use its forwarding file

## Deliverables

1. Bring `operations.json`, `gateway.py` and the old notes in line with the trusted-writer decision.
2. Set budgets for time, number and size. Update the pinned Frost revision from `51af657a…` to the current one.
3. Remove `if: ${{ false }}` in a reviewed pull request after the focused tests pass, and make one real request through the connector.
4. Second adapter: a fixed view of an Arctic Factory landscape.
5. Pictures come back as artifacts with their end date in the receipt, not as commits. What must last goes to the project files with a manifest ([decision 0006](../../architecture/decisions/0006-large-files-stay-out-of-git.md)).
6. Implemented as `games.capture` for fixed views, separately from the Frost-specific `visual.capture`; see the live registry.

## Done when

- One real request with run, receipt and pictures is linked in [#876](https://github.com/wvsever/IceCrisis/issues/876)
- A second component uses the same route

**Existing work.** Continues REF-01 to REF-08 under their numbers; [#876](https://github.com/wvsever/IceCrisis/issues/876) is scored again against the present criteria.

**Others wait for this.** No outstanding activation dependency for the three enabled operations.

## How to work

- Merge your own pull request as soon as the code builds, the unit tests pass and each affected game starts, all in your own container. Do not wait for GitHub's checks, a review or an approval. If `main` breaks, fix it or revert.
- Small pull requests, started from the latest `main`. A few lines of description are enough.
- No pictures from before, no comparison sets, no reports. Look at the game when you changed what it draws.
- No large files or new `.blend` masters in Git: they go to the [project files](../../architecture/decisions/0006-large-files-stay-out-of-git.md).
- Keep the line "State" at the top of this page true. Leave the table of the [programme](../README.md) alone.
- Say plainly what does not work. Ask the owner only before a public release, a paid service, or destroying what is kept nowhere else.
