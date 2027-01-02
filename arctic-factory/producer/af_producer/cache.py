"""Content-addressed store of finished build steps, outside the repository.

A step is found again by a key over everything that decides its bytes: the source of every Factory module it can reach, the data
files those modules name, its arguments, and the interpreter with its NumPy, zlib and processor features. So nothing has to be
cleared by hand: another input gives another key. Files are kept once by SHA-256 and checked on the way out; a damaged or half
written entry counts as absent. A step is stored as soon as it is finished, which is also how an interrupted build goes on.

AF_CACHE names the directory. Unset or empty means no cache, AF_CACHE_GB (default 10) bounds its size.
"""
import ast
import functools
import hashlib
import json
import os
import shutil
import sys
import tempfile
import time
import zlib
from pathlib import Path
import numpy as np

PACKAGE = Path(__file__).resolve().parent                       # arctic-factory/producer/af_producer
FACTORY = PACKAGE.parents[1]
FORMAT = 1                                                      # raise it when the layout of entries changes
THREADS = ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS")
GRACE = 3600                                                    # seconds during which an unreferenced object may belong to a running build


def sha256(path):
    with open(path, "rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def _files(path):
    """A file, or every file of a directory tree but byte code."""
    if path.is_file():
        return [path]
    return sorted(p for p in path.rglob("*") if p.is_file() and "__pycache__" not in p.parts)


def _module(name):
    """File of a dotted module below PACKAGE, or None; "" is the package itself."""
    base = PACKAGE.joinpath(*name.split(".")) if name else PACKAGE
    for path in (base.with_suffix(".py"), base / "__init__.py") if name else (base / "__init__.py",):
        if path.is_file():
            return path
    return None


def _named(text, folder):
    """Files and directories of arctic-factory/ that a string names. Not packages: code counts where it is imported."""
    if not 1 < len(text) < 200 or not text.strip("./ ") or "\n" in text or "\0" in text:
        return set()
    found = {Path(os.path.normpath(root / text)) for root in (folder, PACKAGE, FACTORY / "sources")}
    whole = Path(os.path.normpath(FACTORY / text))              # from the top, "scenes" is a word of glTF and not a directory
    if whole.is_file() or "/" in text or text == "sources":
        found.add(whole)
    return {p for p in found if p.is_relative_to(FACTORY) and p != FACTORY and not PACKAGE.is_relative_to(p) and p.exists() and not (p / "__init__.py").exists()}


@functools.lru_cache(maxsize=None)
def _reads(path):
    """(modules imported anywhere in this file, data files and directories its strings name)."""
    inside = list(path.relative_to(PACKAGE).with_suffix("").parts)
    package = inside[:-1]                                       # the same for a module and for the __init__ of its package
    modules, data = set(), set()
    for node in ast.walk(ast.parse(path.read_bytes())):
        names = []
        if isinstance(node, ast.ImportFrom):
            if node.level:
                base = package[:len(package) - node.level + 1]
            elif (node.module or "").split(".")[0] == PACKAGE.name:
                base = []
            else:
                continue
            tail = (node.module or "").split(".") if node.module else []
            base = [*base, *(tail if node.level else tail[1:])]
            names = [".".join(base), *(".".join([*base, a.name]) for a in node.names)]
        elif isinstance(node, ast.Import):
            names = [a.name[len(PACKAGE.name) + 1:] for a in node.names if a.name.split(".")[0] == PACKAGE.name]
        elif isinstance(node, ast.Constant) and isinstance(node.value, str):
            data |= _named(node.value, path.parent)
        modules |= {name for name in names if _module(name)}
    return frozenset(modules), frozenset(data)


@functools.lru_cache(maxsize=None)
def sources(*modules):
    """Every file that decides what these modules do: themselves, what they import, and the data files they name.

    Names resolve below af_producer, such as "structures.houses". A module that is imported by a computed name must be given
    here as well, and a data file whose path is not written out as a string, relative to the module, the package, arctic-factory/
    or arctic-factory/sources/, is not seen.
    """
    todo, seen, data = [*modules], set(), set()
    while todo:
        name = todo.pop()
        path = _module(name)
        if path is None:
            raise ValueError(f"no module {name!r} in {PACKAGE}")
        if path not in seen and path.name != "cache.py":        # how steps are kept does not change them; see FORMAT
            seen.add(path)
            more, named = _reads(path)
            todo += [*more, *(".".join(name.split(".")[:i]) for i in range(len(name.split("."))))]
            data |= named
    return tuple(sorted(seen | {file for path in data for file in _files(path)}))


@functools.lru_cache(maxsize=None)
def digest(files):
    """One hash over names and contents."""
    h = hashlib.sha256()
    for path in files:
        h.update(f"{path.relative_to(FACTORY).as_posix()}\0{sha256(path)}\n".encode())
    return h.hexdigest()


def forget():
    """Look at the files again. A build can take minutes, and somebody may edit them meanwhile."""
    for function in (_reads, sources, digest):
        function.cache_clear()


@functools.lru_cache(maxsize=None)
def machine():
    """What else decides the last bits of a float or the bytes of a PNG."""
    core = np.core._multiarray_umath
    return {"python": sys.version, "numpy": np.__version__, "numpyCore": sha256(core.__file__), "zlib": zlib.ZLIB_RUNTIME_VERSION,
            "cpu": sorted(k for k, on in core.__cpu_features__.items() if on)}


class Cache:
    def __init__(self, directory=None):
        self.root = Path(directory).resolve() if directory else None
        if self.root and self.root.is_relative_to(FACTORY.parent):
            raise ValueError(f"the cache must be outside the repository: {self.root}")

    def __bool__(self):
        return self.root is not None

    def key(self, step, modules, **inputs):
        """Key of a step: what it runs, with which arguments, on what."""
        text = json.dumps({"format": FORMAT, "step": step, "sources": digest(sources(*modules)) if modules else None, "inputs": inputs,
                           "machine": machine(), "threads": {k: os.environ.get(k) for k in THREADS}}, sort_keys=True, default=str)
        return hashlib.sha256(text.encode()).hexdigest()

    def scratch(self):
        """A temporary directory beside the objects, removed on exit."""
        self.root.mkdir(parents=True, exist_ok=True)
        return tempfile.TemporaryDirectory(dir=self.root, prefix=".scratch-")

    @staticmethod
    def read_json(path):
        return json.loads(Path(path).read_text(encoding="utf-8"))

    def _entry(self, key):
        return self.root / "entries" / f"{key}.json"

    def _object(self, name):
        return self.root / "objects" / name[:2] / name

    def put(self, key, base, paths, note=None):
        """Store files, given relative to `base`. A full disk or the like only costs the entry."""
        if not self:
            return
        try:
            files = {}
            for path in sorted(paths):
                source = Path(base) / path
                name = sha256(source); target = self._object(name)
                if not target.exists():
                    self._write(target, lambda f, s=source: shutil.copyfile(s, f))
                    if sha256(target) != name:                  # it changed while it was copied
                        target.unlink()
                        return
                files[Path(path).as_posix()] = [name, source.stat().st_size]
            text = json.dumps({"note": note, "files": files}, sort_keys=True)
            self._write(self._entry(key), lambda f: Path(f).write_text(text, encoding="utf-8"))
        except OSError as error:
            print(f"note: not cached: {error}", file=sys.stderr)

    @staticmethod
    def _write(target, fill):
        target.parent.mkdir(parents=True, exist_ok=True)
        handle, name = tempfile.mkstemp(dir=target.parent, prefix=".new-")
        os.close(handle)
        try:
            fill(name); os.replace(name, target)
        finally:
            if os.path.exists(name):
                os.unlink(name)

    def get(self, key, base):
        """Write the files of an entry below `base` and return their paths, or None if it is absent or damaged."""
        if not self:
            return None
        try:
            entry = self._entry(key); files = json.loads(entry.read_text(encoding="utf-8"))["files"]
            for path, (name, size) in files.items():
                target = Path(base) / path
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(self._object(name), target)
                if target.stat().st_size != size or sha256(target) != name:
                    self._object(name).unlink(missing_ok=True)
                    raise ValueError(f"damaged object {name}")
            os.utime(entry)                                     # the oldest use goes first when the cache is full
            return sorted(files)
        except (OSError, ValueError, KeyError, TypeError):
            return None

    def trim(self, limit=None, since=None):
        """Forget the entries that were not used for the longest time until the rest fits in `limit` bytes.

        `since`, a time of the clock: forget everything that was not made or used after it, and keep no leftovers either. For a
        cache with one user, such as one that is carried from runner to runner.
        """
        if not self or not (self.root / "entries").is_dir():
            return
        limit = float(os.environ.get("AF_CACHE_GB") or 10) * 1e9 if limit is None else limit
        entries, kept, total = [], set(), 0
        for path in (self.root / "entries").glob("*.json"):
            try:
                if since is not None and path.stat().st_mtime < since:
                    path.unlink()
                    continue
                entries.append((path.stat().st_mtime, path, json.loads(path.read_text(encoding="utf-8"))["files"]))
            except (OSError, ValueError, KeyError):
                path.unlink(missing_ok=True)
        for _, path, files in sorted(entries, key=lambda e: e[0], reverse=True):
            new = {name: size for name, size in files.values() if name not in kept}
            if total + sum(new.values()) > limit:
                path.unlink(missing_ok=True)
            else:
                kept |= new.keys(); total += sum(new.values())
        now = time.time()
        for path in (*(self.root / "objects").glob("*/*"), *(self.root / "entries").glob(".new-*"), *self.root.glob(".scratch-*")):
            try:                                                # what a stopped build left behind, or nothing refers to any more
                if path.name not in kept and (since is not None or now - path.stat().st_mtime > GRACE):
                    shutil.rmtree(path) if path.is_dir() else path.unlink()
            except OSError:
                pass


def from_environment():
    return Cache(os.environ.get("AF_CACHE") or None)
