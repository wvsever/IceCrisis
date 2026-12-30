"""Review-only iris chroma/value correction, no mesh or optical changes."""
import numpy as np


def restrain(rgb):
    rgb = np.asarray(rgb)
    if rgb.ndim != 3 or rgb.shape[0] != rgb.shape[1] or rgb.shape[2] != 3 or rgb.dtype != np.uint8 or rgb.shape[0] < 32:
        raise ValueError("Expected square uint8 RGB eye albedo")
    size = rgb.shape[0]
    y, x = (np.mgrid[0:size, 0:size].astype(float) + .5) / size * 2 - 1
    r = np.hypot(x, y) * 90
    def smooth(t):
        t = np.clip(t, 0, 1)
        return t*t*(3-2*t)
    mask = smooth((r-16)/4) * smooth((39-r)/6)
    # Authored hypothesis: reduce the conspicuous amber ring without adding
    # a painted highlight, changing pupil size, or touching the sclera.
    factor = 1 - mask[..., None] * np.array([.38, .25, .10])
    return np.rint(rgb * factor).astype(np.uint8)


def wrap(original, record):
    def texture(size=256):
        before = original(size)
        after = restrain(before)
        changed = np.any(before != after, axis=-1)
        if not changed.any():
            raise ValueError("No iris intervention")
        record.update({"changedTexels": int(changed.sum()),
                       "size": size, "maxChannelReduction": int((before.astype(int)-after).max())})
        return after
    return texture
