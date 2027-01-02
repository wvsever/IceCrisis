"""Command line: python -m af_producer.structures --profile full --out DIR [--asset AF-HOUSE-001] [--part cabin]."""
import argparse
import os
import sys

for _v in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ.setdefault(_v, "1")

from . import build as b  # noqa: E402


def main(argv=None):
    ap = argparse.ArgumentParser(prog="af_producer.structures")
    ap.add_argument("--profile", choices=sorted(b.QUALITY), default="full")
    ap.add_argument("--seed", type=int, default=b.SEED)
    ap.add_argument("--out", required=True)
    ap.add_argument("--asset", action="append", choices=b.ASSETS, help="repeatable; default all")
    ap.add_argument("--part", action="append", help="repeatable; NAME for previews only, or ASSET/NAME to limit that asset alone")
    ap.add_argument("--workers", type=int, help="processes side by side; default up to 4")
    a = ap.parse_args(argv)
    repo = os.path.realpath(os.path.join(os.path.dirname(__file__), "..", "..", "..", ".."))
    if os.path.commonpath([repo, os.path.realpath(a.out)]) == repo:
        ap.error("--out must be outside the repository")
    try:
        r = b.build(a.profile, a.seed, a.out, tuple(x for x in b.ASSETS if not a.asset or x in a.asset), a.part, a.workers)
    except ValueError as error:
        ap.error(str(error))
    for asset, info in r.items():
        for part in info.get("parts", []):
            print(f"{asset}/{part['part']}: " + ", ".join(f"lod{l['lod']} {l['triangles']} tris err {l['geometricErrorMetres']:.2f} m" for l in part["lods"]))
        print(f"{asset}: " + ", ".join(f"{f['bytes'] / 1e6:.2f} MB" for f in info["files"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
