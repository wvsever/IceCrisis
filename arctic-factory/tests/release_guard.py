"""Release leak guard for the repository tree. Standard library only.

Usage: python release_guard.py [--repo DIR]
Exit status: 0 clean, 1 at least one problem.

The built-package counterpart is `python -m af_contracts verify-package DIR`.
"""

from __future__ import annotations

import argparse
import os
import re
import sys
from pathlib import Path
from typing import Any, Iterator

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "contracts"))

from af_contracts import canonical  # noqa: E402
from af_contracts.errors import ContractError  # noqa: E402
from af_contracts.package import _MARKERS as CONTENT_MARKERS  # noqa: E402
from af_contracts.stages import check_registry  # noqa: E402

SKIPPED_DIRECTORIES = {"node_modules", ".git", "__pycache__"}
CODE = {".js", ".mjs", ".cjs", ".jsx", ".ts", ".mts", ".cts", ".tsx", ".html", ".css"}
FACTORY_REFERENCE = re.compile(rb"arctic[-_]factory", re.IGNORECASE)
# '../../**' or publicDir: '../..' would pull the Factory in without naming it.
CLIMBING_GLOB = re.compile(r"""['"`]((?:\.\./)+[^'"`*\n]*)\*""")
PUBLIC_DIRECTORY = re.compile(r"""\bpublicDir\s*:\s*['"`]([^'"`\n]+)['"`]""")
LEGACY_WEBGL = re.compile(
    r"\bWebGL1?Renderer\b|\bWebGL(?:Cube|3D|Array)?RenderTarget\b|\b(?:Raw)?ShaderMaterial\b|\bonBeforeCompile\b"
    r"|\bShaderChunk\b|\bEffectComposer\b|\bgetContext\(\s*['\"`](?:experimental-)?webgl"
    r"|(?:from|import|import\()\s*['\"]three['\"]"
)


def walk(root: Path) -> Iterator[Path]:
    """Every file and every symbolic link below root; links are never followed."""
    for folder, directories, files in os.walk(root):
        directories[:] = sorted(d for d in directories if d not in SKIPPED_DIRECTORIES)
        links = [d for d in directories if (Path(folder) / d).is_symlink()]
        for name in sorted(files + links):
            yield Path(folder) / name


def reaches(target: Path, factory: Path) -> bool:
    """True if target lies inside the Factory or contains it."""
    target = Path(os.path.normpath(target))
    return target == factory or factory in target.parents or target in factory.parents


def check_games(repo: Path) -> list[str]:
    """No game may name, import, link to or carry Arctic Factory content. Markdown is not packaged and is skipped."""
    problems, factory = [], repo / "arctic-factory"
    packages = sorted(p for p in (repo / "games").glob("*/") if p.is_dir())
    if not packages:
        return ["games/: no game package found, nothing was checked"]
    for package in packages:
        scanned = 0
        for path in walk(package):
            name = path.relative_to(repo).as_posix()
            if path.is_symlink():
                if reaches(path.resolve(), factory):
                    problems.append(f"{name}: symbolic link reaches arctic-factory/")
                continue
            if path.suffix.lower() == ".md":
                continue
            data = path.read_bytes()
            scanned += 1
            if found := FACTORY_REFERENCE.search(data):
                problems.append(f"{name}:{line(data, found.start())}: refers to {found.group().decode()}")
            if found := CONTENT_MARKERS.search(name.encode() + b"\n" + data):
                problems.append(f"{name}: carries Arctic Factory marker {found.group().decode()}")
            if path.suffix.lower() in CODE:
                text = data.decode("utf-8", "replace")
                for pattern in (CLIMBING_GLOB, PUBLIC_DIRECTORY):
                    for found in pattern.finditer(text):
                        if reaches(path.parent / found[1], factory):
                            problems.append(f"{name}: {found.group()} includes arctic-factory/")
        if not scanned:
            problems.append(f"{package.relative_to(repo).as_posix()}: empty, nothing was checked")
    return problems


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
    for path in walk(root):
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


CHECKS = {
    "games are free of Arctic Factory content": check_games,
    "development/ and assets/ hold only README.md": check_lanes,
    "registry holds no PRD": check_no_production,
    "runtime/ uses no legacy WebGL API": check_runtime,
}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--repo", type=Path, default=HERE.parent.parent)
    repo = parser.parse_args(argv).repo.resolve()
    failed = False
    for title, check in CHECKS.items():
        problems = check(repo)
        failed |= bool(problems)
        print(f"{'FAIL' if problems else 'ok  '} {title}")
        for problem in problems:
            print(f"     {problem}")
    return int(failed)


if __name__ == "__main__":
    sys.exit(main())
