"""Private, optional SHA-256 cache of verified original PNG bytes."""
import hashlib
import io
import os
import re
import stat
import tempfile
from pathlib import Path

from PIL import Image

MAX_BYTES = 100 * 1024 * 1024
HEX64 = re.compile(r"[0-9a-f]{64}\Z")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def verify_png(data, picture):
    require(len(data) == picture["bytes"] and hashlib.sha256(data).hexdigest() == picture["sha256"],
            "original digest or size mismatch")
    with Image.open(io.BytesIO(data)) as image:
        require(image.format == "PNG" and image.size == (picture["width"], picture["height"]),
                "original format or dimensions mismatch")
        image.verify()


def cache_path(root, picture):
    digest = picture["sha256"]
    require(HEX64.fullmatch(digest) and 0 < picture["bytes"] <= MAX_BYTES,
            "invalid cache identity or byte budget")
    require(not root.is_symlink() and (not root.exists() or root.is_dir()),
            "cache must be a private directory, not a symlink")
    return root / (digest + ".png")


def load(root, picture):
    """Return verified bytes or None on a miss; corruption is not a cache hit."""
    path = cache_path(root, picture)
    try:
        mode = path.lstat().st_mode
    except FileNotFoundError:
        return None
    require(stat.S_ISREG(mode), "cache entry must be a regular file")
    with path.open("rb") as source:
        data = source.read(picture["bytes"] + 1)
    verify_png(data, picture)
    return data


def store(root, picture, data):
    """Publish verified bytes atomically without overwriting an existing entry."""
    path = cache_path(root, picture)
    verify_png(data, picture)
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    if load(root, picture) is not None:
        return path
    fd, temporary = tempfile.mkstemp(prefix=".original-", dir=root)
    try:
        with os.fdopen(fd, "wb") as target:
            target.write(data)
        try:
            os.link(temporary, path)
        except FileExistsError:
            # Another client won publication. Never overwrite its bytes.
            pass
        require(load(root, picture) is not None, "cache publication failed")
        return path
    finally:
        Path(temporary).unlink()


def write_original(out, data, picture):
    require(not out.exists() and not out.is_symlink(), "output already exists")
    with out.open("xb") as target:
        target.write(data)
    require(hashlib.sha256(out.read_bytes()).hexdigest() == picture["sha256"], "output readback mismatch")
