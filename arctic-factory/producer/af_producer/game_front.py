"""The broken front of a glacier that Last Ice shows around its shore, made with the calving front of AF-GLACIER-001 (``icefront``).

    python -m af_producer.game_front --out FILE.glb

Game metres: the sea lies towards -Z, the wall that the rules of the game know stands at z = -16 and the water at y = 0. Nothing
stands out past that wall, and ``MOUTH`` stays free: there a bear walks and climbs, and the game draws its own ice.
The file holds one mesh without pictures: places, directions and ``_AIR``, which the ice of the game reads (how hidden a place is, in a cave, snow).
"""
import argparse
import json
from pathlib import Path
import struct

import numpy as np

from .fields import F, perlin
from .fracture import Breaks, blend, contour, decimate, largest, noise3, numeric, openness, shade, soft
from .icefront import Front
from .terrain import TERMINUS_Z, centreline

SCALE = F(3)                      # the front of the fjord is three times as large
WALL, BACK, FOOT = -16.0, -6.7, -8.0
ENDS, NEAR = (-150.0, 165.0), 62.0
MOUTH = ((-12.9, 12.9, 6.6), (2.1, 10.9, 11.0))          # from, to and height of what is left open
SEED = 2027


def along(x):
    """Where the front stands, in game metres from the wall. Never past it, as a bear can swim along all of it: bays only, and at both ends it sinks into the coast."""
    far = soft(NEAR - 20, NEAR + 20, np.abs(x)); ends = soft(16, 0, np.minimum(x - ENDS[0], ENDS[1] - x))
    return (-(.4 + 1.8 * far) * (1 + perlin(x / 21, x * 0, SEED)) - 14 * ends).astype(F)


class Towers(Front):
    """The same front, but closed: its towers stand nearly in line and few have lost much of their height, as the cliff is the edge of the world here."""

    def towers(self, i, j):
        t = super().towers(i, j); low = F(45) + 9 * soft(.0, 1, t["lean"] / F(.15)); lift = np.maximum(low - t["top"], 0) * F(.8)
        return {**t, "top": t["top"] + lift, "h": t["h"] + lift, "back": t["back"] * F(.38), "lean": t["lean"] * F(.55)}


class Cliff:
    def __init__(self):
        self.axis = F(centreline(TERMINUS_Z)); to = lambda u: -u / SCALE
        self.big, self.small = Breaks((2.6, 5.2, 2.0), SEED + 7), Breaks((1.0, 1.5, .9), SEED + 8); self.front = Towers(lambda u: along(to(u)) * SCALE, lambda u, l: 70 + 9 * perlin(u / 130, l / 130, SEED + 2) + .10 * l, lambda u, l: 0 * u, SEED)

    def there(self, x, y, z):
        return self.axis - SCALE * x, SCALE * y, TERMINUS_Z - SCALE * (z - F(WALL))

    def taper(self, x, y):
        """Below the water the towers shrink into the ice under them, or they would all end in one straight step."""
        return F(2.6) * soft(-.5, -2.1, y + .5 * perlin(x / 3, y * 0, SEED + 12))

    def plain(self, x, y, z):
        """Ice behind and under the towers, so that no gap between them shows what lies inside the glacier."""
        out = along(x); behind = z - F(WALL) + out - F(3.4) - .9 * perlin(x / 7, y / 9, SEED + 3); high = 19 + 1.6 * perlin(x / 11, z * 0, SEED + 4) - y
        under = np.minimum(z - F(WALL) + out - F(1.1) - .5 * perlin(x / 5, y / 4, SEED + 5), -1.1 - y)
        return np.maximum(np.minimum(behind, high), under).astype(F)

    def limits(self, x, y, z):
        v = np.minimum(np.minimum(np.minimum(F(BACK) - z, z - F(WALL) - F(.02)), y - F(FOOT)), np.minimum(x - F(ENDS[0]), F(ENDS[1]) - x))
        for a, b, top in MOUTH:
            v = np.minimum(v, np.maximum(np.maximum(a - x, x - b), y - top))
        return v.astype(F)

    def behind(self, p):
        """``plain``, broken like the rest."""
        f = numeric(lambda q: self.plain(*q.T), p, .05); dry = soft(-1, .6, p[:, 1])
        f = blend(f, self.big.field(p, lambda q: self.plain(*q.T) > .5), .92 * dry, 1.5)
        return blend(f, self.small.field(p, lambda q: self.plain(*q.T) > .25), .8 * dry * soft(-.1, .5, noise3(p, (4, 6, 4), SEED + 9)), .5)

    def grid(self, x, y, z):
        u, v, w = self.there(x, y, z); gx, gz = np.meshgrid(u.ravel(), w.ravel(), indexing="ij"); m = Front._lift(self.front.plan(gx.ravel(), gz.ravel()), gx.shape)
        return np.minimum(np.maximum(self.front.envelope(m, u.astype(F), v.astype(F), w.astype(F)) / SCALE - self.taper(x, y), self.plain(x, y, z)), self.limits(x, y, z))

    def field(self, p):
        v, g = [], []
        for s in range(0, len(p), 400000):
            q = p[s:s + 400000]; a, b = self.front.field(np.stack(self.there(*q.T), 1).astype(F)); a = a / SCALE - self.taper(q[:, 0], q[:, 1]); b = b * F([-1, 1, -1])
            for (c, d), least in ((self.behind(q), False), (numeric(lambda o: self.limits(*o.T), q, .05), True)):
                k = c < a if least else c > a
                a = np.where(k, c, a); b = np.where(k[:, None], d, b)
            v.append(a.astype(F)); g.append(b.astype(F))
        return np.concatenate(v), np.concatenate(g)

    def mesh(self, step, most):
        low, high = (ENDS[0] - 1, FOOT - 1, -31), (ENDS[1] + 1, 33, BACK + 1)
        p, tri, inside = contour(self.grid, self.field, low, high, step, 1.7 + step); p, tri = largest(p, tri, 400); look = openness(inside, low, step, (1.5, 5.0)); move = .02
        while True:
            x = np.abs(p[:, 0]); far = soft(18, 110, x); hidden = (p[:, 2] > -9) | (p[:, 1] < -1.5)
            p, tri, _ = decimate(p, tri, move * (1 + 3 * far) + .25 * hidden, np.where(hidden, 12, 3.5 + 6 * far))
            if len(tri) <= most:
                break
            move *= 1.15
        # nobody sees the back, the bottom and the cut ends
        n = np.cross(p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12; c = p[tri].mean(1)
        tri = tri[~((n[:, 2] > .9) & (c[:, 2] > BACK - .5) | (n[:, 1] < -.9) & (c[:, 1] < FOOT + .5))]
        src, nrm, tri = shade(p, tri); q = p[src]; near, wide = look(q, nrm)
        hidden = 1 - np.clip(.40 * soft(.30, .80, near) + .60 * soft(.38, .80, wide), 0, 1); f = q.astype(F); steep = soft(.55, .1, nrm[:, 1])
        # as on the glacier of the fjord: clear blue where a piece fell off lately, and upright bands of old cracks and melt water; the ice of the game turns blue with the first number
        fresh = soft(.15, .45, noise3(f, (9, 12, 9), SEED + 10)) * steep; run = soft(.05, .5, perlin(f[:, 0] / 2.1, f[:, 1] / 19, SEED + 11)) * steep
        air = np.stack([np.clip(hidden + (.38 * fresh + .30 * run) * (1 - hidden), 0, 1), 0 * near, 0 * near], 1)
        return q, nrm, air, tri, move


def write(path, p, n, air, tri):
    pack(path, {"glacier-front": (p, n, air, tri)}, "af_producer.game_front")


def pack(path, parts, generator):
    """A GLB with a mesh for each of ``parts`` ({name: (points, directions, air, triangles)}), with 16-bit places and 8-bit directions (KHR_mesh_quantization)."""
    nodes, meshes, views, accessors, chunks = [], [], [], [], []
    for name, (p, n, air, tri) in parts.items():
        used, tri = np.unique(tri, return_inverse=True); order = np.full(len(used), -1); flat = tri.reshape(-1); first = np.unique(flat, return_index=True)[1]; order[np.argsort(first)] = np.arange(len(used)); keep = used[np.argsort(first)]; flat = order[flat]
        p, n, air = p[keep], n[keep], air[keep]; low, high = p.min(0), p.max(0); middle, half = (low + high) / 2, float((high - low).max() / 2)
        at = np.zeros((len(p), 4), "<i2"); at[:, :3] = np.round((p - middle) / half * 32767); way = np.zeros((len(p), 4), "i1"); way[:, :3] = np.round(n * 127); more = np.zeros((len(p), 4), "u1"); more[:, :3] = np.round(np.clip(air, 0, 1) * 255)
        v, c = len(views), len(accessors); nodes.append(dict(name=name, mesh=len(meshes), translation=[float(x) for x in middle], scale=[half] * 3))
        meshes.append(dict(name=name, primitives=[dict(attributes=dict(POSITION=c, NORMAL=c + 1, _AIR=c + 2), indices=c + 3)]))
        for k, b in enumerate((at.tobytes(), way.tobytes(), more.tobytes(), flat.astype("<u4").tobytes())):
            views.append(dict(buffer=0, byteOffset=sum(map(len, chunks)), byteLength=len(b), target=34963 if k == 3 else 34962, **({} if k == 3 else dict(byteStride=(8, 4, 4)[k])))); chunks.append(b)
        accessors += [
            dict(bufferView=v, componentType=5122, normalized=True, count=len(p), type="VEC3", min=[max(-1, x / 32767) for x in at[:, :3].min(0).tolist()], max=[x / 32767 for x in at[:, :3].max(0).tolist()]),
            dict(bufferView=v + 1, componentType=5120, normalized=True, count=len(p), type="VEC3"), dict(bufferView=v + 2, componentType=5121, normalized=True, count=len(p), type="VEC3"),
            dict(bufferView=v + 3, componentType=5125, count=len(flat), type="SCALAR")]
    body = b"".join(chunks); doc = dict(asset=dict(version="2.0", generator=generator), extensionsUsed=["KHR_mesh_quantization"], extensionsRequired=["KHR_mesh_quantization"], scene=0, scenes=[dict(nodes=list(range(len(nodes))))],
               nodes=nodes, meshes=meshes, buffers=[dict(byteLength=len(body))], bufferViews=views, accessors=accessors)
    head = json.dumps(doc, separators=(",", ":")).encode(); head += b" " * (-len(head) % 4)
    path.write_bytes(struct.pack("<4sII", b"glTF", 2, 28 + len(head) + len(body)) + struct.pack("<I4s", len(head), b"JSON") + head + struct.pack("<I4s", len(body), b"BIN\0") + body)


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0]); parser.add_argument("--out", type=Path, required=True); parser.add_argument("--step", type=float, default=.2); parser.add_argument("--triangles", type=int, default=90000)
    a = parser.parse_args(); p, n, air, tri, move = Cliff().mesh(a.step, a.triangles); write(a.out, p, n, air, tri)
    near = np.abs(p[:, 0]) < NEAR; print(json.dumps(dict(triangles=len(tri), points=len(p), bytes=a.out.stat().st_size, moved=round(move, 3), low=p.min(0).round(2).tolist(), high=p.max(0).round(2).tolist(), near_z=round(float(p[near, 2].min()), 3))))


if __name__ == "__main__":
    main()
