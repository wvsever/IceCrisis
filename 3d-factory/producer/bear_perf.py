"""Producer-only performance helpers; no Blender or artwork publication dependency."""
import json
import sys
import time

import numpy as np

from bear_noise import fbm


def _relief(points, body, even):
    return (.0060 * fbm(points * 5, 2, 5)
            + .0030 * fbm(points * 14, 2, 6)) * body * even


def body_relief(points, body, even):
    """Evaluate pointwise noise only where its exact multiplier is nonzero.

    Preserve the original precision, seeds, multiplication order and
    shape. This is not a distance-field approximation or a changed grid.
    The finite author-space input contract is unchanged.
    """
    active = body != 0
    if active.all():
        return _relief(points, body, even)
    relief = np.zeros_like(body)
    if active.any():
        relief[active] = _relief(points[active], body[active], even[active])
    return relief


def peak_rss_kib():
    # ru_maxrss is a process-lifetime high-water mark, not stage-local memory.
    # Linux reports KiB; do not silently relabel another platform's units.
    if sys.platform.startswith("linux"):
        import resource
        return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return None


class StageProfile:
    """Log timings only; never inject nondeterministic data into asset facts."""
    def __init__(self, scope):
        self.scope = scope
        self.start = self.last = time.perf_counter()
        self.calls = self.points = 0
        self.field_seconds = 0.

    def wrap_field(self, field):
        def evaluate(points):
            start = time.perf_counter()
            try:
                return field(points)
            finally:
                self.field_seconds += time.perf_counter() - start
                self.calls += 1
                self.points += np.size(points) // 3
        return evaluate

    def mark(self, stage):
        now = time.perf_counter()
        print("BEAR_PERF " + json.dumps({
            "schemaVersion": 1, "scope": self.scope, "stage": stage,
            "wallSeconds": round(now - self.last, 6),
            "elapsedSeconds": round(now - self.start, 6),
            "processPeakRssKiB": peak_rss_kib(),
            "fieldCalls": self.calls, "fieldPoints": self.points,
            "fieldSeconds": round(self.field_seconds, 6),
        }, allow_nan=False), flush=True)
        self.last = time.perf_counter()
        self.calls = self.points = 0
        self.field_seconds = 0.


def nearest_surface(points, among):
    """Exact nearest XYZ index, retaining the first index on distance ties.

    Avoid the batch-by-candidate-by-3 broadcast temporary. The producer
    uses finite float64 author-space coordinates; float32 is also supported.
    Keep the original batch partition and the XYZ sum order.
    """
    points, among = np.asarray(points), np.asarray(among)
    results = []
    for batch in np.array_split(points, len(points) // 200 + 1):
        distance = among[None, :, 0] - batch[:, None, 0]
        np.square(distance, out=distance)
        scratch = np.empty_like(distance)
        for axis in (1, 2):
            np.subtract(among[None, :, axis], batch[:, None, axis], out=scratch)
            np.square(scratch, out=scratch)
            np.add(distance, scratch, out=distance)
        results.append(distance.argmin(axis=1))
        # Release both matrices before allocating the next batch.
        del distance, scratch
    return np.concatenate(results)


def sparse_dilate(image, mask, passes=12):
    """Exact finite float32 atlas padding, restricted to the new frontier.

    Preserve core.dilate's toroidal neighbours, synchronous passes,
    accumulation order and original covered-texel mean. Only compute
    neighbour colours for pixels that will actually change.
    """
    image, mask = image.copy(), mask.copy()
    fill = image[mask].mean(0)
    h, w = mask.shape
    for _ in range(passes):
        near = np.roll(mask, 1, 1)
        near |= np.roll(mask, -1, 1)
        near |= np.roll(mask, 1, 0)
        near |= np.roll(mask, -1, 0)
        y, x = np.nonzero(near & ~mask)
        if not len(y):
            break
        acc = np.zeros((len(y), image.shape[2]), dtype=image.dtype)
        count = np.zeros(len(y), np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            yy, xx = (y - dy) % h, (x - dx) % w
            m = mask[yy, xx]
            acc += image[yy, xx] * m[:, None]
            count += m
        image[y, x] = acc / count[:, None]
        mask[y, x] = True
    image[~mask] = fill
    return image
