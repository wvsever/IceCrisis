# 0007 Nothing is approved yet

**Context.** On 31 December 2026 the owner said: "No game has been released" and "nothing is approved. Nothing is released. So do the refactor." Older pages still name approved models, accepted files and a production stop, and agents stopped to ask because of them.

**Decision.** No model, picture, sound, module or game counts as approved or accepted. No work waits for an approval.

- **An agent may replace any 3D model, texture or picture that a game uses** in an ordinary pull request. It updates the hashes in the [register of shipped models](../../../games/arctic-leap/docs/owner-approved-models.md), and in the [release guard](../../../arctic-factory/tests/release_guard.py) if the file is listed there, in the same pull request.
- **The registers and hash checks stay.** They show which bytes a game uses and that nobody changed them by accident. They are no longer a permission.
- **DEV is the only stage in use.** TST is there for whoever finds it useful. PRD, leases, receipts and release authority sleep until the owner plans a release. Nothing depends on them.
- Where another page asks for the owner's approval of a file, model, stage or routine step, this decision goes before it.

**What still holds.**

- **Nothing that was made is thrown away.** Masters, revisions and evidence stay in Git or in the project files. A committed revision folder is never edited, because its name is the hash of its content; a change is a new revision.
- **A move still changes nothing else.** If a difference is wanted or cannot be avoided, say so in the pull request. Nobody has to sign it off.
- **No pictures from before are needed** (owner, the same day: "dont take before picture. Do the refactor"). Types, unit tests and one short start of each affected game are enough for a move. Look at what the game draws now, so that a black or broken picture is not merged.
- Release builds still refuse Arctic Factory content that is not listed, and DEV and TST revisions. Development builds use them freely.
- Licences and sources are recorded. The 2D artwork keeps its own rules and QA.

**Ask the owner only** before a public release or publication, a paid service, or destroying something that neither Git nor the project files keep.
