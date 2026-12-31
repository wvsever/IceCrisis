"""Refuses large new files in a pull request: docs/architecture/decisions/0006-large-files-stay-out-of-git.md.

Usage: python large_files.py --base origin/main [--head HEAD]     inside a checkout with the full history

Counts what the commits add to Git for good, also when a later commit deletes it again. A file that Git already has,
under any name, adds nothing, so moves and renames pass. Exit status: 0 clean, 1 at least one problem.
"""

from __future__ import annotations

import argparse
import subprocess
import sys

MIB = 1024 * 1024
FILE, TOGETHER = 10 * MIB, 25 * MIB
MASTERS = (".blend",)
ADVICE = "Put it in the project files and commit a manifest: docs/architecture/decisions/0006-large-files-stay-out-of-git.md"


def git(root: str, *arguments: str, data: bytes = b"") -> bytes:
    return subprocess.run(["git", *arguments], cwd=root, input=data, stdout=subprocess.PIPE, check=True).stdout


def new_files(root: str, base: str, head: str) -> list[tuple[str, int]]:
    """Path and size of every file content that is reachable from head and not from base."""
    paths: dict[str, str] = {}
    for line in git(root, "rev-list", "--objects", head, "--not", base).decode("utf-8", "surrogateescape").splitlines():
        name, _, path = line.partition(" ")
        if path:
            paths[name] = path
    sizes = git(root, "cat-file", "--batch-check=%(objectname) %(objecttype) %(objectsize)", data="\n".join(paths).encode() + b"\n") if paths else b""
    return sorted((paths[name], int(size)) for name, kind, size in (line.split() for line in sizes.decode().splitlines()) if kind == "blob")


def problems(files: list[tuple[str, int]]) -> list[str]:
    found = [f"{path}: {size / MIB:.1f} MiB, more than {FILE // MIB} MiB" for path, size in files if size > FILE]
    found += [f"{path}: a new 3D master" for path, _ in files if path.lower().endswith(MASTERS)]
    total = sum(size for _, size in files)
    if total > TOGETHER:
        largest = ", ".join(path for path, _ in sorted(files, key=lambda f: -f[1])[:5])
        found.append(f"{total / MIB:.1f} MiB of new files together, more than {TOGETHER // MIB} MiB; the largest: {largest}")
    return found


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0], allow_abbrev=False)
    parser.add_argument("--base", required=True)
    parser.add_argument("--head", default="HEAD")
    parser.add_argument("--root", default=".")
    arguments = parser.parse_args(argv)
    files = new_files(arguments.root, arguments.base, arguments.head)
    found = problems(files)
    print(f"{len(files)} new file contents, {sum(size for _, size in files) / MIB:.1f} MiB")
    print("\n".join(found + [ADVICE] if found else ["ok"]))
    return int(bool(found))


if __name__ == "__main__":
    sys.exit(main())
