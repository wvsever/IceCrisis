"""Compare exact bear atlas padding against the existing core implementation.

Synthetic UV islands, not an actual bear texture. Run in fresh processes.
"""
import argparse
import json
from pathlib import Path
import sys
import time

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent / "producer"))

import numpy as np
from core import dilate
from bear_perf import sparse_dilate, peak_rss_kib


def fixture(size):
    rng = np.random.default_rng(42)
    mask = np.zeros((size, size), bool)
    for y in range(0, size, 128):
        for x in range(0, size, 128):
            mask[y+12:min(y+109, size), x+8:min(x+113, size)] = True
    image = rng.random((size, size, 6), dtype=np.float32)
    image[~mask] = 0
    return image, mask


def compare(image, mask, passes):
    original_image, original_mask = image.copy(), mask.copy()
    expected = dilate(image, mask, passes)
    actual = sparse_dilate(image, mask, passes)
    np.testing.assert_array_equal(expected, actual)
    np.testing.assert_array_equal(expected.view(np.uint32), actual.view(np.uint32))
    np.testing.assert_array_equal(image, original_image)
    np.testing.assert_array_equal(mask, original_mask)


def verify():
    for size in (1, 7, 128, 512):
        image, mask = fixture(size)
        if not mask.any():
            mask[0, 0] = True
        for passes in (0, 1, 12):
            compare(image, mask, passes)
    rng = np.random.default_rng(89)
    image = rng.random((9, 13, 6), dtype=np.float32)
    mask = np.zeros((9, 13), bool)
    mask[0, 0] = True
    for passes in (0, 1, 2, 12, 30):
        compare(image, mask, passes)
    compare(image, np.ones_like(mask), 12)
    compare(*fixture(2048), 12)
    print("PASS: exact float32 bits, wraparound, rectangular atlas, input preservation and full-size fixture")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mode", choices=("verify", "before", "after"), default="verify")
    args = parser.parse_args()
    if args.mode == "verify":
        verify()
        return
    image, mask = fixture(2048)
    start = time.perf_counter()
    result = (dilate if args.mode == "before" else sparse_dilate)(image, mask)
    elapsed = time.perf_counter() - start
    print(json.dumps({"mode": args.mode, "numpy": np.__version__,
                      "shape": list(image.shape), "passes": 12,
                      "wallSeconds": elapsed, "processPeakRssKiB": peak_rss_kib(),
                      "checksum": float(result.sum(dtype=np.float64))}, allow_nan=False))


if __name__ == "__main__":
    main()
