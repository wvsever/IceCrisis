"""Measure rasterizer batching on a deterministic synthetic UV atlas."""
import argparse
import json
from pathlib import Path
import sys
import time

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent / "producer"))

import numpy as np
from core import rasterize
from bear_perf import peak_rss_kib


def fixture(size=2048, cells=96, dtype=np.float64):
    g = np.linspace(0, 1, cells + 1, dtype=dtype)
    x, y = np.meshgrid(g, g)
    a = np.stack([x[:-1, :-1], y[:-1, :-1]], -1).reshape(-1, 2)
    b = np.stack([x[:-1, 1:], y[:-1, 1:]], -1).reshape(-1, 2)
    c = np.stack([x[1:, 1:], y[1:, 1:]], -1).reshape(-1, 2)
    d = np.stack([x[1:, :-1], y[1:, :-1]], -1).reshape(-1, 2)
    uv = np.concatenate([np.stack([a, b, c], 1),
                         np.stack([a, c, d], 1)]).reshape(-1, 2)
    idx = np.arange(len(uv)).reshape(-1, 3)
    attr = np.random.default_rng(42).random((len(uv), 7), dtype=np.float32)
    return uv, idx, attr, idx, size


def check(args, budget):
    a, m = rasterize(*args)
    b, n = rasterize(*args, max_batch_pixels=budget)
    np.testing.assert_array_equal(m, n)
    np.testing.assert_array_equal(a.view(np.uint32), b.view(np.uint32))


def verify():
    check(fixture(), 750_000)
    for dtype in (np.float32, np.float64):
        uv = np.array([[0, 0], [1, 0], [1, 1],
                       [0, 0], [1, 0], [1, 1],
                       [.5, .5], [.5, .5], [.5, .5],
                       [-.2, .1], [.7, 1.1], [1, .4]], dtype=dtype)
        idx = np.arange(len(uv)).reshape(-1, 3)
        attr = np.random.default_rng(17).random((len(uv), 7), dtype=np.float32)
        for budget in (1, 700, 5000):
            check((uv, idx, attr, idx, 128), budget)
        check((uv[:0], idx[:0], attr[:0], idx[:0], 128), 1)
    try:
        rasterize(*fixture(16, 2), max_batch_pixels=0)
    except ValueError:
        pass
    else:
        raise AssertionError("zero budget was accepted")
    print("PASS: bitwise atlas and mask equivalence including overlap, degenerate, clipped, oversized and empty fixtures")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mode", choices=("verify", "before", "after"), default="verify")
    args = parser.parse_args()
    if args.mode == "verify":
        verify()
        return
    fixture_args = fixture()
    start = time.perf_counter()
    a, mask = rasterize(*fixture_args,
                        max_batch_pixels=3_000_000 if args.mode == "before" else 750_000)
    elapsed = time.perf_counter() - start
    print(json.dumps({"mode": args.mode, "numpy": np.__version__,
                      "seconds": elapsed, "peakRssKiB": peak_rss_kib(),
                      "checksum": float(a.sum(dtype=np.float64)),
                      "covered": int(mask.sum())}, allow_nan=False))


if __name__ == "__main__":
    main()
