# AF-R05: Remote requests that really run

**State.** In progress: gateway switched on, with a second route, in [#962](https://github.com/wvsever/IceCrisis/pull/962); the first real request is open.

**Objective.** An agent that can only commit files gets original pictures back, first of Frost, then of any game.

**Why.** The parts exist and are tested, but the request workflow has never run. It is switched off in the workflow, and its registry still asks for an approval that the owner's policy has replaced.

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
6. Later: one capture operation for all games on the core of AE-10.

## Verification

- Refusal of a fork, an unknown sender, a malformed request, a repeated request and one over budget
- The receipt names commit, backend, model revision, and the hash of each picture
- Open the original pictures

## Done when

- One real request with run, receipt and pictures is linked in [#876](https://github.com/wvsever/IceCrisis/issues/876)
- A second component uses the same route

**Existing work.** Continues REF-01 to REF-08 under their numbers; [#876](https://github.com/wvsever/IceCrisis/issues/876) is scored again against the present criteria.

**Others wait for this.** All agents that work through a connector.

## How to work

- Start from the latest `main`. Look at open pull requests and at the [programme](../README.md) for work on the same files. Read the root [AGENTS.md](../../../AGENTS.md) and those of the folders you change.
- One purpose for each pull request. A move and an improvement never share one. Behaviour, look, identifiers and frozen records stay as they are unless this page says otherwise.
- Nothing waits for an approval ([decision 0007](../../architecture/decisions/0007-nothing-is-approved-yet.md)). Ask the owner only before a public release, a paid service, or destroying what neither Git nor the project files keep.
- No large files, new `.blend` masters or capture sets in Git: they go to the project files, with a [manifest](../../architecture/decisions/0006-large-files-stay-out-of-git.md).
- Say what you ran, on which commit and backend, and what you did not check. Software drawing is no evidence for speed.
- Keep the line "State" at the top of this page true, in the same pull request as the work. Leave the table of the [programme](../README.md) alone. Update a [register](../registers.md) only when a line there became wrong.
