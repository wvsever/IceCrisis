"""Who imports what around arctic-engine/. Standard library only; files are read, never run.

Usage: python engine_imports.py boundary [--root DIR]    the engine imports only itself, three, and Node in server/
       python engine_imports.py consumers [--root DIR]   a game that imports the engine is tested when the engine changes

Exit status: 0 clean, 1 at least one problem. Finer rules, such as no three in the rules of a game, are tests of the engine.
"""

from __future__ import annotations

import argparse
import os
import re
import sys
from pathlib import Path
from typing import Iterator

ENGINE = "arctic-engine"
CODE = {".js", ".mjs", ".cjs", ".jsx", ".ts", ".mts", ".cts", ".tsx"}
SKIPPED = {"node_modules", "dist", "dist-development", "dist-staged", "test-results", "__pycache__"}
# Comments count too: a false alarm is reworded in a minute, a hidden import is not found.
# `from` and `import` without a call take no backticks, so "seen from `eye`" in a comment is not an import.
SPECIFIER = re.compile(
    r"""(?:(?:\bfrom|\bimport)\s*(?=['"])|(?:\b(?:import|require|import\.meta\.glob|new\s+URL)\s*(?:<[^>()]*>)?\s*\(\s*\[?|<reference\s+(?:path|types)=)\s*)(['"`])([^'"`\n]+)\1""")
NOT_A_MODULE = re.compile(r"^(?:https?|data|blob):")
TEST = re.compile(r"(?:^|/)(?:tests|e2e)/|\.(?:test|spec)\.[cm]?[jt]sx?$")
# Which workflows draw or test the code in a folder, by today's imports between games (docs/programme/inventory.md).
ON_FOOT, LEAP = ("games-on-foot",), ("arctic-leap-quick",)
CONSUMERS = {
    "ice-race": ("ice-race",) + ON_FOOT,
    "last-bear-standing": ON_FOOT, "arctic-rescue": ON_FOOT,
    "last-ice": ("last-ice",),
    "bear-left-rally": ("bear-left-rally",),
    "charge-rage": ("charge-rage",),
    "arctic-leap": LEAP,
}


def sources(folder: Path) -> Iterator[Path]:
    for where, directories, files in os.walk(folder):
        directories[:] = sorted(d for d in directories if d not in SKIPPED)
        yield from (Path(where) / f for f in sorted(files) if Path(f).suffix in CODE)


def specifiers(path: Path) -> Iterator[tuple[int, str]]:
    text = path.read_text(encoding="utf-8", errors="replace")
    for found in SPECIFIER.finditer(text):
        yield text.count("\n", 0, found.start()) + 1, found[2]


def inside(path: Path, specifier: str, folder: Path) -> bool:
    target = Path(os.path.normpath(path.parent / specifier.split("?")[0]))
    return target == folder or folder in target.parents


def check_boundary(root: Path) -> list[str]:
    engine, problems = root / ENGINE, []
    if not engine.is_dir():
        return [f"{ENGINE}/: no directory, nothing was checked"]
    for path in sources(engine):
        name = path.relative_to(engine).as_posix()
        tool = bool(TEST.search(name)) or "/" not in name  # tests and settings may use any package
        for line, specifier in specifiers(path):
            if NOT_A_MODULE.match(specifier):
                continue
            if specifier.startswith((".", "/")):
                allowed = inside(path, specifier, engine)
            else:
                allowed = tool or specifier == "three" or specifier.startswith("three/") \
                    or name.startswith("server/") and (specifier.startswith("node:") or specifier == "ws")
            if not allowed:
                problems.append(f"{ENGINE}/{name}:{line}: may not import {specifier}")
    return problems


def check_consumers(root: Path) -> list[str]:
    games, engine, problems = root / "games", root / ENGINE, []
    if not games.is_dir():
        return ["games/: no directory, nothing was checked"]
    for game in sorted(p for p in games.iterdir() if p.is_dir()):
        uses = next((f"{path.relative_to(root).as_posix()}:{line}" for path in sources(game) for line, specifier in specifiers(path)
                     if specifier.startswith(".") and inside(path, specifier, engine)), None)
        if not uses:
            continue
        for workflow in CONSUMERS.get(game.name, (game.name,)):  # a new game has a workflow with its own name
            file = root / ".github/workflows" / f"{workflow}.yml"
            if not file.is_file() or not re.search(rf"^\s*- '{ENGINE}/\*\*'\s*$", file.read_text(encoding="utf-8"), re.MULTILINE):
                problems.append(f"{uses}: imports the engine, but {workflow}.yml does not start for '{ENGINE}/**'")
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0], allow_abbrev=False)
    parser.add_argument("check", choices=("boundary", "consumers"))
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[2])
    arguments = parser.parse_args(argv)
    problems = {"boundary": check_boundary, "consumers": check_consumers}[arguments.check](arguments.root.resolve())
    print("\n".join(problems) or "ok")
    return int(bool(problems))


if __name__ == "__main__":
    sys.exit(main())
