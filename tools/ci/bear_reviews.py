"""Which bear experiments to review: folders with a review.sh. Prints a JSON list for the matrix of bear-review.yml.

Usage: python bear_reviews.py --experiment DIR      one folder, by hand
       python bear_reviews.py --base origin/main    those that the pull request changes
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path, PurePosixPath
from typing import Iterable

EXPERIMENTS, SCRIPT, MOST = PurePosixPath("games/arctic-leap/development/assets"), "review.sh", 4


def experiment(root: Path, path: str) -> str | None:
    """The nearest folder around a path that has a review.sh."""
    for folder in (PurePosixPath(path), *PurePosixPath(path).parents):
        if EXPERIMENTS not in folder.parents or ".." in folder.parts:
            continue
        script = root / folder / SCRIPT
        if script.is_file() and not script.is_symlink():
            return folder.as_posix()
    return None


def reviews(root: Path, changed: Iterable[str]) -> list[str]:
    return sorted({found for path in changed if (found := experiment(root, path))})


def changes(root: Path, base: str, head: str) -> list[str]:
    git = lambda *a: subprocess.run(["git", *a], cwd=root, stdout=subprocess.PIPE, check=True).stdout.decode("utf-8", "surrogateescape")
    start = git("merge-base", base, head).strip()
    # Without renames, a move shows the old path and the new one.
    return [p for p in git("diff", "--name-only", "--no-renames", "-z", start, head).split("\0") if p]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0], allow_abbrev=False)
    choice = parser.add_mutually_exclusive_group(required=True)
    choice.add_argument("--experiment")
    choice.add_argument("--base")
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[2])
    arguments = parser.parse_args(argv)
    if arguments.experiment:
        folder = arguments.experiment.strip("/")
        found = [folder] if experiment(arguments.root, folder) == folder else []
        if not found:
            print(f"{folder}: no folder with a {SCRIPT} below {EXPERIMENTS}/", file=sys.stderr)
            return 1
    else:
        found = reviews(arguments.root, changes(arguments.root, arguments.base, "HEAD"))
        if len(found) > MOST:
            print(f"{len(found)} experiments changed at once; at most {MOST} are reviewed. Start the others by hand.", file=sys.stderr)
            return 1
    print(json.dumps(found))
    return 0


if __name__ == "__main__":
    sys.exit(main())
