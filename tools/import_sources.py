#!/usr/bin/env python3
"""Import the supplied starter archive's exact reference and candidate files."""
import argparse
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", nargs="?", type=Path)
    parser.add_argument("--verify-only", action="store_true")
    args = parser.parse_args()
    inventory = json.loads((ROOT / "source-checksums.json").read_text())
    def verify(path, data, spec):
        if len(data) != spec["bytes"] or hashlib.sha256(data).hexdigest() != spec["sha256"]:
            raise SystemExit(f"Checksum or size mismatch: {path}")
    if not args.verify_only:
        if args.archive is None:
            parser.error("Provide the original starter ZIP or use --verify-only")
        with ZipFile(args.archive) as source:
            pending = {}
            # Validate everything before writing anything.
            for path, spec in inventory.items():
                target = ROOT / path
                if not target.resolve().is_relative_to(ROOT):
                    raise SystemExit(f"Unsafe destination: {path}")
                if source.namelist().count(path) != 1:
                    raise SystemExit(f"Missing or duplicate archive entry: {path}")
                if source.getinfo(path).file_size != spec["bytes"]:
                    raise SystemExit(f"Unexpected archive entry size: {path}")
                data = source.read(path)
                verify(path, data, spec)
                if target.exists():
                    verify(path, target.read_bytes(), spec)
                else:
                    pending[path] = data
            for path, data in pending.items():
                target = ROOT / path
                target.parent.mkdir(parents=True, exist_ok=True)
                with target.open("xb") as out:
                    out.write(data)
    for path, spec in inventory.items():
        target = ROOT / path
        if not target.is_file():
            raise SystemExit(f"Missing source: {path}")
        verify(path, target.read_bytes(), spec)
    print(f"Verified {len(inventory)} exact source files.")

if __name__ == "__main__":
    main()
