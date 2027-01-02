"""Crack-free adaptive LODs for any parametric grid surface (terrain, glacier).

A right-triangulated irregular network is evaluated on the whole grid at once:
a vertex's error is the 3D distance to the midpoint of the hypotenuse it
splits, propagated to its parents, so any threshold yields a conforming mesh.
Because vertices on tile borders are shared array entries, both neighbours make
the same decision.  Coarser levels re-activate every LOD0 border vertex, which
locks borders: any mixture of levels in neighbouring tiles is watertight.
"""
import numpy as np
from .mesh import cross, vertex_normals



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
        for i, t in enumerate(thresholds[1:], 1):
            f = e.copy()
            f[::self.s, ::self.s] = np.inf
            self.active.append(((self._propagate(f) > t) & self.active[0]) | locked)
            self._refine_level(i, t * cw * 1.5, nrm, self.active[0], passes)
            self.active[i] &= self.active[i - 1]             # both sets are closed, so the overlap is conforming too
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

    def tile_errors(self, level, *, tile_local=False):
        """Measured maximum distance from LOD0 vertices to the level's surface, metres.

        A pattern search over the level surface, sampled on the working grid,
        gives an upper bound per vertex; the vertices that could be the worst of
        their tile are then measured exactly against the level's triangles.
        For independently selected terrain tiles, tile_local confines both the
        upper-bound search and exact distances to the owning tile. The default
        retains the whole-surface measurement for overlapping glacier shells.
        """
        s, out = self.s, np.zeros((self.R, self.C))
        if level == 0:
            return out
        a = self.approximation(level)
        r, c = np.nonzero(self.active[0] & ~self.active[level])
        p = self.p[r, c]
        rr, cc = r.copy(), c.copy()
        rlo, clo = r // s * s, c // s * s
        v = a[r, c] - p; best = (v * v).sum(-1)
        todo = np.arange(len(r))
        for step in (6, 3, 2, 1, 1):
            todo = todo[best[todo] > .04]
            r0, c0 = rr[todo], cc[todo]
            for dr in (-step, 0, step):
                for dc in (-step, 0, step):
                    if dr or dc:
                        if tile_local:
                            q = np.clip(r0 + dr, rlo[todo], rlo[todo] + s)
                            w = np.clip(c0 + dc, clo[todo], clo[todo] + s)
                        else:
                            q, w = np.clip(r0 + dr, 0, a.shape[0] - 1), np.clip(c0 + dc, 0, a.shape[1] - 1)
                        v = a[q, w] - p[todo]; d = (v * v).sum(-1)
                        k = d < best[todo]; t = todo[k]
                        best[t] = d[k]; rr[t] = q[k]; cc[t] = w[k]
        d = np.sqrt(best)
        ids, indices = self.triangles(level)
        tri = self.p.reshape(-1, 3)[indices]
        lo, hi = tri.min(1), tri.max(1)
        cuts = np.searchsorted(ids, np.arange(self.R * self.C + 1))
        tile = r // s * self.C + c // s                        # border samples are locked, so none lies between tiles
        order = np.argsort(tile, kind="stable")
        for k in np.split(order, np.flatnonzero(np.diff(tile[order])) + 1):
            if len(k):
                t = tile[k[0]]
                own = slice(cuts[t], cuts[t + 1]) if tile_local else slice(None)
                q, reach = p[k], d[k].max() + 1e-3
                near = ((lo[own] <= q.max(0) + reach) & (hi[own] >= q.min(0) - reach)).all(1)
                out[t // self.C, t % self.C] = measured_error(q, tri[own][near], d[k])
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


def point_triangle_distance(p, t):
    """Distances (P, T) from points (P, 3) to triangles (T, 3, 3)."""
    p = p[:, None].astype(np.float64); a, b, c = (t[None, :, i].astype(np.float64) for i in range(3))
    dot = lambda u, v: (u * v).sum(-1)
    best = np.full((p.shape[0], t.shape[0]), np.inf)
    for u, v in ((a, b), (b, c), (c, a)):
        e = v - u; w = p - u
        s = np.clip(dot(w, e) / np.maximum(dot(e, e), 1e-18), 0, 1)
        g = w - s[..., None] * e
        best = np.minimum(best, dot(g, g))
    n = cross(b - a, c - a); area = dot(n, n)
    inside = np.ones(best.shape, bool)
    for u, v in ((a, b), (b, c), (c, a)):
        inside &= dot(cross(v - u, p - u), n) >= 0
    plane = dot(p - a, n) ** 2 / np.maximum(area, 1e-18)
    return np.sqrt(np.where(inside & (area > 1e-18), np.minimum(plane, best), best))


def _nearest_triangle_distance(p, tri):
    """Exact minimum per point, bounding the distance matrix's triangle dimension."""
    if len(tri) <= 1024:
        return point_triangle_distance(p, tri).min(1)
    best = np.full(len(p), np.inf)
    for start in range(0, len(tri), 1024):
        np.minimum(best, point_triangle_distance(p, tri[start:start + 1024]).min(1), out=best)
    return best


def surface_distance(p, tri, bound=None, cell=40.0):
    """Exact distance from each point to the nearest triangle; ``bound`` are known upper limits."""
    out = np.zeros(len(p))
    if not len(p):
        return out
    lo, hi = tri.min(1), tri.max(1)
    key = np.floor(p[:, [0, 2]] / cell).astype(np.int64)
    _, group = np.unique(key, axis=0, return_inverse=True); group = group.reshape(-1)
    order = np.argsort(group, kind="stable"); cuts = np.flatnonzero(np.diff(group[order])) + 1
    for g in np.split(order, cuts):
        for part in np.split(g, range(256, len(g), 256)):
            q = p[part]; a, b = q.min(0), q.max(0)
            reach = 12.0 if bound is None else float(bound[part].max()) + 1e-3
            while True:
                k = ((lo <= b + reach) & (hi >= a - reach)).all(1)
                if k.any():
                    d = _nearest_triangle_distance(q, tri[k])
                    if bound is not None or d.max() <= reach:
                        break
                reach *= 3
            out[part] = d
    return out


def measured_error(p, tri, bound=None):
    """Largest exact distance from the points to the surface.  Points whose bound cannot win are skipped."""
    if bound is None:
        return float(surface_distance(p, tri).max())
    o = np.argsort(-bound, kind="stable")[:48]
    top = float(surface_distance(p[o], tri, bound[o]).max()) if len(o) else 0.0
    k = np.flatnonzero(bound > top)
    return max(top, float(surface_distance(p[k], tri, bound[k]).max())) if len(k) else top
