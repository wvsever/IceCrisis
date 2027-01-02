"""One drift-ice floe as a solid for ``fracture``: broken plates, a snow cover that rounds over their edges, ridges of tipped blocks.

``seaice._Floe`` says where plates, ridges, drifts and melt ponds are; this turns them into one closed surface per level.
"""
import numpy as np
from .fields import F, perlin
from .fracture import Breaks, blend, contour, decimate, largest, noise3, numeric, openness, shade, soft


def _pieces(shells):
    """Convex blocks as planes: (middle, radius, normals, distances)."""
    out = []
    for p, _, tri in shells:
        a, b, c = (p[tri[:, k]] for k in range(3)); n = np.cross(b - a, c - a); L = np.linalg.norm(n, axis=1); n = n[L > 1e-9] / L[L > 1e-9][:, None]; m = p.mean(0)
        out.append((m.astype(F), float(np.linalg.norm(p - m, axis=1).max()), n.astype(F), (n * a[L > 1e-9]).sum(1).astype(F)))
    return out


class Solid:
    def __init__(self, floe, blocks, seed):
        self.f, self.seed, R = floe, seed, floe.R; self.blocks = _pieces(blocks); self.s = min(1.0, .45 + R / 20)
        self.plates = []
        for i, poly in enumerate(floe.cells):
            e = np.roll(poly, -1, 0) - poly; n = np.stack([e[:, 1], -e[:, 0]], 1) / np.linalg.norm(e, axis=1)[:, None]
            if ((poly.mean(0) - poly[0]) @ n[0]) > 0:
                n = -n
            self.plates.append((n.astype(F), (n * poly).sum(1).astype(F), poly.mean(0).astype(F), F(floe.offset[i]), floe.tilt[i].astype(F)))
        self.rafts = []                                            # broken plates pushed on top of their neighbours
        order = np.random.Generator(np.random.PCG64([seed, 2]))
        for i in order.permutation(len(floe.cells))[:0 if R < 5 else 1 + (R > 12) + (R > 18)]:
            n, d, c, off, tilt = self.plates[i]; inward = -c / max(float(np.linalg.norm(c)), .1); move = inward * F(order.uniform(.25, .5) * np.linalg.norm(floe.cells[i] - c, axis=1).mean())
            self.rafts.append((n, (.7 * (d - n @ c) + n @ (c + move)).astype(F), c + move, F(off + floe.free * order.uniform(.7, 1.0)), tilt + order.normal(0, .05, 2).astype(F)))
        self.breaks = Breaks((.95 * self.s, .55 * self.s, .9 * self.s), seed + 90)

    def jagged(self, p):
        """Fracture edges wander at every size; both sides of a joint move alike, so they still fit."""
        q = p[:, [0, 2]].copy(); o = self.f.ox
        for size, amp, k in ((4.3, .55, 0), (1.3, .20, 1), (.5, .08, 2)):
            a = F(amp * min(1, self.f.R / 7)); x, z = q[:, 0] / F(size), q[:, 1] / F(size)
            q = q + a * np.stack([perlin(x + o[1], z + o[0], self.seed + k), perlin(x - o[1], z + o[0], self.seed + k + 9)], 1)
        return q

    def cover(self, q):
        """Depth of the snow away from any edge, and how much of a melt pond lies here."""
        pond = self.f.pond(q); scour = soft(-.35, .25, perlin(q[:, 0] / 3.3 + self.f.ox[1], q[:, 1] / 2.1, self.seed + 31) + .5 * perlin(q[:, 0] / 1.1, q[:, 1] / .9, self.seed + 32))
        return ((.05 + .16 * self.s * scour + 1.15 * self.f.drift(q)) * (1 - pond) - .05).astype(F), pond

    def ground(self, p):
        """What depends on x and z only, and is most of the work of ``parts``."""
        flat = p[:, [0, 2]]
        return self.jagged(p), *self.cover(flat), self.f.ridge(flat).astype(F), .45 + .5 * perlin(flat[:, 0] / 2.9 + self.f.ox[0], flat[:, 1] / 2.9, self.seed + 30)

    def parts(self, p, ground=None):
        """(ice without its breaks, snow) as metres inside each."""
        q, deep, pond, ridge, wander = ground or self.ground(p); y = p[:, 1]; free = self.f.free
        ice, snow, inner = np.full(len(p), -9, F), np.full(len(p), -9, F), np.full(len(p), -9, F)
        for raft, group in ((0, self.plates), (1, self.rafts)):
            for n, d, c, off, tilt in group:
                e = np.full(len(p), 99, F)
                for a, b in zip(n, d):
                    np.minimum(e, b - q @ a, out=e)
                if not raft:
                    inner = np.maximum(inner, e)
                top = F(free) + off + (q - c) @ tilt - .10 * pond * (1 - raft)
                body = np.minimum(np.minimum(e - .03, top - y), y + .36 if not raft else y - top + F(.30 + .35 * free))
                if not raft:                                       # waves undercut the edge at the water line
                    body = body - .13 * self.s * soft(.5, .0, e) * np.exp(-((y - .03) / .10) ** 2)
                ice = np.maximum(ice, body)
                lie = deep * soft(.02, .55 + 1.5 * deep, e) * np.sqrt(np.clip(e / (.25 + deep), 0, 1)) + F(.5 * self.f.crest_height) * ridge * (1 - raft)
                snow = np.maximum(snow, np.minimum(np.minimum(e - .02, (top + lie - y) * F(.9)), y - top + .12))
        # the thinner sheet that holds the plates together reaches out under water
        R = self.f.R; keel = free * 6.5; edge = inner + F(min(1, R / 6)) * wander * soft(.05, -.45, y)
        sheet = np.minimum(np.minimum(edge, -.01 - y), y + F(.25) + F(keel) * soft(-.8, .5 * R, edge))
        return np.maximum(ice, sheet), snow

    def rubble(self, p):
        out = np.full(len(p), -9, F); order = np.argsort(p[:, 0], kind="stable"); x = p[order, 0]     # only a strip of points can touch a block
        for m, r, n, d in self.blocks:
            i, j = np.searchsorted(x, (m[0] - r - .31, m[0] + r + .31)); k = order[i:j]; k = np.sort(k[(np.abs(p[k] - m) < r + .3).all(1)])
            if len(k):
                out[k] = np.maximum(out[k], (d - p[k] @ n.T).min(1))
        return out

    def field(self, p):
        h = .04; y = p[:, 1]; under = self.ground(p); at = self.parts(p, under); slope = np.empty((2, len(p), 3), F)   # as ``numeric`` does, but ice and snow at once
        for k in range(3):
            q = p.copy(); q[:, k] += F(h)
            for s, v, w in zip(slope, at, self.parts(q, under if k == 1 else None)):
                s[:, k] = (w - v) / F(h)
        ice, snow = ((v.astype(F), s) for v, s in zip(at, slope))
        share = soft(-.3, .3, noise3(p, (2.6, 2.6, 2.6), self.seed + 92)) * soft(-.35, -.1, y)
        v, g = blend(ice, self.breaks.field(p, lambda q: self.parts(q)[0] > .10 * self.s), .9 * share, .42 * self.s)
        for w, h in (snow, numeric(self.rubble, p, h)):
            k = w > v; v, g = np.where(k, w, v), np.where(k[:, None], h, g)
        return v + F(.012) * noise3(p, (.5, .5, .5), self.seed + 93), g

    def levels(self, step, tolerances):
        R = self.f.R; reach = 1.35 * R; top = max([m[1] + r for m, r, _, _ in self.blocks] + [self.f.free * 2 + .9]) + .3
        low, high = np.array([-reach, -6.5 * self.f.free - .7, -reach]), np.array([reach, top, reach])
        def grid(x, y, z):
            shape_ = np.broadcast_shapes(x.shape, y.shape, z.shape); a = np.stack(np.broadcast_arrays(x, y, z), -1).reshape(-1, 3).astype(F); v = np.empty(len(a), F)
            plan = np.broadcast_shapes(x.shape, z.shape); flat = np.stack(np.broadcast_arrays(x, F(0), z), -1).reshape(-1, 3).astype(F)   # heights share what lies under them
            under = self.ground(flat); which = np.broadcast_to(np.arange(len(flat)).reshape(plan), shape_).reshape(-1)
            for s in range(0, len(a), 1 << 19):
                q, i = a[s:s + (1 << 19)], which[s:s + (1 << 19)]; v[s:s + (1 << 19)] = np.maximum(np.max(self.parts(q, [u[i] for u in under]), axis=0), self.rubble(q))
            return v.reshape(shape_)
        p, tri, inside = contour(grid, self.field, low, high, step, .45 * self.s + 1.5 * step); p, tri = largest(p, tri, max(60, len(tri) // 8))
        look = openness(inside, low, step, (.35, 1.3)); out = []
        for tol in tolerances:
            wet = p[:, 1] < -.5; p, tri, _ = decimate(p, tri, np.where(wet, 4 * tol + .03, tol), np.where(wet, .3 * R + 1, .035 * R + .55 + 12 * tol))
            src, nrm, t = shade(p, tri, 42); q = p[src]; near, wide = look(q, nrm); y = q[:, 1]; fine = q.astype(F); ice, snow = self.parts(fine); _, pond = self.cover(fine[:, [0, 2]])
            lies = soft(-.07, .0, snow - np.maximum(ice, self.rubble(fine)) + .02); up = nrm[:, 1]; dusted = soft(.55, .85, up) * soft(.25, .6, y)
            white = np.clip(np.maximum(lies, .85 * dusted) * (1 - pond * soft(.7, .9, up)) + .12 * noise3(fine, (.9, .9, .9), self.seed + 94), 0, 1) * (y > .05)
            ao = np.clip(.38 + .42 * soft(.05, .48, near) + .25 * soft(.05, .45, wide), .3, 1)
            wash = np.maximum(soft(.17, .02, y), pond * .9 * soft(.7, .9, up) * (y > .1))
            thick = np.where(y < 0, .9, .34 + .2 * soft(.35, .05, y) + .25 * soft(.45, .1, wide) + .1 * noise3(fine, (1.6, 1.0, 1.6), self.seed + 95)); thick = np.maximum(thick * (1 - .4 * white), .6 * pond)
            out.append((q, nrm, np.clip(np.stack([white, ao, wash, thick], 1), 0, 1), t))
        return out
