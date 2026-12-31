# AF-R04: The lifecycle for more than one bear

**State.** Done in [#980](https://github.com/wvsever/IceCrisis/pull/980): one contract for models and engine modules; the fish and `arctic-engine/core` are nominated for TST.

**Objective.** DEV and TST work in the same way for any asset and for engine modules, with one contract and the old records intact.

**Why.** There are two working implementations of stages, one for the bear and one for the Arctic Factory, and policy without records for everything else.

## Before you start

- [AF-R01](AF-R01.md) and the index of [AF-R03](AF-R03.md).

Read:

- [Lifecycle](../../architecture/lifecycle.md)
- `games/arctic-leap/docs/polar-bear-lifecycle.md`
- `arctic-factory/docs/lifecycle.md`, `contracts/INTERFACES.md`

## Boundaries

Yours:

- `arctic-factory/contracts/af_contracts/` for stages and kinds, together with its owner
- `polar_bear_stages.cjs` after its move
- `3d-factory/development/`

Not yours:

- Records that exist. They are read, never rewritten
- Production authority and promotion. PRD keeps refusing
- A registry entry for things nobody is about to review

## Deliverables

1. The resolver accepts new revisions below `3d-factory/development/assets/<id>/` beside the old place, for any ID of the catalogue.
2. A new revision may have its master outside Git: the resolver reads the manifest of [decision 0006](../../architecture/decisions/0006-large-files-stay-out-of-git.md), checks what is in Git, and reports the master as "not checked here" when it cannot open it.
3. An adapter shows the bear's records through the common contract.
4. Kinds for characters and for engine modules in `af_contracts`. Others when needed.
5. One real nomination to TST: an asset such as the fish, with its checks and a review by another agent, named as working under the same account.
6. One engine module as a second kind.

## Verification

- Frost gives the same revision and bytes through the old and new way
- Tests for wrong hash, missing or revoked dependency, mixed stages and a path outside the allowed folders
- Release builds still refuse DEV and TST

## Done when

- A second asset has a DEV record and a TST nomination
- No third stage implementation exists

**Existing work.** Continues ENV-01 to ENV-03 and AF-ARCH.

**Others wait for this.** INT-01, later all makers of assets.

## How to work

- Start from the latest `main`. Look at open pull requests and at the [programme](../README.md) for work on the same files. Read the root [AGENTS.md](../../../AGENTS.md) and those of the folders you change.
- One purpose for each pull request. A move and an improvement never share one. Behaviour, look, identifiers and frozen records stay as they are unless this page says otherwise.
- Nothing waits for an approval ([decision 0007](../../architecture/decisions/0007-nothing-is-approved-yet.md)). Ask the owner only before a public release, a paid service, or destroying what neither Git nor the project files keep.
- No large files, new `.blend` masters or capture sets in Git: they go to the project files, with a [manifest](../../architecture/decisions/0006-large-files-stay-out-of-git.md).
- Say what you ran, on which commit and backend, and what you did not check. Software drawing is no evidence for speed.
- Keep the line "State" at the top of this page true, in the same pull request as the work. Leave the table of the [programme](../README.md) alone. Update a [register](../registers.md) only when a line there became wrong.
