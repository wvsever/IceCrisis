"""Measures what the rules of level 3 of Last Ice need to know of the harbour AF-LANDSCAPE-008: the height of the land, and boxes for ships, houses and cargo.

    python3 arctic-factory/producer/af_producer/game_harbour.py STORE games/last-ice/src/sim/harbour-shape.json

STORE is the folder `store` that scenes/build_landscape.py makes for that scene with --profile full. Run it again when the scene changes, and list
the new SHA-256 in tests/release_guard.py first. The walkthrough test of the game then tells whether the level can still be finished. Needs NumPy.
"""
import glob
import json
import re
import struct
import sys

import numpy as np

SCENE = 'AF-LANDSCAPE-008'
MIDDLE = (500, -3000)                       # the place in the scene that is the origin of the level; AT in the game's src/view/harbour-land.ts
LAND = (-4, 134, -124, 126)                 # from and to in x and z, one point for each metre
TYPES = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
SIZES = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}

# What becomes boxes: id, cell in metres, options.
#   parts: [(x from, x to, ceiling)] leaves out triangles that reach above the ceiling there, such as rigging and the jibs of cranes
#   thin: things narrower than half a metre above this height do not count (ropes, masts); shrink: cells taken off all round, for eaves
#   floor: a deck that the level has as one box; only what stands on it counts
THINGS = [
    ('supply-quay', 0.5, dict(floor=2.85, parts=[(-45, 20, 9)], thin=0)),
    ('fishing-quay', 0.5, dict(floor=1.8, parts=[(-8, 18, 4.5)], thin=0)),
    ('cove-quay', 0.5, dict(parts=[(100, 130, 4)], thin=2.5)),
    ('research-ship', 0.5, dict(parts=[(-90, -39.5, 99), (-39.5, -10, 6.6)], thin=4.8)),
    ('trawler-quay', 0.5, dict(parts=[(-60, -34, 99), (-34, -10, 6.5)], thin=5)),
    ('patrol-ship', 1, dict(thin=5)), ('tug', 1, dict(thin=4)), ('passenger-boat', 0.5, dict(thin=3)),
    *[(f'boats-0{n}', 0.5, dict(parts=[(-200, 200, 5)], thin=2)) for n in range(1, 7)],
    *[(f'skiffs-0{n}', 0.5, dict()) for n in range(1, 6)],
    *[(f'houses-0{n}', 0.5, dict(thin=0, shrink=1)) for n in range(1, 7)],
    *[(name, 0.5, dict(thin=0)) for name in ('containers', 'container-red', 'crates-1', 'crates-2', 'tanks', 'moraine-shore', 'moraine-hill', 'shore-blocks', 'waymark')],
]


class Glb:
    def __init__(self, path):
        data = open(path, 'rb').read(); size = struct.unpack('<I', data[12:16])[0]
        self.json, self.bytes = json.loads(data[20:20 + size]), data[28 + size:]
        self.names = {n['name']: i for i, n in enumerate(self.json['nodes']) if 'name' in n}

    def read(self, index):
        a = self.json['accessors'][index]; view = self.json['bufferViews'][a['bufferView']]; kind = np.dtype(TYPES[a['componentType']]); many = SIZES[a['type']]
        raw = np.ndarray((a['count'], many), kind, self.bytes, view.get('byteOffset', 0) + a.get('byteOffset', 0), (view.get('byteStride') or kind.itemsize * many, kind.itemsize))
        return raw / np.iinfo(kind).max if a.get('normalized') else raw.copy()

    def triangles(self, name):
        found = []

        def visit(index, above):
            node = self.json['nodes'][index]
            if 'matrix' in node: here = above @ np.array(node['matrix'], float).reshape(4, 4).T
            else:
                if node.get('rotation', [0, 0, 0, 1]) != [0, 0, 0, 1]: raise ValueError(f'{name}: a turned node')
                step = np.diag([*node.get('scale', [1, 1, 1]), 1.0]); step[:3, 3] = node.get('translation', [0, 0, 0]); here = above @ step
            if 'mesh' in node:
                for p in self.json['meshes'][node['mesh']]['primitives']:
                    points = np.c_[self.read(p['attributes']['POSITION']).astype(float), np.ones(self.json['accessors'][p['attributes']['POSITION']]['count'])] @ here.T
                    found.append(points[:, :3][self.read(p['indices'])[:, 0].astype(int).reshape(-1, 3)])
            for child in node.get('children', []): visit(child, here)
        visit(self.names[name], np.eye(4)); return np.concatenate(found)


class Scene:
    def __init__(self, store):
        path, = glob.glob(f'{store}/{SCENE}/*/descriptor.json')
        self.store, self.about = store, json.load(open(path)); self.instances = {i['id']: i for i in self.about['instances']}; self.files = {}

    def triangles(self, which, level):
        """Of one instance, in the place it has in the level."""
        i = self.instances[which]; key = (i['assetId'], level)
        if key not in self.files: self.files[key] = [Glb(p) for p in glob.glob(f'{self.store}/{key[0]}/*/*lod{level}.glb')]
        name = f"{i['node']}/lod{level}"; file = next((f for f in self.files[key] if name in f.names), None)
        if file is None: raise KeyError(name)
        t = file.triangles(name); m = np.array(i['matrix'], float).reshape(4, 4).T
        return t @ m[:3, :3].T + m[:3, 3] - [MIDDLE[0], 0, MIDDLE[1]]


def tops(triangles, x0, z0, cell, wide, deep, heights):
    """The highest point of the triangles above each point of a grid."""
    low, high = triangles.min(1), triangles.max(1)
    near = (high[:, 0] >= x0) & (low[:, 0] <= x0 + cell * wide) & (high[:, 2] >= z0) & (low[:, 2] <= z0 + cell * deep)
    for p, q, r in triangles[near]:
        i0, i1 = max(0, int(np.ceil((min(p[0], q[0], r[0]) - x0) / cell))), min(wide - 1, int(np.floor((max(p[0], q[0], r[0]) - x0) / cell)))
        j0, j1 = max(0, int(np.ceil((min(p[2], q[2], r[2]) - z0) / cell))), min(deep - 1, int(np.floor((max(p[2], q[2], r[2]) - z0) / cell)))
        area = (q[2] - r[2]) * (p[0] - r[0]) + (r[0] - q[0]) * (p[2] - r[2])
        if i1 < i0 or j1 < j0 or abs(area) < 1e-9: continue
        x, z = x0 + cell * np.arange(i0, i1 + 1), (z0 + cell * np.arange(j0, j1 + 1))[:, None]
        u = ((q[2] - r[2]) * (x - r[0]) + (r[0] - q[0]) * (z - r[2])) / area; v = ((r[2] - p[2]) * (x - r[0]) + (p[0] - r[0]) * (z - r[2])) / area; w = 1 - u - v
        y = np.where((u >= -1e-6) & (v >= -1e-6) & (w >= -1e-6), u * p[1] + v * q[1] + w * r[1], -np.inf)
        part = heights[j0:j1 + 1, i0:i1 + 1]; np.maximum(part, y, out=part)


def corner(h, pick, back=0):
    """`pick` of each square of two by two points; `back`: with the points before instead of after."""
    p = np.pad(h, ((back, 1 - back), (back, 1 - back)), constant_values=-np.inf)
    return pick(pick(p[:-1, :-1], p[1:, :-1]), pick(p[:-1, 1:], p[1:, 1:]))


def cells(scene, which, cell, parts=((-999, 999, 999),), thin=None, shrink=0, floor=None):
    """Heights of one thing on a grid of cells, in steps of 25 cm."""
    t = scene.triangles(which, 1); fine = 0.25; low, high = t.min((0, 1)), t.max((0, 1))
    x0, z0 = np.floor(low[0]) - 1, np.floor(low[2]) - 1; wide, deep = (int((high[a] - o) / fine) + 9 for a, o in ((0, x0), (2, z0)))
    wide, deep = ((n + 7) // 8 * 8 for n in (wide, deep)); h = np.full((deep, wide), -np.inf); xs = x0 + fine * (np.arange(wide) + 0.5)
    for a, b, ceiling in parts:
        one = np.full_like(h, -np.inf); tops(t[t[:, :, 1].max(1) <= ceiling], x0 + fine / 2, z0 + fine / 2, fine, wide, deep, one)
        inside = (xs >= a) & (xs < b); h[:, inside] = one[:, inside]
    if thin is not None:
        opened = corner(corner(h, np.minimum), np.maximum, 1); h = np.where(h > max(thin, 0), np.maximum(opened, np.where(opened < thin, np.minimum(h, thin), -np.inf) if thin else -np.inf), h)
    n = int(cell / fine); h = h.reshape(deep // n, n, wide // n, n).max((1, 3))
    for _ in range(shrink): h = np.minimum(corner(h, np.minimum), corner(h, np.minimum, 1))
    if floor is not None: h = np.where(h > floor + 0.35, h, -np.inf)
    return x0, z0, np.round(h * 4) / 4


def boxes(x0, z0, h, cell, bottom):
    """Covers cells of the same height with few boxes."""
    out, free = [], np.isfinite(h)
    for j, i in np.argwhere(free):
        if not free[j, i]: continue
        y = h[j, i]; a = i
        while a < h.shape[1] and free[j, a] and h[j, a] == y: a += 1
        b = j + 1
        while b < h.shape[0] and free[b, i:a].all() and (h[b, i:a] == y).all(): b += 1
        free[j:b, i:a] = False; out.append([x0 + i * cell, x0 + a * cell, bottom, y, z0 + j * cell, z0 + b * cell])
    return out


def main(store, out):
    scene = Scene(store); x0, x1, z0, z1 = LAND; wide, deep = x1 - x0 + 1, z1 - z0 + 1; land = np.full((deep, wide), -np.inf)
    for which, i in scene.instances.items():
        if re.match(r'AF-TERRAIN-001/|AF-PROP-001/ground_', i['node']): tops(scene.triangles(which, 0), x0, z0, 1, wide, deep, land)
    things = {}
    for which, cell, options in THINGS:
        x, z, h = cells(scene, which, cell, **options); floor = options.get('floor')
        bottom = floor if floor is not None else -1.5 if h[np.isfinite(h)].min() < 2 or 'ship' in which or 'trawler' in which or 'boat' in which else np.floor(scene.triangles(which, 1)[:, :, 1].min()) - 1
        things[which] = [[float(f'{v:.2f}') for v in b] for b in boxes(x, z, h, cell, bottom) if b[3] > b[2]]
    cm = np.round(land.clip(-9, 60) * 100).astype(int).ravel().tolist()
    shape = {'land': {'x': x0, 'z': z0, 'cell': 1, 'wide': wide, 'deep': deep, 'cm': cm}, 'things': things}
    with open(out, 'w') as f: f.write(json.dumps(shape, separators=(',', ':')) + '\n')
    print(SCENE, scene.about['revision'], f"{sum(map(len, things.values()))} boxes", {k: len(v) for k, v in things.items()})


if __name__ == '__main__': main(*sys.argv[1:])
