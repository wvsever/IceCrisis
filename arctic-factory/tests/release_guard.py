"""Release leak guard for the repository tree. Standard library only.

Usage: python release_guard.py [--root DIR] [--store DIR] [--games-only] [--clean-checkout]

The tree at --root is only read, never imported or run, so a trusted copy of this file can check an untrusted tree.
Exit status: 0 clean, 1 at least one problem.

The built-package counterpart is `python -m af_contracts verify-package DIR`.
"""

from __future__ import annotations

import argparse
import hashlib
import os
import re
import sys
from pathlib import Path
from typing import Any, Iterator, Mapping

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "contracts"))

from af_contracts import canonical  # noqa: E402
from af_contracts.development import verify_development_build  # noqa: E402
from af_contracts.errors import ContractError  # noqa: E402
from af_contracts.package import find_marker, store_hashes  # noqa: E402
from af_contracts.stages import check_registry  # noqa: E402

INSTALLED = frozenset({"node_modules", ".git", "__pycache__"})  # not part of a commit
CODE = {".js", ".mjs", ".cjs", ".jsx", ".ts", ".mts", ".cts", ".tsx", ".html", ".css"}
FACTORY_REFERENCE = re.compile(rb"arctic[-_]factory", re.IGNORECASE)
# '../../**' or publicDir: '../..' would pull the Factory in without naming it.
CLIMBING_GLOB = re.compile(r"""['"`]((?:\.\./)+[^'"`*\n]*)\*""")
PUBLIC_DIRECTORY = re.compile(r"""\bpublicDir\s*:\s*['"`]([^'"`\n]+)['"`]""")
# Pictures made by runtime/panorama.mjs that the owner allows in a game. Exactly these bytes, at exactly these places.
# The decision is recorded in games/arctic-leap/docs/owner-approved-models.md. Only the owner may add to this list.
BACKDROPS = "games/arctic-leap/game/public/backdrops/"
BUILT = re.compile(r"^games/arctic-leap/game/(?:dist|dist-staged/(?:dev|tst))/backdrops/")  # builds of that game, never committed
APPROVED = {
    BACKDROPS + "fjord-daylight.webp": "72c71ada48eb67c82d27d95bf5faee9df269faddca40b5ab4397014de60c8ef2",
    BACKDROPS + "fjord-overcast.webp": "e8e46b20acf81f6a2ceef225f6b7ddc16f2134db606dd513258e1695ad9f1b92",
    BACKDROPS + "fjord-golden-hour.webp": "48305874c1d15104281abe13955784ceee64ef78a29f9a3157231effdc42ba59",
    BACKDROPS + "fjord-aurora.webp": "deaa16d907c94b8585bb25c2aa23e3124fa587d3b4fa39c09cdedc8a51ccf5b5",
    BACKDROPS + "fjord-land.png": "0ca62a1cbedead12c30078a4a7a33ff9c8860916cd1ecce86fd5213943a8f5f7",
}
# Folders whose code games import, so what is in them reaches a game. They have no development builds and no approved pictures.
SHARED = ("arctic-engine", "3d-factory")
# Local development builds of a game: they may hold DEV content, but only as they list it, and they are never committed.
DEVELOPMENT = "dist-development"
LEGACY_WEBGL = re.compile(
    r"\bWebGL1?Renderer\b|\bWebGL(?:Cube|3D|Array)?RenderTarget\b|\b(?:Raw)?ShaderMaterial\b|\bonBeforeCompile\b"
    r"|\bShaderChunk\b|\bEffectComposer\b|\bgetContext\(\s*['\"`](?:experimental-)?webgl"
    r"|(?:from|import|import\()\s*['\"]three['\"]"
)


def unreadable(error: OSError) -> None:
    raise error


def walk(root: Path, skipped: frozenset[str] = INSTALLED) -> Iterator[Path]:
    """Every file and every symbolic link below root; links are never followed, whatever their name."""
    for folder, directories, files in os.walk(root, onerror=unreadable):
        links = [d for d in directories if (Path(folder) / d).is_symlink()]
        directories[:] = sorted(d for d in directories if d not in skipped)
        for name in sorted(files + links):
            yield Path(folder) / name


def reaches(target: Path, factory: Path) -> bool:
    """True if target lies inside the Factory or contains it."""
    target = Path(os.path.normpath(target))
    return target == factory or factory in target.parents or target in factory.parents


def check_games(root: Path, known: Mapping[str, str] | None = None, skipped: frozenset[str] = INSTALLED) -> list[str]:
    """Nothing in games/ or SHARED may name, import, link to or carry Arctic Factory content, except the files in APPROVED.

    A development build in games/<game>/dist-development/ is checked by its own rules, and refused in a clean checkout.
    `known` maps the SHA-256 of Factory files to their names. Markdown is not packaged, so only its bytes are compared.
    """
    problems, factory, games = [], root / "arctic-factory", root / "games"
    if games.is_symlink() or not games.is_dir():
        return ["games/: no directory, nothing was checked"]
    scanned = {entry.name: 0 for entry in sorted(games.iterdir()) if entry.is_dir() and not entry.is_symlink()}
    if not scanned:
        problems.append("games/: no game package found, nothing was checked")
    builds: set[str] = set()
    trees = [games]
    for shared in (root / name for name in SHARED):
        if shared.is_symlink() or shared.exists() and not shared.is_dir():
            problems.append(f"{shared.name}: not a directory, nothing was checked")
        elif shared.is_dir():  # a branch may be older than the folder
            trees.append(shared)
    for path in (path for tree in trees for path in walk(tree, skipped)):
        name, in_game = path.relative_to(root).as_posix(), games in path.parents
        relative = path.relative_to(games if in_game else root)
        if in_game and len(relative.parts) > 2 and relative.parts[1] == DEVELOPMENT:
            builds.add(relative.parts[0])
            continue
        if path.is_symlink():
            target = Path(os.path.realpath(path))
            if reaches(target, factory):
                problems.append(f"{name}: symbolic link reaches arctic-factory/")
            elif root not in target.parents:
                problems.append(f"{name}: symbolic link leaves the repository")
            continue
        if not path.is_file():
            problems.append(f"{name}: not a regular file")
            continue
        data = path.read_bytes()
        digest = hashlib.sha256(data).hexdigest()
        if name.startswith(BACKDROPS) and APPROVED.get(name) != digest:
            problems.append(f"{name}: not a file that the owner approved")
        elif digest in APPROVED.values() and APPROVED.get(BUILT.sub(BACKDROPS, name)) != digest:
            problems.append(f"{name}: an approved picture in another place")
        if in_game and len(relative.parts) > 1:
            scanned[relative.parts[0]] += 1
        if known and (origin := known.get(digest)):
            problems.append(f"{name}: has the same bytes as Factory file {origin}")
        if path.suffix.lower() == ".md":
            continue
        # Wide text encodings only put zero bytes between ASCII characters.
        for text in (data, data.replace(b"\0", b"")) if b"\0" in data else (data,):
            if found := FACTORY_REFERENCE.search(text):
                problems.append(f"{name}:{line(text, found.start())}: refers to {found.group().decode()}")
                break
        if found := find_marker(name.encode("utf-8", "surrogateescape") + b"\n" + data):
            problems.append(f"{name}: carries Arctic Factory marker {found}")
        if path.suffix.lower() in CODE:
            text = data.replace(b"\0", b"").decode("utf-8", "replace")
            for pattern in (CLIMBING_GLOB, PUBLIC_DIRECTORY):
                for found in pattern.finditer(text):
                    if reaches(path.parent / found[1], factory):
                        problems.append(f"{name}: {found.group()} includes arctic-factory/")
    for game in sorted(builds):
        if not skipped:
            problems.append(f"games/{game}/{DEVELOPMENT}/: a development build may not be committed")
            continue
        try:
            verify_development_build(games / game / DEVELOPMENT, canonical.read_json(factory / "contracts" / "registry.json"))
        except (ContractError, OSError) as error:
            problems.append(f"games/{game}/{DEVELOPMENT}/: {error}")
    return problems + [f"games/{package}: empty, nothing was checked" for package, count in scanned.items() if not count]


def check_lanes(repo: Path) -> list[str]:
    """development/ and assets/ hold their README and nothing else."""
    problems = []
    for lane in ("development", "assets"):
        root = repo / "arctic-factory" / lane
        readme = root / "README.md"
        if not readme.is_file() or readme.is_symlink():
            problems.append(f"arctic-factory/{lane}/README.md: missing")
        problems += [f"{p.relative_to(repo).as_posix()}: only README.md is allowed here"
                     for p in sorted(root.rglob("*")) if p != readme]
    return problems


def check_no_production(repo: Path) -> list[str]:
    """The registry is valid and holds no PRD anywhere."""
    name = "arctic-factory/contracts/registry.json"
    try:
        registry = canonical.read_json(repo / name)
    except (ContractError, OSError) as error:
        return [f"{name}: {error}"]
    problems = [f"{name}: {where} is PRD, and no PRD authority exists" for where in production(registry, "$")]
    try:
        check_registry(registry)
    except ContractError as error:
        problems.append(f"{name}: {error}")
    return problems


def production(value: Any, where: str) -> Iterator[str]:
    if isinstance(value, str) and value.strip().upper() == "PRD":
        yield where
    elif isinstance(value, dict):
        for key, item in value.items():
            yield from production(item, f"{where}.{key}")
    elif isinstance(value, list):
        for index, item in enumerate(value):
            yield from production(item, f"{where}[{index}]")


def check_runtime(repo: Path) -> list[str]:
    """No legacy WebGL API in runtime/. Its tests/ are skipped: they name the banned APIs to test for them."""
    root = repo / "arctic-factory" / "runtime"
    problems, scanned = [], 0
    for path in walk(root) if root.is_dir() else ():
        relative = path.relative_to(root)
        if path.suffix.lower() not in CODE or relative.parts[0] in ("dist", "tests"):
            continue
        scanned += 1
        text = path.read_text(encoding="utf-8")
        problems += [f"{path.relative_to(repo).as_posix()}:{text.count(chr(10), 0, m.start()) + 1}: legacy API {m.group()}"
                     for m in LEGACY_WEBGL.finditer(text)]
    return problems if scanned else ["arctic-factory/runtime/: no source found, nothing was checked"]


def line(data: bytes, offset: int) -> int:
    return data.count(b"\n", 0, offset) + 1


GAMES = "games, engine and 3D Factory carry no Arctic Factory content but the approved pictures"
CHECKS = {
    GAMES: check_games,
    "development/ and assets/ hold only README.md": check_lanes,
    "registry holds no PRD": check_no_production,
    "runtime/ uses no legacy WebGL API": check_runtime,
}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0], allow_abbrev=False)
    parser.add_argument("--root", type=Path, default=HERE.parent.parent, help="repository tree to check; default: this one")
    parser.add_argument("--store", type=Path, help="Factory store or package whose files must not appear in games/, arctic-engine/ or 3d-factory/ under any name")
    parser.add_argument("--games-only", action="store_true", help="check games/, arctic-engine/ and 3d-factory/ only, for a tree without a complete Factory")
    parser.add_argument("--clean-checkout", action="store_true", help="nothing is installed in the tree, so check node_modules too")
    arguments = parser.parse_args(argv)
    root, skipped = arguments.root.resolve(), frozenset() if arguments.clean_checkout else INSTALLED
    try:
        known = store_hashes(arguments.store) if arguments.store else {}
    except ContractError as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    failed = False
    for title, check in CHECKS.items():
        if arguments.games_only and title != GAMES:
            continue
        problems = check(root, known, skipped) if title == GAMES else check(root)
        failed |= bool(problems)
        print(f"{'FAIL' if problems else 'ok  '} {title}")
        for problem in problems:
            print(f"     {problem}")
    if not known:
        print("note: no --store given, so binaries copied under another name were not compared")
    return int(failed)


if __name__ == "__main__":
    sys.exit(main())
