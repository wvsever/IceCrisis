# 0006 Large files stay out of Git

**Context.** On 31 December 2026 the owner decided: do not store large files in Git. Every clone, checkout and CI job pays for a large file, and Git keeps it forever, also after it is deleted.

**Decision.** New large files go to the shared files of the project (`/mnt/project-files/` in a project thread). Git gets a small manifest in their place.

- **Large** is a file over 10 MiB, or files that together add more than 25 MiB to one pull request.
- **At any size**, new editable 3D masters (`.blend`), archives and full sets of captures go to the project files too. A few pictures that show a result may be committed.
- **Files that a game or a hosted build loads** stay in Git while they are below the limit, because GitHub workflows cannot read the project files. Above the limit: make the file smaller, or ask the owner. Do not split a file to get below it.

The owner made the rule. The two limits and the lines about masters and loaded files were proposed in REFAC-00 and accepted when the owner merged it. The largest runtime model today, the bear, is 6 MB; its master is 18 MB.

**The manifest** is a `manifest.json` where the file would have been, such as `3d-factory/development/assets/<id>/<revision>/manifest.json`. For each file it gives the path below the project files, size in bytes, SHA-256, and origin: source commit or run, tool version, licence, date, and the revision it belongs to. Whoever uses the file compares size and SHA-256 first. A stored file is never overwritten; a new version gets a new folder.

**What stays as it is.** Large files that are already in Git stay there, byte for byte, and may move with a rename. History is not rewritten. The 2D artwork keeps its structure; the limits hold for its new files.

**Consequences.**

- Workflows, and agents outside the project, cannot open these files. A check that needs a master runs in a project thread, and its record says so. An agent without access leaves the file as a workflow artifact, gives its end date in the pull request, and asks for it to be copied.
- The project files are the only copy of some originals. Nobody deletes or replaces them without asking the owner.
- CI-01 adds a check that refuses new files over the limit.
