"""Exact nearest-surface regression and isolated numerical benchmark.

Run verify once and time before/after in separate Python processes.
The synthetic point set is representative in scale, not a loaded bear.
"""
import argparse
import json
from pathlib import Path
import sys
import time

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent / "producer"))

import numpy as np
from bear_perf import nearest_surface, peak_rss_kib


def original(points, among):
    return np.concatenate([
        ((among[None] - x[:, None]) ** 2).sum(2).argmin(1)
        for x in np.array_split(points, len(points) // 200 + 1)
    ])


def fixture(dtype):
    rng = np.random.default_rng(42)
    among = rng.uniform(-.7, .7, (17000, 3)).astype(dtype)
    points = rng.uniform(-.7, .7, (2000, 3)).astype(dtype)
    among[1] = among[0]
    points[0] = among[0]
    return points, among


def verify():
    for dtype in (np.float32, np.float64):
        p, a = fixture(dtype)
        np.testing.assert_array_equal(original(p, a), nearest_surface(p, a))
        assert nearest_surface(p[:1], a)[0] == 0
        for points, among in (
            (p[:0], a), (p[:200], a[:1]), (p[::7], a[::11]),
            (np.array([[0, 0, 0]], dtype=dtype),
             np.array([[1, 0, 0], [-1, 0, 0]], dtype=dtype)),
            (np.array([[0, 0, 0]], dtype=dtype),
             np.array([[1, 0, 0], [np.nextafter(dtype(1), dtype(0)), 0, 0]], dtype=dtype)),
        ):
            np.testing.assert_array_equal(original(points, among), nearest_surface(points, among))
    print("PASS: exact nearest indices, duplicate and equidistant ties, near ties, empty queries and strided arrays")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mode", choices=("verify", "before", "after"), default="verify")
    args = parser.parse_args()
    if args.mode == "verify":
        verify()
        return
    points, among = fixture(np.float64)
    start = time.perf_counter()
    indices = (original if args.mode == "before" else nearest_surface)(points, among)
    print(json.dumps({
        "mode": args.mode, "numpy": np.__version__, "queries": len(points),
        "candidates": len(among), "wallSeconds": time.perf_counter() - start,
        "processPeakRssKiB": peak_rss_kib(), "checksum": int(indices.sum()),
    }, allow_nan=False))


if __name__ == "__main__":
    main()
