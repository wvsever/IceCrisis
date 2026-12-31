"""Where the repository and this factory are. The only place that knows it.

The stage resolver does not use this file at import, so that games can load it alone.
"""
from pathlib import Path

FACTORY = Path(__file__).resolve().parent


def repository_root(start=FACTORY):
    # A linked worktree has a .git file, a clone a .git folder.
    for folder in (start, *start.parents):
        if (folder / ".git").exists():
            return folder
    raise RuntimeError("The 3D Factory needs a Git checkout of the repository around it")


ROOT = repository_root()
# As Git names it, for checks of a clean checkout and for reading at a commit.
FACTORY_PATH = FACTORY.relative_to(ROOT).as_posix()
# Candidates, revisions and evidence stay here, wherever the code lives (decision 0004).
ASSETS = ROOT / "games/arctic-leap"
