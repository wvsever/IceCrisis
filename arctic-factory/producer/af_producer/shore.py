"""Foreshore detail: locally refined tiles and angular boulders, inside the terrain GLB.

The 3.9 m working grid cannot hold what a bear or a landing boat sees from ten
metres.  Around the shore landings LOD0 triangles are split down to a target
edge length and broken into blocks.  Every step depends only on an edge's end
points or a vertex position, so tiles that share a border make the same border;
coarser levels split nothing but those border edges, which keeps all mixtures
of levels closed.
"""
import numpy as np
from .fields import F, smoothstep, perlin, facets
from .mesh import vertex_normals

REACH, CORE = 175.0, 115.0         # metres from a landing: detail ends, detail is full
TOP = 48.0                         # metres above the sea where detail ends


class Shore:
    """``landings``: (n, 3) anchor positions; ``edge``: target edge length in metres."""

    def __init__(self, landings, edge, seed):
        self.at, self.edge, self.seed = np.asarray(landings, F).reshape(-1, 3), F(edge), seed + 900

    def distance(self, p):
        d = np.full(len(p), F(1e9))
        for x, _, z in self.at:
            dx, dz = p[:, 0] - x, p[:, 2] - z
            d = np.minimum(d, dx * dx + dz * dz)
        return np.sqrt(d)

    def weight(self, p):
        """1 on the shore near a landing, 0 where the terrain stays untouched."""
        y = p[:, 1]
        return smoothstep(REACH, CORE, self.distance(p)) * smoothstep(TOP, TOP * .55, y) * smoothstep(-9, -3, y)

    def split(self, p, tri, border_only, cols):
        """Split long edges until none is left; ``cols`` are per-vertex arrays to average along."""
        for _ in range(6):
            e = np.sort(tri[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2), 1).astype(np.int64)
            n = len(p)
            key, inv, use = np.unique(e[:, 0] * n + e[:, 1], return_inverse=True, return_counts=True)
            inv = inv.reshape(-1, 3); a, b = key // n, key % n
            v = p[a] - p[b]; length = np.sqrt((v * v).sum(1)); w = self.weight((p[a] + p[b]) * F(.5))
            long = (w > .02) & (length > self.edge * F(1.4) * (1 + 3 * (1 - w)))
            rim = use == 1
            if border_only:
                long &= rim
            else:                                            # a split triangle also splits its longest side: no slivers
                hit = long[inv].any(1)
                longest = inv[np.arange(len(inv)), np.argmax(length[inv], 1)][hit]
                long[longest[~rim[longest]]] = True
            if not long.any():
                break
            mid = np.full(len(key), -1); mid[long] = n + np.arange(int(long.sum()))
            i, j = a[long], b[long]
            p = np.concatenate([p, (p[i] + p[j]) * F(.5)])
            cols = [np.concatenate([c, ((c[i].astype(np.int32) + c[j] + 1) // 2).astype(np.uint8) if c.dtype == np.uint8
                                    else (c[i] + c[j]) * F(.5)]) for c in cols]
            m = mid[inv]; k = (m >= 0).sum(1); out = [tri[k == 0]]
            t, q = tri[k == 3], m[k == 3]
            out += [np.stack(s, 1) for s in ((t[:, 0], q[:, 0], q[:, 2]), (q[:, 0], t[:, 1], q[:, 1]),
                                             (q[:, 2], q[:, 1], t[:, 2]), (q[:, 0], q[:, 1], q[:, 2]))]
            for r in range(3):                               # rotate the split side to the front
                o = [r, (r + 1) % 3, (r + 2) % 3]
                s = (k == 1) & (m[:, r] >= 0); t, q = tri[s][:, o], m[s][:, r]
                out += [np.stack([t[:, 0], q, t[:, 2]], 1), np.stack([q, t[:, 1], t[:, 2]], 1)]
                s = (k == 2) & (m[:, o[2]] < 0); t, q = tri[s][:, o], m[s][:, o]
                out += [np.stack([q[:, 0], t[:, 1], q[:, 1]], 1), np.stack([t[:, 0], q[:, 0], q[:, 1]], 1),
                        np.stack([t[:, 0], q[:, 1], t[:, 2]], 1)]
            tri = np.concatenate(out)
        return p, tri, cols

    def displace(self, p, n):
        """Break the surface into tilted blocks.  Uses exactly rounded operations only."""
        w = self.weight(p); k = np.flatnonzero(w > 0)
        if not len(k):
            return p
        x, y, z = p[k].T
        s = self.seed
        x, z = x + 2.2 * perlin(x / 13, z / 13, s) + F(.45) * y, z + 2.2 * perlin(x / 13, z / 13, s + 1) - F(.3) * y
        o1, t1, g1 = facets(x / 11, z / 8, s + 2, 1.0)
        o2, t2, g2 = facets(x / F(4.6), z / F(3.7), s + 3, 1.0)
        rough = F(.45) + F(.55) * smoothstep(-.25, .35, perlin(x / 47, z / 47, s + 4))
        # blocks sink towards their joints, or every step would become a row of teeth at this edge length
        h = (1.5 * o1 + 2.4 * t1 + F(.9)) * smoothstep(0, .24, g1) - F(.9) + ((.6 * o2 + 1.2 * t2 + F(.35)) * smoothstep(0, .3, g2) - F(.35)) * rough
        calm = F(.3) + F(.7) * smoothstep(12, 34, self.distance(p[k]))     # a place to step ashore
        out = p.copy()
        out[k] += (h * w[k] * calm)[:, None] * n[k]
        return out


def refine_levels(levels, shore):
    """Refine all meshes of all levels in place; returns the names of the parts that changed."""
    changed, before = set(), []
    for k, meshes in enumerate(levels):
        for m in meshes:
            if not (shore.weight(m.positions) > 0).any():
                continue
            p, tri, (n, uv, c) = shore.split(m.positions, m.indices, k > 0, [m.normals, m.uvs, m.colors])
            new = slice(len(m.positions), None)             # old normals keep their exact bits
            n = n.copy(); n[new] /= np.sqrt((n[new] * n[new]).sum(1, keepdims=True))
            q = shore.displace(p, n)
            m.positions, m.indices, m.uvs, m.colors, m.normals = np.ascontiguousarray(q), tri.astype(np.uint32), uv, c, n
            before.append((k, m, shore.weight(p) > 0)); changed.add(m.name.rsplit("/", 1)[0])
    fine = [(m, w) for k, m, w in before if k == 0]
    if not fine:
        return changed
    # one set of normals for the welded LOD0 surface, looked up by position in every tile and level
    void = lambda a: np.ascontiguousarray(a + F(0)).view("V12").ravel()
    keys, inv = np.unique(np.concatenate([void(m.positions) for m, _ in fine]), return_inverse=True)
    off = np.cumsum([0] + [len(m.positions) for m, _ in fine])
    tri = inv.reshape(-1)[np.concatenate([m.indices.astype(np.int64) + o for (m, _), o in zip(fine, off)])]
    first = np.frombuffer(keys.tobytes(), F).reshape(-1, 3)
    normal = vertex_normals(first, tri)
    for _, m, w in before:
        i = np.searchsorted(keys, void(m.positions[w]))
        if not (keys[np.minimum(i, len(keys) - 1)] == void(m.positions[w])).all():
            raise RuntimeError(f"{m.name}: a vertex is not part of LOD0")
        m.normals = m.normals.copy(); m.normals[w] = normal[i]
    return changed


def _block():
    """Cube with split edges and faces: 26 directions, 48 outward triangles."""
    v = np.array([(x, y, z) for x in (-1, 0, 1) for y in (-1, 0, 1) for z in (-1, 0, 1) if x or y or z], np.int64)
    at = {tuple(a): i for i, a in enumerate(v.tolist())}
    tri = []
    for axis in range(3):
        a, b = (axis + 1) % 3, (axis + 2) % 3
        for s in (-1, 1):
            def corner(i, j):
                c = [0, 0, 0]; c[axis], c[a], c[b] = s, i, j
                return at[tuple(c)]
            for i in (-1, 0):
                for j in (-1, 0):
                    q = [corner(i, j), corner(i + 1, j), corner(i + 1, j + 1), corner(i, j + 1)]
                    q = q if s > 0 else q[::-1]
                    tri += [[q[0], q[1], q[2]], [q[0], q[2], q[3]]] if i == j else [[q[1], q[2], q[3]], [q[1], q[3], q[0]]]
    return v.astype(F), np.array(tri)


def boulders(t, shore, counts, seed):
    """Deterministic blocks on shores and debris: list of (x, z, shape about the ground there, triangles)."""
    if not sum(counts):
        return []
    rng = np.random.Generator(np.random.PCG64(seed + 950))
    from .terrain import centreline, X0, Z0
    spots = []
    near, far = counts
    # beside the landings: many small blocks, a few as tall as a bear
    for x, _, z in shore.at:
        r = 160 * np.sqrt(rng.random(near * 5)); a = rng.random(near * 5) * 2 * np.pi
        px, pz = x + r * np.cos(a), z + r * np.sin(a)
        size = .42 * (1 - rng.random(near * 5)) ** (-1 / 1.9)
        spots.append((px, pz, np.minimum(size, 3.4), np.full(len(px), near)))
    # fans, screes and gentle shores along the whole channel: larger blocks
    n = far * 60
    pz = rng.uniform(-6900, 700, n); px = centreline(pz) + rng.choice([-1, 1], n) * rng.uniform(330, 1150, n)
    spots.append((px, pz, np.minimum(1.5 * (1 - rng.random(n)) ** (-1 / 2.1), 7.5), np.full(n, far)))
    base, tri = _block()
    out = []
    for px, pz, size, want in spots:
        y = t.height_at(px, pz)
        e = 3.0
        gx = (t.height_at(px + e, pz) - t.height_at(px - e, pz)) / (2 * e); gz = (t.height_at(px, pz + e) - t.height_at(px, pz - e)) / (2 * e)
        slope = np.sqrt(gx * gx + gz * gz)
        r, c = np.round((pz - Z0) / t.d).astype(int), np.round((px - X0) / t.d).astype(int)
        inside = (r > 1) & (c > 1) & (r < t.n - 1) & (c < t.n - 1)
        r, c = np.clip(r, 0, t.n), np.clip(c, 0, t.n)
        patch = perlin(px / 38, pz / 38, seed + 951)
        loose = np.maximum(t.talus[r, c], (y < 26) * .8) * (slope < .85)
        clear = shore.distance(np.stack([px, y, pz], 1).astype(F)) > 9 + 2 * size
        ok = inside & clear & (y > .4) & (y < 150) & (loose + .45 * patch > .55) & (t.masks[r, c, 0] < 150)
        pick = np.flatnonzero(ok)[:int(want[0])]
        for i in pick:
            m = rng.normal(size=(9, 3)); m /= np.linalg.norm(m, axis=1, keepdims=True)      # cutting planes
            box = np.concatenate([np.eye(3), -np.eye(3)])
            planes = np.concatenate([box, m]); h = np.concatenate([rng.uniform(.62, 1.0, 6), rng.uniform(.66, 1.05, 9)])
            d = base + rng.uniform(-.22, .22, base.shape); d /= np.linalg.norm(d, axis=1, keepdims=True)
            shape = d * (h[None] / np.maximum(d @ planes.T, 1e-3)).min(1)[:, None]
            shape = shape * rng.uniform(.7, 1.3, 3) * np.array([1, .8, 1])
            q, up = np.linalg.qr(rng.normal(size=(3, 3)))
            tilt = np.eye(3) * .75 + .25 * q; a = rng.uniform(0, 2 * np.pi)
            yaw = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])
            shape = shape @ tilt.T @ yaw.T * (size[i] * .5)
            shape[:, 1] += size[i] * .5 * (rng.uniform(.15, .5) - .5 * slope[i])                # partly buried
            out.append((px[i], pz[i], shape.astype(F), tri if np.linalg.det(tilt) > 0 else tri[:, ::-1]))
    return out


def add_boulders(meshes, blocks, t, tile_metres):
    """Set each block on the refined ground of the LOD0 tile that holds its centre; returns how many were kept."""
    from .terrain import SIZE, TILES, X0, Z0
    step, by, kept = SIZE / TILES, {}, 0
    for b in blocks:
        by.setdefault((int((b[0] - X0) // step), int((b[1] - Z0) // step)), []).append(b)
    names = {m.name.split("/")[1]: m for m in meshes}
    for (ix, iz), items in sorted(by.items()):
        m = names[f"tile_{ix:02d}_{iz:02d}"]; off = len(m.positions)
        P, N, U, C, T = [m.positions], [m.normals], [m.uvs], [m.colors], [m.indices.astype(np.int64)]
        ground = m.positions[m.indices].astype(np.float64); lo, hi = ground.min(1), ground.max(1)
        for x, z, p, tri in items:
            y = _ground(ground[(lo[:, 0] <= x) & (hi[:, 0] >= x) & (lo[:, 2] <= z) & (hi[:, 2] >= z)], x, z)
            if not y > .25:
                continue
            p = p + np.array([x, y, z], F); kept += 1
            low = smoothstep(p[:, 1].min(), p[:, 1].min() + .75 * np.ptp(p[:, 1]), p[:, 1])
            r, c = int(round((z - Z0) / t.d)), int(round((x - X0) / t.d))
            mask = np.tile(t.masks[r, c].astype(F), (len(p), 1))
            mask[:, 0] *= F(.3); mask[:, 1] = 255 * (F(.45) + F(.5) * low)
            mask[:, 2] = 255 * smoothstep(4.0, .3, p[:, 1]); mask[:, 3] = 0
            P.append(p); N.append(vertex_normals(p, tri)); C.append((mask + F(.5)).astype(np.uint8)); T.append(tri + off)
            U.append((p[:, [0, 2]] / F(tile_metres)).astype(F)); off += len(p)
        m.positions, m.normals, m.uvs, m.colors = (np.concatenate(a) for a in (P, N, U, C))
        m.indices = np.concatenate(T).astype(np.uint32)
    return kept


def _ground(t, x, z):
    """Highest crossing of the vertical through (x, z) with the triangles, or -inf."""
    a, b, c = t[:, 0], t[:, 1], t[:, 2]
    det = (b[:, 0] - a[:, 0]) * (c[:, 2] - a[:, 2]) - (c[:, 0] - a[:, 0]) * (b[:, 2] - a[:, 2])
    k = np.abs(det) > 1e-9; a, b, c, det = a[k], b[k], c[k], det[k]
    u = ((x - a[:, 0]) * (c[:, 2] - a[:, 2]) - (c[:, 0] - a[:, 0]) * (z - a[:, 2])) / det
    v = ((b[:, 0] - a[:, 0]) * (z - a[:, 2]) - (x - a[:, 0]) * (b[:, 2] - a[:, 2])) / det
    y = (a[:, 1] + u * (b[:, 1] - a[:, 1]) + v * (c[:, 1] - a[:, 1]))[(u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6)]
    return y.max() if len(y) else -np.inf
