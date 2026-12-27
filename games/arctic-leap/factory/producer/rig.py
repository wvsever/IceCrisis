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


def align(a, b):
    """Smallest rotation taking direction a to direction b."""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    v, c = np.cross(a, b), float(a @ b)
    if c < -.99999:
        raise ValueError("Opposite limb directions are ambiguous")
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c)


def two_bone(root, target, la, lb, pole):
    """Middle joint and reachable end for a two-segment limb bending toward pole."""
    d = target - root
    dist = np.linalg.norm(d)
    axis = d / dist
    dist = np.clip(dist, abs(la - lb) * 1.02 + 1e-4, (la + lb) * .998)
    along = (la * la - lb * lb + dist * dist) / (2 * dist)
    side = pole - (pole @ axis) * axis
    side /= np.linalg.norm(side)
    return root + axis * along + side * np.sqrt(max(la * la - along * along, 0)), root + axis * dist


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
    cut = np.sort(w, axis=1)[:, -4][:, None]
    w = np.where((w >= cut) & (w > .004), w, 0)
    return w / w.sum(1, keepdims=True)
