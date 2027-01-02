#!/usr/bin/env python3
"""CPU-only contact sheets from a complete, verified capture.mjs evidence directory."""
from __future__ import annotations

import argparse
import hashlib
import html
import io
import json
import os
import re
import sys
from pathlib import Path
from urllib.parse import quote

from PIL import Image, ImageDraw, ImageFont

from check_captures import CASE_ID, MAX_PIXELS, EvidenceError, check_captures, read_json

MAX_CASES = 256
PER_PAGE = 12
THUMB = (320, 180)
GAP = 12
CELL_HEIGHT = 218


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def regular(path: Path) -> bytes:
    if path.is_symlink() or not path.is_file():
        raise EvidenceError(f"not a regular evidence file: {path.name}")
    return path.read_bytes()


def relative_url(path: Path, out: Path) -> str:
    return quote(Path(os.path.relpath(path, out)).as_posix(), safe="/")


def make_sheets(directory: Path, out: Path, *, commit: str, allow_dirty: bool = False,
                allow_dirty_package: bool = False) -> dict:
    """Verify first, then write only derivatives to a new, separate directory.

    The expected commit is supplied by the caller, not inferred from the receipt.
    The manifest supplies the ordered case list and the records supply the size.
    """
    directory, out = directory.resolve(strict=True), out.resolve()
    if out == directory or out.is_relative_to(directory) or directory.is_relative_to(out):
        raise EvidenceError("output must be separate from the original evidence directory")
    if out.exists():
        raise EvidenceError("output directory must not exist")
    if not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise EvidenceError("expected commit must be a full lowercase SHA")
    manifest_bytes = regular(directory / "captures.json")
    manifest = read_json(manifest_bytes)
    cases = manifest.get("expected")
    if (not isinstance(cases, list) or not 1 <= len(cases) <= MAX_CASES
            or not all(isinstance(case, str) and CASE_ID.fullmatch(case) for case in cases)
            or len(set(cases)) != len(cases)):
        raise EvidenceError("invalid or duplicate expected cases")
    backend = manifest.get("backend")
    if backend not in ("webgpu", "webgl2"):
        raise EvidenceError("unsupported capture backend")
    first = read_json(regular(directory / f"{cases[0]}.json"))
    image = first.get("image")
    if not isinstance(image, dict):
        raise EvidenceError("missing image metadata")
    size = image.get("width"), image.get("height")
    if not all(type(n) is int and n > 0 for n in size) or size[0] * size[1] > MAX_PIXELS:
        raise EvidenceError("invalid image dimensions")
    problems = check_captures(directory, commit=commit, cases=cases, size=size, backend=backend,
                              allow_dirty=allow_dirty, allow_dirty_package=allow_dirty_package)
    if problems:
        raise EvidenceError("; ".join(problems))
    entries = {entry["caseId"]: entry for entry in manifest["cases"]}
    # Recheck the exact bytes used for each derivative; a changed file must not
    # produce a thumbnail labelled with an earlier digest.
    thumbnails, pictures = [], []
    for case in cases:
        entry = entries[case]
        png = regular(directory / f"{case}.png")
        receipt = regular(directory / f"{case}.json")
        if sha(png) != entry["imageSha256"] or sha(receipt) != entry["receiptSha256"]:
            raise EvidenceError(f"{case}: evidence changed during inspection")
        with Image.open(io.BytesIO(png)) as source:
            if source.format != "PNG" or source.size != size:
                raise EvidenceError(f"{case}: wrong image format or dimensions")
            thumbnail = source.convert("RGB")
            thumbnail.thumbnail(THUMB, Image.Resampling.LANCZOS)
            thumbnails.append(thumbnail)
        pictures.append({
            "caseId": case, "original": relative_url(directory / f"{case}.png", out),
            "receipt": relative_url(directory / f"{case}.json", out),
            "imageSha256": entry["imageSha256"], "receiptSha256": entry["receiptSha256"],
            "width": size[0], "height": size[1],
        })
    if regular(directory / "captures.json") != manifest_bytes:
        raise EvidenceError("manifest changed during inspection")

    out.mkdir()  # exclusive: never overwrite existing originals or derivatives
    font = ImageFont.load_default()
    pages = []
    for start in range(0, len(cases), PER_PAGE):
        batch = pictures[start:start + PER_PAGE]
        cols = min(3, len(batch))
        rows = (len(batch) + cols - 1) // cols
        sheet = Image.new("RGB", (GAP + cols * (THUMB[0] + GAP), 48 + rows * CELL_HEIGHT), "#20262b")
        draw = ImageDraw.Draw(sheet)
        draw.text((GAP, 8), "CONTACT SHEET - RESIZED DERIVATIVE / NOT ORIGINAL EVIDENCE", font=font, fill="white")
        draw.text((GAP, 25), f"{backend} | {commit[:12]} | {start + 1}-{start + len(batch)} / {len(cases)}",
                  font=font, fill="#d0d5da")
        for index, picture in enumerate(batch):
            thumb = thumbnails[start + index]
            x = GAP + (index % cols) * (THUMB[0] + GAP)
            y = 44 + (index // cols) * CELL_HEIGHT
            sheet.paste(thumb, (x + (THUMB[0] - thumb.width) // 2, y + (THUMB[1] - thumb.height) // 2))
            label = picture["caseId"]
            # Keep long names readable in HTML and JSON; use a numbered abbreviation on the raster.
            short = label if len(label) <= 42 else label[:39] + "..."
            draw.text((x, y + THUMB[1] + 4), f"{start + index + 1}. {short}", font=font, fill="white")
            draw.text((x, y + THUMB[1] + 19), picture["imageSha256"][:16], font=font, fill="#d0d5da")
        name = f"contact-sheet-{len(pages) + 1:02d}.png"
        sheet.save(out / name, format="PNG")
        pages.append({"path": name, "sha256": sha((out / name).read_bytes()),
                      "cases": [p["caseId"] for p in batch]})

    escape = html.escape
    items = "".join(
        f'<li><strong>{i + 1}. {escape(p["caseId"])}</strong> — '
        f'<a href="{escape(p["original"], quote=True)}">Untouched PNG</a> · '
        f'<a href="{escape(p["receipt"], quote=True)}">Receipt</a> · '
        f'<code>{p["imageSha256"]}</code></li>' for i, p in enumerate(pictures))
    page_images = "".join(f'<p><img src="{p["path"]}" alt="Resized derivative contact sheet"></p>' for p in pages)
    dirty = manifest.get("workingTreeDirty") or manifest.get("packageProducer", {}).get("workingTreeDirty")
    note = "Modified development inputs; not clean revision evidence." if dirty else "See producer commits in the report."
    document = ('<!doctype html><meta charset="utf-8"><title>Capture contact sheets</title>'
                '<style>body{font:16px system-ui;margin:24px}img{max-width:100%;height:auto}'
                'li{margin:8px 0;overflow-wrap:anywhere}</style>'
                '<h1>Contact sheets — resized derivatives</h1>'
                '<p>Not original screenshot evidence or photographic acceptance. '
                'Open the linked originals for detailed inspection.</p>'
                f'<p>{backend} · {commit} · {escape(manifest["sceneRevision"])} · {escape(note)}</p>'
                f'{page_images}<h2>Verified original files</h2><ol style="list-style:none;padding:0">{items}</ol>')
    (out / "index.html").write_text(document, encoding="utf-8")
    report = {"schemaVersion": 1, "kind": "resized-contact-sheet-not-original-evidence",
              "captureManifestSha256": sha(manifest_bytes), "commit": commit,
              "sceneRevision": manifest["sceneRevision"], "backend": backend,
              "workingTreeDirty": manifest["workingTreeDirty"], "packageProducer": manifest["packageProducer"],
              "packageIdentity": manifest.get("packageIdentity"),
              "pages": pages, "originals": pictures}
    (out / "contact-sheets.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    return report


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--commit", required=True, help="expected full capture source SHA")
    parser.add_argument("--allow-dirty", action="store_true")
    parser.add_argument("--allow-dirty-package", action="store_true")
    a = parser.parse_args(argv)
    try:
        result = make_sheets(a.directory, a.out, commit=a.commit, allow_dirty=a.allow_dirty,
                             allow_dirty_package=a.allow_dirty_package)
    except (EvidenceError, OSError, ValueError) as error:
        print(f"contact sheets: {error}", file=sys.stderr)
        return 1
    print(f"{len(result['originals'])} verified originals, {len(result['pages'])} derivative pages: {a.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
