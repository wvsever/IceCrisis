"""Bitwise bear lattice-noise equivalence and isolated timing benchmark.

Run each timing mode in a fresh process. Synthetic coordinates represent
the numerical workload, not an actual coat texture or full Blender build.
"""
import argparse
import json
from pathlib import Path
import sys
import time

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent / "producer"))

import numpy as np
from core import noise as reference_noise, fbm as reference_fbm
from bear_noise import noise, fbm
from bear_perf import peak_rss_kib


def equal(a, b):
    a, b = np.asarray(a), np.asarray(b)
    assert a.dtype == b.dtype and a.shape == b.shape
    assert a.tobytes() == b.tobytes()


def fixture():
    return np.random.default_rng(42).uniform(-1500, 1500, (400000, 3))


def verify():
    p = fixture()
    cases = (p, p.astype(np.float32), p[:12].reshape(3, 4, 3),
             p[:0], p[::7], np.floor(p[:128]), p[0],
             np.array([[0, 0, 0], [-1, -1, -1],
                       [2147483520, -2147483648, 0]], np.float32))
    for sample in cases:
        for seed in (0, 3, 9, 21, 31, 53, 61, 62, 81, -1, 1234567):
            equal(reference_noise(sample, seed), noise(sample, seed))
    for sample in (p[:5000], p[:0], p[0], p[:12].reshape(3, 4, 3)):
        for octaves in (1, 2, 4):
            equal(reference_fbm(sample, octaves, 31), fbm(sample, octaves, 31))
            equal(reference_fbm(sample, octaves, 53, .65, 1.8),
                  fbm(sample, octaves, 53, .65, 1.8))
    print("PASS: exact noise and FBM bits, multidimensional/strided/empty/scalar inputs and lattice boundaries")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mode", choices=("verify", "before", "after"), default="verify")
    args = parser.parse_args()
    if args.mode == "verify":
        verify()
        return
    p = fixture()
    evaluate = reference_noise if args.mode == "before" else noise
    start = time.perf_counter()
    checksum = 0.
    for k in range(54):
        checksum += float(evaluate(p, 3 + k).sum(dtype=np.float64))
    print(json.dumps({"mode": args.mode, "numpy": np.__version__,
                      "points": len(p), "evaluations": 54,
                      "wallSeconds": time.perf_counter() - start,
                      "processPeakRssKiB": peak_rss_kib(),
                      "checksum": checksum}, allow_nan=False))


if __name__ == "__main__":
    main()
