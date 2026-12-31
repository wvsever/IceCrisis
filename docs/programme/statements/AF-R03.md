# AF-R03: One catalogue for all assets

**State.** Steps 1 and 2 merged, [the index](../../../tools/assets/README.md); step 3 waits for AE-09.

**Objective.** Anyone can ask which assets exist, who makes them, at which revision and stage, and which games use them. Builds use the same answer.

**Why.** Four inventories exist, and every entry in the Arctic Factory catalogue says "planned", also those with a working producer. Three games name a path inside Arctic Leap to get the bear. Includes what is left of AF-R02.

## Before you start

- REFAC-00 for the ownership table. The index can start at once.
- [AF-R01](AF-R01.md) step 4 before step 3 below.

Read:

- [Factories](../../architecture/factories.md)
- `games/arctic-leap/factory/manifest.json`, `docs/owner-approved-models.md`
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

## Verification

- Hashes of all model files in the five builds agree with the index
- A build with a changed byte stops with a clear message
- `owner-approved-models.md` and the index agree

## Done when

- No game names `games/arctic-leap/game/public/models/` any more
- No two makers claim the same kind of asset

**Existing work.** Contains AF-R02. Its ownership table is already written in REFAC-00.

**Others wait for this.** AF-R04, all GM workstreams.

## How to work

- Start from the latest `main`. Look at open pull requests and at the [programme](../README.md) for work on the same files. Read the root [AGENTS.md](../../../AGENTS.md) and those of the folders you change.
- One purpose for each pull request. A move and an improvement never share one. Behaviour, look, identifiers and frozen records stay as they are unless this page says otherwise.
- Nothing waits for an approval ([decision 0007](../../architecture/decisions/0007-nothing-is-approved-yet.md)). Ask the owner only before a public release, a paid service, or destroying what neither Git nor the project files keep.
- No large files, new `.blend` masters or capture sets in Git: they go to the project files, with a [manifest](../../architecture/decisions/0006-large-files-stay-out-of-git.md).
- Say what you ran, on which commit and backend, and what you did not check. Software drawing is no evidence for speed.
- Keep the line "State" at the top of this page true, in the same pull request as the work. Leave the table of the [programme](../README.md) alone. Update a [register](../registers.md) only when a line there became wrong.
