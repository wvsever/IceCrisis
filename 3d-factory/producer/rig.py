"""Pose math and skinning shared by the animated models; pure numpy in author space."""
import numpy as np


def rx(a):
    """Rotate about +X. Positive pitches the nose (+Z) down."""
    c, s = np.cos(a), np.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def ry(a):
    c, s = np.cos(a), np.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def rz(a):
    c, s = np.cos(a), np.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


def unit_direction(v, label):
    """Reject undefined directions rather than exporting non-finite joint transforms."""
    v = np.asarray(v, dtype=float)
    if v.shape != (3,) or not np.isfinite(v).all():
        raise ValueError(f"{label}: expected a finite 3D direction")
    length = np.linalg.norm(v)
    if not np.isfinite(length) or length <= 1e-12:
        raise ValueError(f"{label}: degenerate direction")
    return v / length


def align(a, b):
    """Smallest rotation taking direction a to direction b."""
    a, b = unit_direction(a, "Alignment source"), unit_direction(b, "Alignment destination")
    v, c = np.cross(a, b), float(a @ b)
    if c < -.99999:
        raise ValueError("Opposite limb directions are ambiguous")
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c)


def two_bone(root, target, la, lb, pole):
    """Middle joint and reachable end for a two-segment limb bending toward pole."""
    if not all(np.isfinite(length) and length > 1e-12 for length in (la, lb)):
        raise ValueError("Invalid limb segment length")
    root, target = np.asarray(root, dtype=float), np.asarray(target, dtype=float)
    if root.shape != (3,) or target.shape != (3,):
        raise ValueError("Invalid limb joint position")
    d = target - root
    axis = unit_direction(d, "Limb target")
    dist = np.linalg.norm(d)
    lower, upper = abs(la - lb), la + lb
    near, far = lower * 1.02 + 1e-4, upper * .998
    # The historic margins are preserved for ordinary limb proportions.
    # For very unequal/short segments they can cross; use the actual
    # reachable interval instead, with a small relative anti-lock margin.
    if near >= far:
        margin = (upper - lower) * .002
        near, far = lower + margin, upper - margin
    if not 0 < near < far or not np.isfinite(far):
        raise ValueError("Degenerate limb reach interval")
    dist = np.clip(dist, near, far)
    along = (la * la - lb * lb + dist * dist) / (2 * dist)
    pole = unit_direction(pole, "Limb pole")
    side = unit_direction(pole - (pole @ axis) * axis, "Limb bend plane")
    return root + axis * along + side * np.sqrt(max(la * la - along * along, 0)), root + axis * dist


def track(keys):
    """Curve through sparse (time, value) keys: smooth, flat at every turn, never past a key, and still between equal keys."""
    times = np.array([k[0] for k in keys], float)
    values = np.array([k[1] for k in keys], float)
    if (np.diff(times) <= 0).any():
        raise ValueError(f"Keys out of order: {times.tolist()}")
    h = np.diff(times).reshape(-1, *[1] * (values.ndim - 1))
    rise = np.diff(values, axis=0) / h
    slope = np.zeros_like(values)
    a, b = rise[:-1], rise[1:]
    wa, wb = h[:-1] + 2 * h[1:], 2 * h[:-1] + h[1:]
    same = a * b > 0
    slope[1:-1] = np.where(same, (wa + wb) / (wa / np.where(same, a, 1) + wb / np.where(same, b, 1)), 0)

    def at(t):
        i = int(np.clip(np.searchsorted(times, t, "right") - 1, 0, len(times) - 2))
        u = (t - times[i]) / float(h[i].ravel()[0])
        x = ((2 * u**3 - 3 * u**2 + 1) * values[i] + (3 * u**2 - 2 * u**3) * values[i + 1]
             + h[i] * ((u**3 - 2 * u**2 + u) * slope[i] + (u**3 - u**2) * slope[i + 1]))
        return tuple(x.tolist()) if x.ndim else float(x)
    return at


def spring(points, hertz, damping, most, fps, loop):
    """How far a soft mass trails behind the moving points it hangs from. One-off movements begin and end at rest."""
    n, sub, w = len(points) - 1, 8, 2 * np.pi * hertz
    dt = 1 / fps / sub
    lag, speed, out = np.zeros(3), np.zeros(3), np.zeros_like(points)
    steps = np.diff(points, axis=0) * fps
    before = steps[-1] if loop else np.zeros(3)
    for k in range((6 if loop else 1) * n):
        out[k % n] = lag
        push = (steps[k % n] - before) * fps
        before = steps[k % n]
        for _ in range(sub):
            speed = speed - (w * w * lag + 2 * damping * w * speed + push) * dt
            lag = lag + speed * dt
    out[n] = out[0] if loop else lag
    if loop:  # other clips join at the first frame, where nothing may be out of place
        out -= out[0]
    size = np.linalg.norm(out, axis=1, keepdims=True) + 1e-12
    out = out / size * most * np.tanh(size / most)
    if not loop:
        t = np.arange(n + 1) / n
        out *= (np.clip(np.minimum(t, 1 - t) * 5, 0, 1) ** 2)[:, None]
    return out


class Pose:
    """World rotation and joint position per bone, following the parent unless set."""

    def __init__(self, bones):
        self.bones = bones
        self.rot, self.pos = {}, {}

    def set(self, name, rot=None, local=None, offset=None):
        head, _, parent = self.bones[name]
        base = self.rot[parent] if parent else np.eye(3)
        self.rot[name] = rot if rot is not None else base @ (local if local is not None else np.eye(3))
        pos = head if parent is None else self.pos[parent] + base @ (head - self.bones[parent][0])
        self.pos[name] = pos + (offset if offset is not None else 0)
        return self

    def point(self, name, rest):
        """Where a rest-space point lands when it follows the bone."""
        return self.pos[name] + self.rot[name] @ (np.asarray(rest) - self.bones[name][0])

    def finish(self):
        for name in self.bones:
            if name not in self.rot:
                self.set(name)
        return self


def skin_weights(verts, faces, bones, radii, sided, smooth=10):
    """Distance-based weights, relaxed over the surface; four influences at most."""
    names = list(radii)
    w = np.empty((len(verts), len(names)), np.float64)
    for i, n in enumerate(names):
        a, b, _ = bones[n]
        ab = b - a
        t = np.clip((verts - a) @ ab / (ab @ ab), 0, 1)
        d = np.linalg.norm(verts - a - t[:, None] * ab, axis=1) / radii[n]
        w[:, i] = np.exp(-(d ** 2) * 2.2)
        side = sided(n)
        if side:
            w[:, i] *= np.clip(.5 + side * verts[:, 0] / .03, 0, 1)
    w = np.maximum(w, 1e-12)
    w /= w.sum(1, keepdims=True)
    e = np.concatenate([faces[:, [i, (i + 1) % faces.shape[1]]] for i in range(faces.shape[1])])
    degree = np.maximum(np.bincount(e.ravel(), minlength=len(verts)), 1)[:, None]
    for _ in range(smooth):
        acc = np.zeros_like(w)
        for i in range(len(names)):
            acc[:, i] = (np.bincount(e[:, 0], w[e[:, 1], i], len(verts))
                         + np.bincount(e[:, 1], w[e[:, 0], i], len(verts)))
        w = .5 * w + .5 * acc / degree
    return names, limit(w)


def limit(w):
    """The four strongest joints per vertex, without the traces that the exporter would drop."""
    kept = np.zeros(w.shape, bool)
    np.put_along_axis(kept, np.argsort(-w, axis=1, kind="stable")[:, :4], True, 1)
    w = np.where(kept & (w > .004), w, 0)
    return w / w.sum(1, keepdims=True)
