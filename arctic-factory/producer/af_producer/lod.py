"""Crack-free adaptive LODs for any parametric grid surface (terrain, glacier).

A right-triangulated irregular network is evaluated on the whole grid at once:
a vertex's error is the 3D distance to the midpoint of the hypotenuse it
splits, propagated to its parents, so any threshold yields a conforming mesh.
Because vertices on tile borders are shared array entries, both neighbours make
the same decision.  Coarser levels re-activate every LOD0 border vertex, which
locks borders: any mixture of levels in neighbouring tiles is watertight.
"""
import numpy as np
from .mesh import vertex_normals



class GridLod:
    """positions: (R*s+1, C*s+1, 3); ``s`` cells per tile, a power of two."""

    def __init__(self, positions, tile):
        self.p, self.s = positions, tile
        self.R, self.C = (positions.shape[0] - 1) // tile, (positions.shape[1] - 1) // tile
        if tile & (tile - 1) or self.R * tile + 1 != positions.shape[0] or self.C * tile + 1 != positions.shape[1]:
            raise ValueError("grid must hold whole power-of-two tiles")

    # -- hierarchy ----------------------------------------------------------
    @staticmethod
    def _main(shape):
        """True where a square's hypotenuse runs (r,c)-(r+1,c+1)."""
        return (np.add.outer(np.arange(shape[0]), np.arange(shape[1])) & 1) == 0

    def _midpoint_error(self, p, normal=None):
        e = np.zeros(p.shape[:2], np.float32)

        def size(v, nv):
            if nv is None:
                return np.sqrt((v * v).sum(-1))
            # distance off the surface matters, sliding within it mostly does not
            return np.abs((v * nv).sum(-1)) + np.float32(.12) * np.sqrt((v * v).sum(-1))

        def put(dst, a, b, m, nv):
            dst[...] = size(m - (a + b) * np.float32(.5), nv)
        N = (lambda *k: None) if normal is None else (lambda *k: normal[k])
        s = self.s
        while s >= 2:
            h = s // 2
            q = p[::s, ::s]
            put(e[::s, h::s], q[:, :-1], q[:, 1:], p[::s, h::s], N(slice(None, None, s), slice(h, None, s)))
            put(e[h::s, ::s], q[:-1], q[1:], p[h::s, ::s], N(slice(h, None, s), slice(None, None, s)))
            main = self._main((q.shape[0] - 1, q.shape[1] - 1))[..., None]
            mid = np.where(main, q[:-1, :-1] + q[1:, 1:], q[1:, :-1] + q[:-1, 1:]) * np.float32(.5)
            v = p[h::s, h::s] - mid
            e[h::s, h::s] = size(v, N(slice(h, None, s), slice(h, None, s)))
            s = h
        return e

    def _propagate(self, e):
        """Make every vertex at least as important as the vertices relying on it."""
        s = 2
        while s <= self.s:
            h = s // 2
            c = e[h::s, h::s]
            row, col = e[::s, h::s], e[h::s, ::s]
            for m in (row[:-1], row[1:], col[:, :-1], col[:, 1:]):
                np.maximum(c, m, out=c)
            if s < self.s:
                main = self._main(c.shape)
                q = e[::s, ::s]
                a, b = np.where(main, c, 0), np.where(main, 0, c)
                # off-diagonal corners are the right angles of both halves
                np.maximum(q[:-1, 1:], a, out=q[:-1, 1:]); np.maximum(q[1:, :-1], a, out=q[1:, :-1])
                np.maximum(q[:-1, :-1], b, out=q[:-1, :-1]); np.maximum(q[1:, 1:], b, out=q[1:, 1:])
            s *= 2
        return e

    def build(self, thresholds, weight=None, attributes=None, relax=.5, passes=2):
        """Active-vertex masks per level.

        ``weight`` scales local thresholds; ``attributes`` (rows, cols, k),
        scaled to metres, adds sensitivity to surface masks.
        """
        nrm = self.grid_normals()
        e = self._midpoint_error(self.p, nrm)
        if attributes is not None:
            e = np.maximum(e, self._midpoint_error(attributes))
        if weight is not None:
            e = e / weight
        e[::self.s, ::self.s] = np.inf
        e = self._propagate(e)
        self.active = [e > thresholds[0]]
        w = np.float32(1) if weight is None else weight
        self._refine_level(0, thresholds[0] * w * 2, nrm, None, 1)
        border = np.zeros_like(self.active[0]); border[::self.s] = True; border[:, ::self.s] = True
        locked = self._propagate(np.where(border & self.active[0], np.float32(1), np.float32(0))) > 0
        # hidden regions are relaxed less aggressively in the coarse levels
        cw = np.float32(1) if weight is None else weight ** np.float32(relax)
        cw = np.minimum(cw, 2.5)
        e = e * w / cw if weight is not None else e
        e[::self.s, ::self.s] = np.inf
        e = self._propagate(e)
        for i, t in enumerate(thresholds[1:], 1):
            self.active.append(((e > t) & self.active[0]) | locked)
            self._refine_level(i, t * cw * 1.5, nrm, self.active[0], passes)
        return self

    def _refine_level(self, level, tolerance, nrm, within, passes):
        """Activate samples whose accumulated deviation still exceeds tolerance."""
        for _ in range(passes):
            v = self.p - self.approximation(level)
            bad = np.abs((v * nrm).sum(-1)) > tolerance
            if within is not None:
                bad &= within
            if not bad.any():
                break
            self.active[level] |= self._propagate(bad.astype(np.float32)) > 0
            if within is not None:
                self.active[level] &= within

    def grid_normals(self):
        a = np.empty_like(self.p); b = np.empty_like(self.p); p = self.p
        a[1:-1] = p[2:] - p[:-2]; a[0] = p[1] - p[0]; a[-1] = p[-1] - p[-2]
        b[:, 1:-1] = p[:, 2:] - p[:, :-2]; b[:, 0] = p[:, 1] - p[:, 0]; b[:, -1] = p[:, -1] - p[:, -2]
        n = np.stack([a[..., 1] * b[..., 2] - a[..., 2] * b[..., 1], a[..., 2] * b[..., 0] - a[..., 0] * b[..., 2],
                      a[..., 0] * b[..., 1] - a[..., 1] * b[..., 0]], -1)
        return n / (np.sqrt((n * n).sum(-1, keepdims=True)) + np.float32(1e-9))

    def approximation(self, level):
        """Level surface evaluated at every grid sample (exact linear interpolation)."""
        a, act = self.p.copy(), self.active[level]
        s = self.s
        while s >= 2:
            h = s // 2
            q = a[::s, ::s]
            main = self._main((q.shape[0] - 1, q.shape[1] - 1))[..., None]
            for dst, k, v in (
                    (a[::s, h::s], act[::s, h::s], (q[:, :-1] + q[:, 1:]) * np.float32(.5)),
                    (a[h::s, ::s], act[h::s, ::s], (q[:-1] + q[1:]) * np.float32(.5)),
                    (a[h::s, h::s], act[h::s, h::s],
                     np.where(main, q[:-1, :-1] + q[1:, 1:], q[1:, :-1] + q[:-1, 1:]) * np.float32(.5))):
                np.copyto(dst, v, where=~k[..., None])
            s = h
        return a

    def tile_errors(self, level):
        """Measured maximum distance from LOD0 vertices to the level's surface, metres.

        For each vertex a pattern search over the level surface (sampled on the
        working grid) starts at equal parameters and walks to nearer points, so
        the result is a true distance to points on the surface, never too small.
        """
        s, out = self.s, np.zeros((self.R, self.C))
        if level == 0:
            return out
        a = self.approximation(level)
        r, c = np.nonzero(self.active[0] & ~self.active[level])
        p = self.p[r, c]
        rr, cc = r.copy(), c.copy()
        v = a[r, c] - p; best = (v * v).sum(-1)
        todo = np.arange(len(r))
        for step in (6, 3, 2, 1, 1):
            todo = todo[best[todo] > .04]
            r0, c0 = rr[todo], cc[todo]
            for dr in (-step, 0, step):
                for dc in (-step, 0, step):
                    if dr or dc:
                        q, w = np.clip(r0 + dr, 0, a.shape[0] - 1), np.clip(c0 + dc, 0, a.shape[1] - 1)
                        v = a[q, w] - p[todo]; d = (v * v).sum(-1)
                        k = d < best[todo]; t = todo[k]
                        best[t] = d[k]; rr[t] = q[k]; cc[t] = w[k]
        d = np.sqrt(best)
        for er in (r // s, np.maximum((r - 1) // s, 0)):       # border samples count for both tiles
            for ec in (c // s, np.maximum((c - 1) // s, 0)):
                np.maximum.at(out, (np.minimum(er, self.R - 1), np.minimum(ec, self.C - 1)), d)
        return out

    def triangles(self, level):
        """(tile id per triangle, global vertex ids (M,3)) in deterministic order."""
        W, act = self.p.shape[1], self.active[level].ravel()
        r, c = np.meshgrid(np.arange(self.R), np.arange(self.C), indexing="ij")
        r, c = r.ravel(), c.ravel(); s = self.s
        v00, v01 = r * s * W + c * s, r * s * W + c * s + s
        v10, v11 = v00 + s * W, v01 + s * W
        main = ((r + c) & 1) == 0
        tid = np.arange(self.R * self.C)
        # (hypotenuse start, hypotenuse end, apex), all counter-clockwise from +Y
        t1 = np.where(main[:, None], np.stack([v11, v00, v10], 1), np.stack([v01, v10, v11], 1))
        t2 = np.where(main[:, None], np.stack([v00, v11, v01], 1), np.stack([v10, v01, v00], 1))
        tri, ids = np.concatenate([t1, t2]), np.concatenate([tid, tid])
        done, dids = [], []
        for _ in range(2 * int(np.log2(s))):
            m = (tri[:, 0] + tri[:, 1]) // 2
            k = act[m]
            done.append(tri[~k]); dids.append(ids[~k])
            t, mm, ii = tri[k], m[k], ids[k]
            tri = np.concatenate([np.stack([t[:, 2], t[:, 0], mm], 1), np.stack([t[:, 1], t[:, 2], mm], 1)])
            ids = np.concatenate([ii, ii])
        done.append(tri); dids.append(ids)
        tri, ids = np.concatenate(done), np.concatenate(dids)
        o = np.argsort(ids, kind="stable")
        return ids[o], tri[o]

    def meshes(self, level, make):
        """Yield (row, col, mesh) with ``make(global_ids, local_triangles)``."""
        ids, tri = self.triangles(level)
        cuts = np.searchsorted(ids, np.arange(self.R * self.C + 1))
        for t in range(self.R * self.C):
            g = tri[cuts[t]:cuts[t + 1]]
            if not len(g):
                continue
            verts, inv = np.unique(g, return_inverse=True)
            yield t // self.C, t % self.C, make(verts, inv.reshape(-1, 3))

    def normals(self):
        """Global LOD0 mesh normals; shared by every tile and every level."""
        _, tri = self.triangles(0)
        n = self.p.shape[0] * self.p.shape[1]
        return vertex_normals(self.p.reshape(-1, 3), tri, n)
