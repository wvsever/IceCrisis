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

## Done when

- A second asset has a DEV record and a TST nomination
- No third stage implementation exists

**Existing work.** Continues ENV-01 to ENV-03 and AF-ARCH.

**Others wait for this.** INT-01, later all makers of assets.

## How to work

- Merge your own pull request as soon as the code builds, the unit tests pass and each affected game starts, all in your own container. Do not wait for GitHub's checks, a review or an approval. If `main` breaks, fix it or revert.
- Small pull requests, started from the latest `main`. A few lines of description are enough.
- No pictures from before, no comparison sets, no reports. Look at the game when you changed what it draws.
- No large files or new `.blend` masters in Git: they go to the [project files](../../architecture/decisions/0006-large-files-stay-out-of-git.md).
- Keep the line "State" at the top of this page true. Leave the table of the [programme](../README.md) alone.
- Say plainly what does not work. Ask the owner only before a public release, a paid service, or destroying what is kept nowhere else.
