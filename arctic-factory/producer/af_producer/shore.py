"""Foreshore detail: locally refined tiles and broken stones, inside the terrain GLB.

The 3.9 m working grid cannot hold what a bear or a landing boat sees from ten
metres.  Around the shore landings LOD0 triangles are bent into a smooth
surface, carved into jointed rock and split wherever straight edges
would miss that relief by more than a hand's breadth or two.  Every step depends only on an edge's end
points or a vertex position, so tiles that share a border make the same border;
coarser levels split nothing but those border edges, which keeps all mixtures
of levels closed.
"""
import numpy as np
from .fields import F, smoothstep, perlin, facets, joints
from .ledges import covered
from .mesh import edge_use, vertex_normals

# (x, z) along the bench on the outer coast where games let people walk: seen from 30 m and more, so coarser than the landings.
# AF-LANDSCAPE-005 has its station at YARD, where the ground keeps its level
YARD = (1872.0, 345.0)
COAST = ((1710.0, 320.0), YARD, (2030.0, 340.0), (2130.0, 330.0))
REACH, CORE = 175.0, 115.0         # metres from a landing: detail ends, detail is full
TOP = 48.0                         # metres above the sea where detail ends
MISS = .105                        # of the target edge: how far the mesh may miss the relief


class Shore:
    """``landings``: (n, 3) anchor positions; ``edge``: target edge length in metres; ``coast``: further places, (n, 2)."""

    def __init__(self, landings, edge, seed, coast=()):
        self.at, self.edge, self.seed = np.asarray(landings, F).reshape(-1, 3)[:, ::2], F(edge), seed + 900
        self.all = np.concatenate([self.at, np.asarray(coast, F).reshape(-1, 2)])

    def distance(self, p, at=None):
        d = np.full(len(p), F(1e9))
        for x, z in self.all if at is None else at:
            dx, dz = p[:, 0] - x, p[:, 2] - z
            d = np.minimum(d, dx * dx + dz * dz)
        return np.sqrt(d)

    def weight(self, p):
        """1 on the shore near a landing, 0 where the terrain stays untouched."""
        y = p[:, 1]
        return smoothstep(REACH, CORE, self.distance(p)) * smoothstep(TOP, TOP * .55, y) * smoothstep(-9, -3, y)

    def coarse(self, a, b):
        """Which edges between points a and b still miss the relief?  Symmetric to the last bit in a and b."""
        q = F(.25); mid = (a + b) * F(.5); w = self.weight(mid); d = a - b; length = np.sqrt((d * d).sum(1))
        edge = np.where(self.distance(mid, self.at) < REACH, self.edge,
                        self.edge * (F(.9) + F(1.2) * smoothstep(18, 40, self.distance(mid, [YARD]))))      # fine where the station stands
        long = (w > .02) & (length > edge * F(1.4) * (1 + 3 * (1 - w) + 6 * covered(mid)))
        k = np.flatnonzero((w > .02) & ~long & (length > edge * F(.38)))
        a, b = a[k], b[k]; ha, hb = self.relief(a), self.relief(b)
        miss = np.maximum(np.abs(self.relief(mid[k]) - (ha + hb) * F(.5)),
                          np.maximum(np.abs(self.relief(a * (1 - q) + b * q) - (ha * (1 - q) + hb * q)),
                                     np.abs(self.relief(a * q + b * (1 - q)) - (ha * q + hb * (1 - q)))))
        # nobody sees the bed below the tide, nor small steps where the detail ends
        long[k] = miss > edge[k] * F(MISS) * (1 + 6 * smoothstep(0, -1.5, mid[k, 1]) + 5 * (1 - w[k]) + 14 * covered(mid[k]))
        return long, length

    def split(self, p, tri, border_only, cols, normals=None):
        """Split edges until the relief fits; ``cols`` are per-vertex arrays to average along.

        With ``normals`` (returned last) new vertices leave the chord for the curve that meets both end normals.
        """
        n = normals if normals is not None else np.tile(F([0, 1, 0]), (len(p), 1))
        for _ in range(8):
            e = np.sort(tri[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2), 1).astype(np.int64)
            count = len(p)
            key, inv, use = np.unique(e[:, 0] * count + e[:, 1], return_inverse=True, return_counts=True)
            inv = inv.reshape(-1, 3); a, b = key // count, key % count
            long, length = self.coarse(p[a], p[b])
            rim = use == 1
            if border_only:
                long &= rim
            else:                                            # a split triangle also splits its longest side: no slivers
                hit = long[inv].any(1)
                longest = inv[np.arange(len(inv)), np.argmax(length[inv], 1)][hit]
                long[longest[~rim[longest]]] = True
            if not long.any():
                break
            mid = np.full(len(key), -1); mid[long] = count + np.arange(int(long.sum()))
            i, j = a[long], b[long]
            at = (p[i] + p[j]) * F(.5); d = p[i] - p[j]; m = n[i] + n[j]
            if normals is not None:                          # PN-triangle midpoint; its normal is square to the chord
                bow = ((d * n[i]).sum(1, keepdims=True) * n[i] - (d * n[j]).sum(1, keepdims=True) * n[j]) * F(.125)
                room = F(.12) * np.sqrt((d * d).sum(1, keepdims=True))  # a cliff's brink stays a brink
                size = np.sqrt((bow * bow).sum(1, keepdims=True))
                at = at + bow * np.minimum(1, room / np.maximum(size, F(1e-6))) * self.weight(at)[:, None]
                m = m - d * ((d * m).sum(1, keepdims=True) / np.maximum((d * d).sum(1, keepdims=True), F(1e-9)))
            size = np.sqrt((m * m).sum(1, keepdims=True))
            m = np.where(size > .2, m / np.maximum(size, F(.2)), F([0, 1, 0]))
            p, n = np.concatenate([p, at]), np.concatenate([n, m])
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
        return (p, tri, cols) if normals is None else (p, tri, cols, n)

    def relief(self, p):
        """Metres to raise the surface at the points p.  Uses exactly rounded operations only."""
        w = self.weight(p); k = np.flatnonzero(w > 0); out = np.zeros(len(p), F)
        if not len(k):
            return out
        x, y, z = p[k].T
        s = self.seed
        x, z = x + 2.2 * perlin(x / 13, z / 13, s) + F(.45) * y, z + 2.2 * perlin(x / 13, z / 13, s + 1) - F(.3) * y
        free = smoothstep(12, 34, self.distance(p[k], self.at))          # a place to step ashore
        bare = smoothstep(REACH, REACH + 60, self.distance(p[k], self.at))
        if len(self.all) > len(self.at):                                # and the level ground of the station, not the slope below it
            level = np.maximum(smoothstep(12, 34, self.distance(p[k], [YARD])), smoothstep(10, 7.5, p[k, 1])); free, bare = free * level, bare * level
        # whalebacks: big tilted blocks that ice has rounded down to their joints
        o1, t1, g1 = facets(x / 11, z / 8, s + 2, 1.0)
        rough = smoothstep(-.45, .15, perlin(x / 31, z / 31, s + 24))
        top = 1.5 * o1 + 2.4 * t1 + F(.9); over = np.maximum(top - F(.9), 0)     # the higher a lip, the more ice took off it
        h = (top - over * over / (over + F(2.5))) * smoothstep(0, .3, g1) - F(.8)
        rough = np.maximum(rough, F(.6) * bare)      # no ice has polished the outer coast; frost breaks it in larger steps
        # two finer orders of blocks in the same joint directions: plucked steps where rough, faint seams where polished
        u, v = F(.88) * x + F(.47) * z, F(.88) * z - F(.47) * x
        u, v = u + F(.5) * perlin(u / 3.1, v / 3.1, s + 5), v + F(.5) * perlin(u / 3.1, v / 3.1, s + 6)
        for (du, dv, step, lean, worn, seam), salt in (((3.3, 5.2, .5, .65, .20, .25), 7), ((1.2, 1.9, .16, .24, .08, 0), 8)):
            o, t, g = joints(u / F(du), v / F(dv), s + salt)
            ramp, shoulder = smoothstep(0, .16, g), 1 - smoothstep(0, .2, g)        # a sheer step would come out as a saw blade
            h = h + (step * o + lean * t) * (1 + bare) * ramp * (F(.12) + F(.88) * rough) - (worn * shoulder * shoulder + seam * (1 - smoothstep(0, .1, g))) * (F(.3) + F(.7) * rough)
        h = h + F(.16) * perlin(x / 2.7, z / 2.7, s + 79) + F(.04) * perlin(x / 1.1, z / 1.1, s + 10) * rough
        out[k] = h * w[k] * (F(.3) + F(.7) * free)
        return out


def _void(a):
    """Positions as sortable keys; adding zero turns -0 into 0."""
    return np.ascontiguousarray(a + F(0)).view("V12").ravel()


def folded(p, q, tri):
    """Triangles that moving the points p to q has turned over, tipped by more than 75 degrees or drawn out threefold."""
    def cross(v):
        a, b, c = (v[tri[:, k]].astype(np.float64) for k in range(3))
        return np.cross(b - a, c - a)
    n, m = cross(p), cross(q); a, b = np.sqrt((n * n).sum(1)), np.sqrt((m * m).sum(1))
    return ((n * m).sum(1) < .26 * a * b) | (b > 3 * a)


def settle(p, move, tri, free, rounds=100):
    """Even out the displacement ``move`` (n, 3) where it would fold the surface p, until no triangle is folded.

    Points pushed along bent normals cross where they converge.  Points that move alike keep their order, so each
    round gives the corners of a bad triangle the mean displacement around them.  Points that are not ``free`` stay.
    """
    move = move.astype(np.float64); e = np.concatenate([tri, tri[:, [1, 2, 0]], tri[:, [2, 0, 1]]])[:, :2]
    live = tri                                                                     # triangles that can have changed
    for turn in range(rounds):
        bad = live[folded(p, (p + move).astype(F), live)]
        if not len(bad):
            break
        hit = np.zeros(len(p), bool); hit[bad] = True
        near = hit.copy()
        for _ in range(1 + turn // 12):                                            # a ring more, or the edge of the patch folds
            near[e[near[e[:, 0]], 1]] = True
        near &= free
        k = near[e[:, 0]]; a, b = e[k].T; count = np.bincount(a, minlength=len(p)) + 1.0
        mean = np.stack([np.bincount(a, move[b, c], len(p)) + move[:, c] for c in range(3)], 1) / count[:, None]
        move[near] = mean[near]
        near |= hit; live = tri[near[tri].any(1)]
    return move.astype(F)


def refine_levels(levels, shore):
    """Refine all meshes of all levels in place; returns the names of the parts that changed."""
    changed, work = set(), []
    for k, meshes in enumerate(levels):
        for m in meshes:
            if not (shore.weight(m.positions) > 0).any():
                continue
            p, tri, (uv, c), n = shore.split(m.positions, m.indices, k > 0, [m.uvs, m.colors], m.normals)
            h = shore.relief(p)
            c = c.copy(); c[:, 1] = c[:, 1] * (1 - F(.45) * smoothstep(-.35, -1.3, h)) + F(.5)       # less sky reaches the joints
            m.indices, m.uvs, m.colors, m.normals = tri.astype(np.uint32), uv, c, n
            work.append((k, m, p, h[:, None] * n, shore.weight(p) > 0)); changed.add(m.name.rsplit("/", 1)[0])
    fine = [w[1:] for w in work if w[0] == 0]
    if not fine:
        return changed
    # displacement and normals of the welded LOD0 surface, looked up by the undisplaced position in every tile and level
    keys, first, inv = np.unique(np.concatenate([_void(p) for _, p, _, _ in fine]), return_index=True, return_inverse=True)
    off = np.cumsum([0] + [len(p) for _, p, _, _ in fine])
    tri = inv.reshape(-1)[np.concatenate([m.indices.astype(np.int64) + o for (m, *_), o in zip(fine, off)])]
    p, move, free = (np.concatenate([f[i] for f in fine])[first] for i in (1, 2, 3))
    move = settle(p, move, tri, free)
    normal = vertex_normals(p + move, tri)
    for _, m, q, _, w in work:
        i = np.searchsorted(keys, _void(q[w]))
        if not (keys[np.minimum(i, len(keys) - 1)] == _void(q[w])).all():
            raise RuntimeError(f"{m.name}: a vertex is not part of LOD0")
        q = q.copy(); q[w] += move[i]; m.positions = np.ascontiguousarray(q)
        m.normals = m.normals.copy(); m.normals[w] = normal[i]
    return changed


def _broken(size, rng):
    """A stone as frost splits it: the solid between random planes.  Every face has corners of its own, so its edges are sharp."""
    count = 9 if size < 1 else 13 if size < 2.2 else 18
    k = np.arange(count) + .5; y = 1 - 2 * k / count; a = k * 2.39996 + rng.uniform(0, 6.28); r = np.sqrt(1 - y * y)     # evenly round, so it is closed
    n = np.stack([r * np.cos(a), y, r * np.sin(a)], 1) + rng.uniform(-.28, .28, (count, 3)); n /= np.sqrt((n * n).sum(1, keepdims=True)); far = rng.uniform(.62, 1, count)
    i, j, l = np.array([(i, j, l) for i in range(count) for j in range(i) for l in range(j)]).T
    c = np.cross(n[j], n[l]); det = (n[i] * c).sum(1); ok = np.abs(det) > 1e-4; i, j, l, c, det = i[ok], j[ok], l[ok], c[ok], det[ok]
    p = (far[i, None] * c + far[j, None] * np.cross(n[l], n[i]) + far[l, None] * np.cross(n[i], n[j])) / det[:, None]
    ok = (p @ n.T <= far + 1e-9).all(1); p, on = p[ok], np.stack([i, j, l], 1)[ok]
    same = np.argmax(((p[:, None] - p) ** 2).sum(2) < .07 ** 2, 1)                      # corners that nearly meet become one
    while (same[same] != same).any():
        same = same[same]
    K, T, at = [], [], 0
    for f in range(count):
        q = np.unique(same[(on == f).any(1)])
        if len(q) < 3:
            continue
        side = np.cross(n[f], [0, 1, 0] if abs(n[f, 1]) < .8 else [1, 0, 0]); d = p[q] - p[q].mean(0); q = q[np.argsort(np.arctan2(d @ np.cross(n[f], side), d @ side))]
        K.append(q); T += [(at, at + m, at + m + 1) for m in range(1, len(q) - 1)]; at += len(q)
    K, T = np.concatenate(K), np.array(T)
    return (p[K], T) if edge_use(K[T]) == (0, 0, 0) else _broken(size, rng)         # one in some hundreds folds shut: take another


def boulders(t, shore, counts, seed):
    """Deterministic blocks on shores and debris: list of (x, z, shape about the ground there, triangles)."""
    if not sum(counts):
        return []
    rng = np.random.Generator(np.random.PCG64(seed + 950))
    from .terrain import centreline, X0, Z0
    spots = []
    near, far = counts
    # beside the landings: many small blocks, a few as tall as a bear
    sites = [(*a, near) for a in shore.at] + [(*a, near // 3) for a in shore.all[len(shore.at):]]
    for k, (x, z, near) in enumerate(sites):
        r = 160 * np.sqrt(rng.random(near * 5)); a = rng.random(near * 5) * 2 * np.pi
        px, pz = x + r * np.cos(a), z + r * np.sin(a)
        size = .42 * (1 - rng.random(near * 5)) ** (-1 / 1.9) * (1 if k < len(shore.at) else 1.5)           # seen from further off
        # stones gather around the larger ones instead of lying evenly
        host = rng.choice(np.flatnonzero(size >= min(1.5, size.max())), near * 5); a = rng.random(near * 5) * 2 * np.pi
        beside = (size < 1.2) & (rng.random(near * 5) < .6); r = size[host] * rng.uniform(.5, 1.8, near * 5)
        px, pz = np.where(beside, px[host] + r * np.cos(a), px), np.where(beside, pz[host] + r * np.sin(a), pz)
        spots.append((px, pz, np.minimum(size, 3.4), np.full(len(px), near)))
    # fans, screes and gentle shores along the whole channel: larger blocks
    n = far * 60
    pz = rng.uniform(-6900, 700, n); px = centreline(pz) + rng.choice([-1, 1], n) * rng.uniform(330, 1150, n)
    spots.append((px, pz, np.minimum(1.5 * (1 - rng.random(n)) ** (-1 / 2.1), 7.5), np.full(n, far)))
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
        at = np.stack([px, y, pz], 1).astype(F); clear = shore.distance(at) > 9 + 2 * size
        loose = loose + .5 * smoothstep(-.2, -.8, shore.relief(at))                                   # stones end up in the hollows
        ok = inside & clear & (y > .4) & (y < 150) & (loose + .45 * patch > .55) & (t.masks[r, c, 0] < 150)
        pick = np.flatnonzero(ok)[:int(want[0])]
        for i in pick:
            shape, tri = _broken(size[i], rng); shape = shape * rng.uniform(.7, 1.3, 3) * np.array([1, .75, 1])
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
