"""Command line: python -m af_producer build|verify."""
import argparse
import os
import sys

for _v in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ.setdefault(_v, "1")

from . import build as b  # noqa: E402
from .terrain import SEED  # noqa: E402


def main(argv=None):
    ap = argparse.ArgumentParser(prog="af_producer")
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("build", help="generate GLBs and metadata")
    p.add_argument("--profile", choices=sorted(b.PROFILES), required=True)
    p.add_argument("--seed", type=int, default=SEED)
    p.add_argument("--out", required=True)
    p.add_argument("--asset", action="append", choices=b.ASSETS, help="repeatable; default all")
    p.add_argument("--split-terrain-tiles", action="store_true", help="write one GLB per terrain tile and LOD")
    p.add_argument("--workers", type=int, help="processes side by side; default up to 4")
    v = sub.add_parser("verify", help="re-read and validate emitted GLBs")
    v.add_argument("--out", required=True)
    a = ap.parse_args(argv)
    if a.cmd == "verify":
        bad = b.verify(a.out)
        print("\n".join(bad) or "all GLBs valid")
        return 1 if bad else 0
    repo = os.path.realpath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
    if os.path.commonpath([repo, os.path.realpath(a.out)]) == repo:
        ap.error("--out must be outside the repository")
    r = b.build(a.profile, a.seed, a.out, tuple(x for x in b.ASSETS if not a.asset or x in a.asset),
                split_terrain_tiles=a.split_terrain_tiles, workers=a.workers)
    for asset in b.ASSETS:
        for f in r.get(asset, {}).get("files", []):
            print(f"{f['path']}: {f['bytes'] / 1e6:.2f} MB, {f['vertices']} vertices, {f['triangles']} triangles, "
                  f"error {f['geometricErrorMetres']:.2f} m")
    t = r["timings"]
    print(f"total {t['totalSeconds']} s, peak RSS {t['peakRssMiB']} MiB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
