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


def cross(a, b):
    """np.cross of (..., 3) arrays, to the last bit. NumPy moves axes about first, and that costs more than the sum itself for a few corners."""
    a, b = np.asarray(a), np.asarray(b)
    x, y, z = a[..., 0], a[..., 1], a[..., 2]; u, v, w = b[..., 0], b[..., 1], b[..., 2]
    first = y * w - z * v; out = np.empty(np.shape(first) + (3,), first.dtype)
    out[..., 0], out[..., 1], out[..., 2] = first, z * u - x * w, x * v - y * u
    return out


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
    # Bound temporary vertex gathers and cross products, but keep the
    # full ordered face array for the original deterministic accumulation.
    fn = np.empty((len(tri), 3), np.float64)
    for start in range(0, len(tri), 65536):
        end = min(start + 65536, len(tri))
        t = tri[start:end]
        a = q[t[:, 0]]
        fn[start:end] = np.cross(q[t[:, 1]] - a, q[t[:, 2]] - a)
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


def creases(mesh, count, keep, degrees=40.0):
    """Give broken rock its edges: where the faces round a vertex turn by more than ``degrees`` (one angle, or one for each
    vertex), they get normals of their own.

    Works on the first ``count`` vertices.  Vertices on the rim of the mesh and those marked in ``keep`` stay single, so
    neighbouring tiles still share them to the last bit.  No position changes, so surfaces stay closed.
    """
    p, tri, W = mesh.positions, mesh.indices.astype(np.int64), len(mesh.positions)
    q = p.astype(np.float64); face = np.cross(q[tri[:, 1]] - q[tri[:, 0]], q[tri[:, 2]] - q[tri[:, 0]])
    flat = face / np.maximum(np.sqrt((face * face).sum(1, keepdims=True)), 1e-12)
    e = np.sort(tri[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2), 1)
    key, use = np.unique(e[:, 0] * W + e[:, 1], return_counts=True); rim = key[use == 1]
    fixed = keep.copy(); fixed[count:] = True; fixed[rim // W] = True; fixed[rim % W] = True
    v = tri.reshape(-1); corner = np.flatnonzero(~fixed[v]); corner = corner[np.argsort(v[corner], kind="stable")]
    if not len(corner):
        return
    own, f = v[corner], corner // 3
    first = np.flatnonzero(np.r_[True, own[1:] != own[:-1]]); size = np.diff(np.r_[first, len(own)])
    start, size = np.repeat(first, size), np.repeat(size, size)
    total, sharp, limit = np.zeros((len(corner), 3)), np.zeros(len(corner), bool), np.cos(np.radians(np.broadcast_to(degrees, W)))[own]
    for k in range(int(size.max())):                                    # every face round the vertex of each corner
        i = np.flatnonzero(size > k); g = f[start[i] + k]
        near = (flat[f[i]] * flat[g]).sum(1) > limit[i]
        total[i[near]] += face[g[near]]; sharp[i[~near]] = True
    split = np.zeros(W, bool); split[own[sharp]] = True
    i = np.flatnonzero(split[own])
    if not len(i):
        return
    n = np.rint(16 * total[i] / np.maximum(np.sqrt((total[i] ** 2).sum(1, keepdims=True)), 1e-12)).astype(np.int64)
    row, back = np.unique(np.concatenate([own[i, None], n], 1), axis=0, return_inverse=True)     # corners within a few degrees share
    lead = np.r_[True, row[1:, 0] != row[:-1, 0]]; place = np.where(lead, row[:, 0], W - 1 + np.cumsum(~lead))
    out = v.copy(); out[corner[i]] = place[back.reshape(-1)]; extra = row[~lead, 0]
    mesh.indices = out.reshape(-1, 3).astype(np.uint32)
    mesh.positions, mesh.normals, mesh.uvs, mesh.colors = (np.concatenate([a, a[extra]]) for a in (p, mesh.normals, mesh.uvs, mesh.colors))
    mesh.normals[place] = unit(row[:, 1:])
