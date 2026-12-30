"""Reproduce the PERF-01 relief-kernel comparison without Blender.

Run verification once, then before/after in fresh Python processes.
This is a kernel benchmark, not a complete asset-generation benchmark.
"""
import argparse
import json
from pathlib import Path
import sys
import time

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent / "producer"))

import numpy as np

from core import fbm, smoothstep
from bear_perf import body_relief, peak_rss_kib


def original(points, body, even):
    # Frozen reference from the pre-PERF-01 bear.field implementation.
    return (.0060 * fbm(points * 5, 2, 5)
            + .0030 * fbm(points * 14, 2, 6)) * body * even


def masks(points):
    q = points - np.array([0, 0, -.10], np.float32)
    y, z = q[..., 1], q[..., 2]
    body = smoothstep(.12, .25, y) * smoothstep(.40, .30, z) * smoothstep(.72, .66, y)
    even = 1 - .75 * smoothstep(-.10, -.24, z) * smoothstep(.34, .44, y)
    return body, even


def verify(points, body, even):
    expected = original(points, body, even)
    actual = body_relief(points, body, even)
    np.testing.assert_array_equal(actual, expected)
    assert actual.dtype == expected.dtype
    # Compare the subtraction in the implicit field, not just the relief.
    d = np.linspace(-.01, .01, expected.size, dtype=np.float32).reshape(expected.shape)
    np.testing.assert_array_equal(d - actual, d - expected)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mode", choices=("verify", "before", "after"), default="verify")
    args = parser.parse_args()
    axes = [np.arange(l, h + .0055, .0055, dtype=np.float32)
            for l, h in zip((-.27, -.02, -.72), (.27, .82, .62))]
    y, z = np.meshgrid(axes[1], axes[2], indexing="ij")
    points = np.stack([np.full_like(y, axes[0][0]), y, z], -1)
    body, even = masks(points)
    rng = np.random.default_rng(42)
    if args.mode == "verify":
        samples = rng.uniform(-1, 1, (20000, 3)).astype(np.float32)
        for sample in (points, points.reshape(-1, 3), points[10, 10],
                       samples, samples[:0], np.array([.02, .45, .05], np.float32)):
            verify(sample, *masks(sample))
        for multiplier in (0., 1.):
            verify(samples, np.full(len(samples), multiplier, np.float32),
                   np.ones(len(samples), np.float32))
        # Verify every original mesh slice, including both lateral sides.
        for x in axes[0]:
            points[..., 0] = x
            verify(points, body, even)
        print("PASS: numerical equality on full producer grid and scalar/batch/support fixtures")
        return
    evaluate = original if args.mode == "before" else body_relief
    start = time.perf_counter()
    checksum = 0.
    for x in axes[0]:
        points[..., 0] = x
        checksum += float(evaluate(points, body, even).sum())
    print(json.dumps({
        "mode": args.mode, "numpy": np.__version__,
        "gridShape": [len(a) for a in axes], "activeFraction": float(np.mean(body != 0)),
        "wallSeconds": time.perf_counter() - start, "processPeakRssKiB": peak_rss_kib(),
        "checksum": checksum,
    }, allow_nan=False))


if __name__ == "__main__":
    main()
