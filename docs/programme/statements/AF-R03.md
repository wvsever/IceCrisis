# AF-R03: One catalogue for all assets

**State.** Steps 1 to 4 merged, [the catalogue](../../../tools/assets/README.md): all five games build with checked models at an exact revision. The files stay in Arctic Leap's folder, because the stage records name them there. That game keeps its own loader, as AE-09 decided.

**Objective.** Anyone can ask which assets exist, who makes them, at which revision and stage, and which games use them. Builds use the same answer.

**Why.** Four inventories exist, and every entry in the Arctic Factory catalogue says "planned", also those with a working producer. Three games name a path inside Arctic Leap to get the bear. Includes what is left of AF-R02.

## Before you start

- REFAC-00 for the ownership table. The index can start at once.
- [AF-R01](AF-R01.md) step 4 before step 3 below.

Read:

- [Factories](../../architecture/factories.md)
- `3d-factory/manifest.json`, `docs/owner-approved-models.md`
- `arctic-factory/contracts/`
- `games/last-ice/public/CREDITS.md`

## Boundaries

Yours:

- The catalogue and its reader, in `tools/assets/`: neutral ground, because both factories and all games use it
- Status fields of `arctic-factory/contracts/catalogue.json`
- The part of the Vite plugin that finds model files, after AE-09 has made it one plugin

Not yours:

- Identifiers, revisions and hashes that exist
- Moving or copying binaries
- Stage rules ([AF-R04](AF-R04.md))

## Deliverables

- **Step 1:** an index that is built from the existing inventories and never replaces them: ID, maker, kind, revision, stage, files with hashes, licence, format of the levels of detail, consumers. A test fails when the index and its sources disagree.
- **Step 2:** correct the states of the Arctic Factory catalogue. Add the CC0 assets of Last Ice. List the 2D pack as a family with its own rules, with a pointer and nothing more.
- **Step 3:** the build of a game asks for an ID and revision and gets checked files. One game for each pull request, agreed with the owner of its GM workstream. The bytes stay the same.
- **Step 4:** dependencies: which revision needs which other one, and a warning when a used one is missing or revoked.

## Done when

- No game names `games/arctic-leap/game/public/models/` any more
- No two makers claim the same kind of asset

**Existing work.** Contains AF-R02. Its ownership table is already written in REFAC-00.

**Others wait for this.** AF-R04, all GM workstreams.

## How to work

- Merge your own pull request as soon as the code builds, the unit tests pass and each affected game starts, all in your own container. Do not wait for GitHub's checks, a review or an approval. If `main` breaks, fix it or revert.
- Small pull requests, started from the latest `main`. A few lines of description are enough.
- No pictures from before, no comparison sets, no reports. Look at the game when you changed what it draws.
- No large files or new `.blend` masters in Git: they go to the [project files](../../architecture/decisions/0006-large-files-stay-out-of-git.md).
- Keep the line "State" at the top of this page true. Leave the table of the [programme](../README.md) alone.
- Say plainly what does not work. Ask the owner only before a public release, a paid service, or destroying what is kept nowhere else.
