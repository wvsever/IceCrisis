"""The calving front and the broken ice behind it (AF-GLACIER-001) as solid ice instead of a bent sheet.

Crevasses divide the ice into towers; each settles, tips and calves for itself, and its faces break along ``fracture.Breaks``.
The result is closed shells, two per tile column, that stand on the sunken sheet of ``glacier.py`` and merge with it up-glacier.
"""
import numpy as np
from .fields import F, perlin
from .fracture import Breaks, blend, contour, decimate, largest, openness, shade, soft, lowest, noise3
from .terrain import TERMINUS_Z, centreline

REACH = 270.0                     # metres behind the front where the sheet has taken over
FLOOR = -7.0
CELL = (23.0, 15.0)               # a tower across and along the flow


def _r(i, j, seed, k):
    t = np.random.Generator(np.random.PCG64(seed + 977 * k)).random(8192).astype(F)
    return t[(i * 73 + j * 1571 + (i ^ (j * 7)) * 211) & 8191]


def front_optical_masks(near, wide, stuff, big, fresh, run):
    """Bounded optical masks for the solid front; openness is in 0..1.

    A sheltered cleft should have a longer effective light path and less
    ambient illumination than an exposed face. Use broad enclosure rather
    than the small-scale noise to localize this effect. A remains above the
    debris threshold: dark blue ice is not a moraine.
    """
    cleft = soft(.47, .12, wide)
    enclosed = cleft * soft(.48, .10, near)
    ao = np.clip(.10 + .40 * soft(.05, .56, near) +
                 .50 * soft(.05, .66, wide) - .20 * soft(.0, .5, run)
                 - .12 * enclosed, .08, 1)
    thick = np.clip(.40 + .09 * stuff + .12 * big + .22 * fresh +
                    .26 * run + .5 * cleft + .13 * enclosed, .345, 1)
    return ao, thick


class Front:
    def __init__(self, line, height, share, seed):
        """``line(u)`` is how far the front stands out at ``u`` metres from the axis, ``height(u, l)`` the mean surface and
        ``share(u, l)`` the part of the way to the valley side, 1 under the rock."""
        self.line, self.height, self.share, self.seed = line, height, share, seed
        self.mid = Breaks((5.2, 10.0, 4.4), seed + 1); self.small = Breaks((1.9, 2.6, 1.8), seed + 2)

    def behind(self, x, z):
        u = x - centreline(z).astype(F); return u, (TERMINUS_Z + self.line(u) - z).astype(F)

    def sunk(self, x, z):
        """Where the front has slumped over the width of several towers, 0 to 1: the crest dips there and the face falls back in steps."""
        return soft(.02, .42, perlin(x / 74, z / 420, self.seed + 31))

    def towers(self, i, j):
        """What belongs to a tower: foot, height, slopes of its top and how far its face stands back."""
        s = self.seed; r = [_r(i, j, s, k) for k in range(20, 32)]
        x = (i + F(.5) + (r[0] - F(.5)) * F(.9)) * F(CELL[0]); z = (j + F(.5) + (r[1] - F(.5)) * F(.9)) * F(CELL[1]); u, b = self.behind(x, z)
        near = np.exp(-np.maximum(b, 0) / 75); slump = soft(-.1, .5, perlin(x / 95, z / 80, s + 30)); sunk = self.sunk(x, z)
        top = self.height(u, np.maximum(TERMINUS_Z - z, 0)) - (1 + 34 * r[2] ** 1.8 * (.35 + 1.1 * slump)) * near - 36 * sunk * np.exp(-np.maximum(b, 0) / 190) + 13 * soft(.80, 1, r[3]) * near - 5 * r[2] * soft(260, 60, b) + 3.5 * (r[3] - .5)
        top = top - 15 * soft(208, 262, b) - (r[11] > .82) * (14 + 24 * r[9]) * soft(75, 25, b)                          # some have just fallen into the sea
        g = .10 + .62 * near; gx, gz = g * (r[4] - .5) * 1.5, g * (r[5] - .62) * 1.5                                    # most tops dip towards the sea
        steep = np.where(r[6] < .30 + .25 * near, 1, 0); a = r[7] * 6.283; k = .5 + 1.2 * r[8]                         # a second plane makes wedges and horns
        return dict(x=x, z=z, top=top, gx=gx, gz=gz, hx=steep * k * np.cos(a), hz=steep * k * np.sin(a), h=top + np.where(steep, 7 * (r[9] - .35), 99), back=(24 + 16 * sunk) * r[10] ** (1.9 - sunk), lean=.02 + .13 * r[11] + .22 * sunk * r[6])

    def plan(self, x, z):
        """Everything about a place that does not depend on height."""
        s = self.seed; x, z = x.astype(F), z.astype(F); u, b = self.behind(x, z); d = F(1)
        slope = np.clip((self.line(u + d) - self.line(u - d)) / 2, -2.5, 2.5).astype(F); steep = 1 / np.sqrt(1 + slope * slope)
        wx = x + 4.5 * perlin(x / 38, z / 38, s + 3) + 1.5 * perlin(x / 12, z / 12, s + 4); wz = z + 4.5 * perlin(x / 41, z / 36, s + 5) + 1.5 * perlin(x / 11, z / 13, s + 6)
        ci, cj = np.floor(wx / CELL[0]).astype(np.int32), np.floor(wz / CELL[1]).astype(np.int32); near = []
        for di in range(-2, 3):
            for dj in range(-2, 3):
                i, j = ci + di, cj + dj
                qx = (i + F(.5) + (_r(i, j, s, 20) - F(.5)) * F(.9)) * F(CELL[0]); qz = (j + F(.5) + (_r(i, j, s, 21) - F(.5)) * F(.9)) * F(CELL[1])
                near.append((i, j, qx, qz, (wx - qx) ** 2 + (wz - qz) ** 2))
        dist = np.stack([q[4] for q in near]); own = dist.argmin(0); pick = lambda k: np.take_along_axis(np.stack([q[k] for q in near]), own[None], 0)[0]
        oi, oj, ox, oz = pick(0), pick(1), pick(2), pick(3); edge = []
        for i, j, qx, qz, _ in near:
            dx, dz = qx - ox, qz - oz; L = np.sqrt(dx * dx + dz * dz); same = L < 1e-3; L = np.where(same, 1, L)
            edge.append((np.where(same, 99, (((ox + qx) / 2 - wx) * dx + ((oz + qz) / 2 - wz) * dz) / L), dx / L, dz / L, i, j))
        e = np.stack([q[0] for q in edge]); first = np.argsort(e, 0)[:3]; t = self.towers(oi, oj); walls = []
        for k in range(3):
            g = lambda m: np.take_along_axis(np.stack([q[m] for q in edge]), first[k:k + 1], 0)[0]
            nx, nz, i, j = g(1), g(2), g(3), g(4); lo = (i * 9001 + j < oi * 9001 + oj); ai, aj = np.where(lo, i, oi), np.where(lo, j, oj); bi, bj = np.where(lo, oi, i), np.where(lo, oj, j)
            key = (ai * 7 + bi * 13, aj * 5 + bj * 11); r, q, v = (_r(*key, s, n) for n in (41, 42, 43))
            across = np.abs(nz); open_ = np.clip(r * 1.5 - .42, 0, 1)                                                    # many cracks stay shut
            wide = open_ * (2.2 + 9.0 * across * soft(330, 30, b) + 9.0 * (1 - across) * np.exp(-np.maximum(b, 0) / 45))
            walls.append((g(0), nx, nz, wide.astype(F), (12 + 24 * q).astype(F), (np.where(lo, -1, 1) * (v - .5) * .30).astype(F)))
        edge = (F(.985) - np.abs(self.share(u, np.maximum(TERMINUS_Z - z, 0)))) * F(560)
        return dict(u=u, b=b, edge=edge, slope=slope, steep=steep, x=wx - x, z=wz - z, walls=walls, **{f"t_{k}": v for k, v in t.items()})

    @staticmethod
    def _parts(m, x, y, z):
        """Fields that bound a tower, as (value, gx, gy, gz)."""
        dx, dz = x + m["x"] - m["t_x"], z + m["z"] - m["t_z"]
        for top, gx, gz in ((m["t_top"], m["t_gx"], m["t_gz"]), (m["t_h"], m["t_hx"], m["t_hz"])):
            w = 1 / np.sqrt(1 + gx * gx + gz * gz); yield (top + gx * dx + gz * dz - y) * w, gx * w, -w, gz * w
        for e, nx, nz, wide, deep, tip in m["walls"]:
            h = y - (m["t_top"] - deep); up = np.clip(h / deep, 0, 1.3); gap = wide * F(.5) * np.sqrt(up + F(1e-4)) - F(.9) * np.minimum(h, 0) * F(-1)
            yield e - gap + tip * np.maximum(h, 0) + F(.02), -nx, tip - wide * F(.25) / (deep * np.sqrt(up + F(.05))) * (h > 0), -nz
        lean = m["t_lean"] * np.maximum(y, 0); v = (m["b"] - m["t_back"] * soft(-3, 9, y) - lean) * m["steep"]
        yield v, m["slope"] * m["steep"], -m["t_lean"] * m["steep"], -m["steep"]

    def envelope(self, m, x, y, z):
        out = None
        for v, *_ in self._parts(m, x, y, z):
            out = v if out is None else np.minimum(out, v)
        return np.minimum(np.minimum(out, y - F(FLOOR)), np.minimum(F(REACH) - m["b"], m["edge"]))

    def whole(self, p):
        m = self.plan(p[:, 0], p[:, 2]); x, y, z = p.T; v, g = np.full(len(p), 99, F), np.zeros((len(p), 3), F)
        for w, a, b, c in self._parts(m, x, y, z):
            k = w < v; v = np.where(k, w, v)
            for i, q in enumerate((a, b, c)):
                g[:, i] = np.where(k, q, g[:, i])
        v, g = lowest((v, g), (y - F(FLOOR), np.broadcast_to(F([0, 1, 0]), g.shape)), (F(REACH) - m["b"], np.broadcast_to(F([0, 0, 1]), g.shape)),
                      (m["edge"], np.stack([-np.sign(m["u"]), 0 * y, 0 * y], 1)))
        cut = soft(.05, .6, perlin(m["u"] / 31, y / 9, self.seed + 50)) * np.exp(-((y - .8) / 1.6) ** 2) * soft(9, 3, m["b"])       # waves bite into the foot here and there
        return (v - 2.6 * cut).astype(F), g, m["b"]

    def broken(self, p):
        v, g, b = self.whole(p); dry = soft(-3, 2, p[:, 1]); share = (.06 + .80 * soft(-.15, .55, noise3(p, (24, 34, 24), self.seed + 60))) * dry
        return blend((v, g), self.mid.field(p, lambda q: self.whole(q)[0] > .5 + 1.1 * np.sin(q[:, 0] * 1.7)), share, 3.4)

    def field(self, p):
        f = self.broken(p); share = .85 * soft(.0, .6, noise3(p, (13, 17, 13), self.seed + 61)) * soft(-.5, 1, p[:, 1])
        v, g = blend(f, self.small.field(p, lambda q: self.broken(q)[0] > .3), share, 1.3)
        return v + F(.16) * noise3(p, (4, 4, 4), self.seed + 62), g

    def sky(self, low, high, step=1.8):
        """Openness of the whole front, so that neighbouring shells are shaded alike."""
        ax = [np.arange(a, b, step, F) for a, b in zip(low, high)]; x, y, z = ax[0][:, None, None], ax[1][None, :, None], ax[2][None, None, :]
        gx, gz = np.meshgrid(ax[0], ax[2], indexing="ij"); m = self._lift(self.plan(gx.ravel(), gz.ravel()), gx.shape)
        return openness(self.envelope(m, x, y, z) > 0, low, step, (4.5, 15.0))

    @staticmethod
    def _lift(m, shape):
        put = lambda v: v.reshape(shape)[:, None, :]
        return {k: [tuple(put(q) for q in w) for w in v] if k == "walls" else put(v) for k, v in m.items()}

    def shell(self, low, high, step, levels, look):
        """One closed piece as [(points, normals, masks 0-1, triangles)] per level, or None where there is no ice.

        ``levels`` are (metres the surface may move, longest edge). Each level comes from the one before, so cracks stay where they are.
        """
        low = np.floor(np.asarray(low) / step) * step
        def grid(x, y, z):
            gx, gz = np.meshgrid(x.ravel(), z.ravel(), indexing="ij"); m = self._lift(self.plan(gx.ravel(), gz.ravel()), gx.shape)
            return self.envelope(m, x, y, z)
        p, tri = contour(grid, self.field, low, high, step, 3.6 + step)[:2]
        if not len(tri):
            return None
        p, tri = largest(p, tri, 120); out = []
        for tolerance, longest in levels:
            far = soft(25, 200, self.behind(p[:, 0].astype(F), p[:, 2].astype(F))[1]); hidden = (p[:, 0] < low[0] + 1.6 * step) | (p[:, 1] < FLOOR + 2.5)
            p, tri, _ = decimate(p, tri, tolerance * (1 + 2.5 * far) + .2 * hidden, np.where(p[:, 1] < FLOOR + 1.5, max(40, longest), longest * (1 + far)))
            out.append(self.paint(p, tri, look))
        return out

    def paint(self, p, tri, look):
        src, nrm, tri = shade(p, tri); q = p[src]; fine = q.astype(F); y = q[:, 1]; near, wide = look(q, nrm); b = self.behind(fine[:, 0], fine[:, 2])[1]
        stuff = noise3(fine, (7, 7, 7), self.seed + 70); big = noise3(fine, (26, 34, 26), self.seed + 71)
        fresh = soft(.12, .5, big) * soft(.35, .0, nrm[:, 1])
        run = perlin(fine[:, 0] / 6, y / 55, self.seed + 72) * soft(.45, .0, nrm[:, 1])                                     # melt water and old cracks colour the face in upright bands
        snow = soft(.62, .88, nrm[:, 1] + .12 * stuff) * (.35 + .65 * soft(.12, .4, wide)) * (.45 + .55 * soft(15, 110, b)) * (y > 6)
        ao, thick = front_optical_masks(near, wide, stuff, big, fresh, run)
        return q, nrm, np.clip(np.stack([snow, ao, soft(7, 1, y), thick], 1), 0, 1), tri
