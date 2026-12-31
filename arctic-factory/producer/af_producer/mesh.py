"""Runtime-space triangle mesh container and basic checks."""
from dataclasses import dataclass, field
import numpy as np


@dataclass
class Mesh:
    positions: np.ndarray
    normals: np.ndarray
    uvs: np.ndarray
    indices: np.ndarray
    material: str
    colors: np.ndarray | None = None
    name: str = ""
    extras: dict = field(default_factory=dict)
    tints: np.ndarray | None = None

    def __post_init__(self):
        self.positions = np.ascontiguousarray(self.positions, np.float32)
        self.normals = np.ascontiguousarray(self.normals, np.float32)
        self.uvs = np.ascontiguousarray(self.uvs, np.float32)
        self.indices = np.ascontiguousarray(self.indices, np.uint32).reshape(-1, 3)
        if self.colors is not None:
            self.colors = np.ascontiguousarray(self.colors, np.uint8)
        if self.tints is not None:
            self.tints = np.ascontiguousarray(self.tints, np.uint8)

    @property
    def bounds(self):
        return [self.positions.min(0).tolist(), self.positions.max(0).tolist()]


def unit(v):
    v = np.asarray(v, np.float64)
    n = np.linalg.norm(v, axis=-1, keepdims=True)
    out = np.where(n > 1e-12, v / np.maximum(n, 1e-12), [0.0, 1.0, 0.0]).astype(np.float32)
    # a second float32 pass keeps |n| within 1e-6 of one
    return out / np.sqrt((out * out).sum(-1, keepdims=True))


def vertex_normals(p, tri, count=None):
    """Area-weighted normals accumulated in a fixed order (deterministic)."""
    count = len(p) if count is None else count
    q = p.astype(np.float64)
    a, b, c = q[tri[:, 0]], q[tri[:, 1]], q[tri[:, 2]]
    fn = np.cross(b - a, c - a)
    out = np.zeros((count, 3))
    for k in range(3):
        for j in range(3):
            out[:, k] += np.bincount(tri[:, j], fn[:, k], count)
    return unit(out)


def edge_use(tri):
    """(boundary edges, non-manifold edges, inconsistently wound edges)."""
    t = tri.astype(np.int64)
    e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
    n = int(t.max()) + 1
    fwd = e[:, 0] * n + e[:, 1]
    _, directed = np.unique(fwd, return_counts=True)
    lo, hi = e.min(1), e.max(1)
    _, c = np.unique(lo * n + hi, return_counts=True)
    return int((c == 1).sum()), int((c > 2).sum()), int((directed > 1).sum())


def signed_volume(p, tri):
    q = p.astype(np.float64)
    return float(np.einsum("ij,ij->i", q[tri[:, 0]], np.cross(q[tri[:, 1]], q[tri[:, 2]])).sum() / 6)
