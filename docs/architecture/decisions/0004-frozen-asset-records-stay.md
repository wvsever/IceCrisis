# 0004 Frozen asset records keep their paths

**Context.** Stage records of the bear name a commit, a path and a SHA-256 for each file. `games/arctic-leap/factory/polar_bear_stages.cjs` checks the bytes at that commit. Editable masters, evidence and hashes refer to each other by these paths.

**Decision.** The factory's **code** moves to `3d-factory/`. Existing revisions, masters, evidence and the registered runtime models stay where they are, byte for byte. New revisions are written below `3d-factory/` once its catalogue can find both places; their masters stay out of Git ([0006](0006-large-files-stay-out-of-git.md)). No identifier changes: the adult bear keeps the ID `polar-bear-cub`.

**Why not move all of it.** Git would keep the bytes, but dozens of review workflows, records and documents name the old paths. Rewriting a record changes its revision, and a changed revision is a new asset that nobody has looked at.

**Consequences.** Two asset roots exist for a while, and the catalogue (AF-R03) hides that from consumers. Moving the old revisions later is possible, as a separate decision, when no open record or workflow names them.
