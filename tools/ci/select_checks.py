"""Turns the changed files of a pull request into the checks it needs, by the map in checks.json.

Usage: python select_checks.py select --base origin/main                      names of the checks, with a reason for each
       python select_checks.py select --base COMMIT --daily --json           the full suites on main that COMMIT has not passed
       python select_checks.py compare --base origin/main --started FILE      against the workflows that started, one name per line

A check is needed when a changed file is its own, or is used by its code: relative imports are followed from the folders
in "imports", through other games and the engine. An unknown path needs every check. Exit status of compare: always 0
unless it cannot be done, because the workflows still decide for themselves.
"""

from __future__ import annotations

import argparse
import functools
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Iterable

from engine_imports import CODE, sources, specifiers

MAP = Path(__file__).with_name("checks.json")
ENDINGS = ("", ".ts", ".tsx", ".mts", ".js", ".mjs", ".cjs", "/index.ts", "/index.js")
Change = Iterable[str]


@functools.lru_cache(None)
def pattern(glob: str) -> re.Pattern[str]:
    """As GitHub reads path filters: `*` stays inside a folder, `**` does not."""
    out, n = "", 0
    while n < len(glob):
        if glob.startswith("**/", n):
            out, n = out + "(?:.*/)?", n + 3
        elif glob.startswith("**", n):
            out, n = out + ".*", n + 2
        elif glob[n] == "*":
            out, n = out + "[^/]*", n + 1
        else:
            out, n = out + re.escape(glob[n]), n + 1
    return re.compile(out + r"\Z", re.DOTALL)


def matches(path: str, globs: Iterable[str]) -> bool:
    found = False
    for glob in globs:
        if pattern(glob.removeprefix("!")).match(path):
            found = not glob.startswith("!")
    return found


def used(root: Path, folders: Iterable[str]) -> tuple[set[str], set[str]]:
    """Files that the code in these folders reaches, and folders it reads with a glob. A file that is missing now counts too."""
    files: set[str] = set()
    reads: set[str] = set()
    waiting = [path for folder in folders for path in sources(root / folder)]
    seen = set(waiting)
    while waiting:
        path = waiting.pop()
        for _, specifier in specifiers(path):
            if not specifier.startswith("."):
                continue
            target = Path(os.path.normpath(path.parent / specifier.split("?")[0]))
            if root not in target.parents:
                continue
            name = target.relative_to(root).as_posix()
            if "*" in name or "${" in name:
                reads.add(re.split(r"[^/]*(?:\*|\$\{)", name)[0])
                continue
            choices = [target.with_name(target.name + ending) if not ending.startswith("/") else target / ending[1:] for ending in ENDINGS]
            real = next((c for c in choices if c.is_file()), None)
            files |= {c.relative_to(root).as_posix() for c in ([real] if real else choices)}
            if real and real.suffix in CODE and real not in seen:
                seen.add(real)
                waiting.append(real)
    return files, {r for r in reads if r}


def select(root: Path, changed: Change, plan: dict | None = None, daily: bool = False) -> dict[str, str]:
    """Name of each needed check with the first path that asks for it."""
    plan = plan or json.loads(MAP.read_text(encoding="utf-8"))
    changed, every, needed = sorted(set(changed)), plan["checks"], {}
    checks = {name: check for name, check in every.items() if (check.get("daily") or check.get("both") if daily else not check.get("daily"))}
    reached: dict[str, bool] = dict.fromkeys(changed, False)
    for name, check in every.items():
        files, folders = used(root, check["imports"]) if "imports" in check else (set(), set())
        for path in changed:
            if matches(path, check["paths"]) or path in files or path.startswith(tuple(folders)):
                if name in checks:
                    needed.setdefault(name, path)
                # A check for every path says nothing about whether a path is known.
                reached[path] |= check["paths"] != ["**"]
    for path in changed:
        if not reached[path] and not matches(path, plan["known"]):
            for name in checks:
                needed.setdefault(name, f"{path} (unknown path)")
    return needed


def changes(root: Path, base: str, head: str) -> list[str]:
    git = lambda *a: subprocess.run(["git", *a], cwd=root, stdout=subprocess.PIPE, check=True).stdout.decode("utf-8", "surrogateescape")
    start = git("merge-base", base, head).strip()
    # Without renames, a move shows the old path and the new one.
    return [p for p in git("diff", "--name-only", "--no-renames", "-z", start, head).split("\0") if p]


def compare(needed: dict[str, str], started: Iterable[str], known: Iterable[str]) -> str:
    started = set(started) & set(known)
    lines = [f"{len(needed)} checks needed, {len(started)} started, {len(started & set(needed))} the same.", ""]
    lines += [f"- **{name}** is needed, but did not start: {why}" for name, why in needed.items() if name not in started]
    lines += [f"- {name} started, but is not needed" for name in sorted(started - set(needed))]
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0], allow_abbrev=False)
    parser.add_argument("action", choices=("select", "compare"))
    parser.add_argument("--base", required=True)
    parser.add_argument("--head", default="HEAD")
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument("--started", type=Path)
    parser.add_argument("--daily", action="store_true")
    parser.add_argument("--json", action="store_true")
    arguments = parser.parse_args(argv)
    root = arguments.root.resolve()
    needed = select(root, changes(root, arguments.base, arguments.head), daily=arguments.daily)
    if arguments.action == "select":
        print(json.dumps(list(needed)) if arguments.json else "\n".join(f"{name}: {why}" for name, why in needed.items()))
    else:
        print(compare(needed, arguments.started.read_text().split(), json.loads(MAP.read_text())["checks"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
