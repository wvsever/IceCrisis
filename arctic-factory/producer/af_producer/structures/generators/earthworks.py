"""Ground that people have made level for a works: blasted-rock fill, and the worked surface that lies on it.

Two generators, because a part has one material: `rock-fill` is drawn in the rock of the landscape, `yard-surface` in the material of
structures. A scene lays the surface `beside` the fill. Call a fill `ground-...`: scenes let other parts stand on those.
"""
import numpy as np
from ..components import enclosures, winter  # noqa: F401  they register their components
from ..design import Finish, Group, List, Number, Point, generator, place
from ...fields import fbm, smoothstep
from ..ground import pad


@generator("rock-fill", material="af-rock", snow=.62,
           parameters=dict(size=Point(size=2), depth=Number(3, 20, 12), stones=Number(1, 4, 1, "factor; larger blocks, and fewer triangles for a large fill")))
def rock_fill(k, p, components, materials):
    """Level top of `size` x, z at its place, with rubble sides that go down `depth` metres outside it."""
    pad(p.size[0] / 2, p.size[1] / 2, p.depth, p.stones)(k)


def _off(x, z, points, width):
    """Distance from a path in metres, as if its wheels ran `width` wide: 1 at the edge of what they keep bare."""
    q = np.array(points, float); best = np.full(x.shape, np.inf)
    for a, b in zip(q[:-1], q[1:]):
        v = b - a; t = np.clip(((x - a[0]) * v[0] + (z - a[1]) * v[1]) / max(v @ v, 1e-9), 0, 1)
        best = np.minimum(best, np.hypot(x - a[0] - t * v[0], z - a[1] - t * v[1]))
    return best / (width / 2)


def _inside(p, components, materials):
    w, l = (s / 2 for s in p.size)
    for i, lane in enumerate(p.lanes):
        if any(abs(x) > w or abs(z) > l for x, z in lane.points):
            yield f"lane {i + 1} leaves the yard"


@generator("yard-surface", check=_inside, components=("mesh-fence", "snow-bank", "equipment-cabin"),
           parameters=dict(size=Point(size=2), snow=Number(0, 1, .6, "share of the yard under snow, away from the lanes"), drifts=Number(1, 30, 9, "metres between drifts"),
                           bank=Number(0, 2, 0, "metres; height of the snow ploughed against the edge"),
                           lanes=List(Group(points=List(Point(size=2), 2, 30), width=Number(2, 20, 6)), most=12, default=())),
           materials=dict(ground=Finish("asphalt", (.9, .88, .84), .45)))
def yard_surface(k, p, components, materials):
    """Gravel or asphalt 4 cm above its place, under blown snow that ploughs and wheels have cleared from the lanes (x, z)."""
    step = (.8, 2.0, 5.0)[k.detail]; w, l = p.size; seed = 300 + int(k.rand("snow") * 600)
    x, z = (np.linspace(-s / 2, s / 2, int(np.ceil(s / step)) + 1) for s in (w, l)); X, Z = np.meshgrid(x, z[::-1]); R, C = X.shape
    lie = .5 + .9 * fbm(X / p.drifts, Z / (.6 * p.drifts), seed, 4) + .35 * fbm(X / 1.9, Z / 1.3, seed + 1, 2) + (p.snow - .5) * 1.5
    for lane in p.lanes:
        off = _off(X + 1.2 * fbm(X / 11, Z / 11, seed + 2, 2), Z + 1.2 * fbm(X / 11, Z / 11, seed + 3, 2), lane.points, lane.width)
        worn = 1 - smoothstep(.7, 1.35, off); film = .30 + .75 * fbm(X / 3.1, Z / 3.1, seed + 5, 3) + .22 * np.exp(-(off / .22) ** 2)      # packed snow stays in patches and between the wheels
        lie = lie * (1 - worn) + np.minimum(lie, film * p.snow * 1.3) * worn + .35 * np.exp(-((off - 1.3) / .22) ** 2) * p.snow      # what the blade leaves at its side
    lie = np.clip(lie, 0, 1); rim = np.minimum(w / 2 - np.abs(X), l / 2 - np.abs(Z)); lie = np.maximum(lie, p.snow * smoothstep(2.5, 0, rim))
    i = (np.arange(R - 1)[:, None] * C + np.arange(C - 1)).ravel()
    heap = p.bank * np.clip(1 - ((rim - 2.1) / 1.9) ** 2, 0, 1) * (.75 + .9 * fbm(X / 4, Z / 4, seed + 4, 3)); lane = np.ones_like(X)
    for path in p.lanes:                                        # a lane that reaches the edge leaves through a gap
        lane = np.minimum(lane, smoothstep(.9, 1.6, _off(X, Z, path.points, path.width)))
    Y = np.where(rim < .01, -.25, .04 + np.maximum(heap, 0) * lane); dz, dx = np.gradient(np.maximum(Y, .04), z[::-1], x)
    n = np.stack([-dx, np.ones_like(X), -dz], -1).reshape(-1, 3); n /= np.linalg.norm(n, axis=1)[:, None]
    q = np.stack([X, Y, Z], -1).reshape(-1, 3)
    k.add(q, np.concatenate([np.stack([i, i + 1, i + C + 1], 1), np.stack([i, i + C + 1, i + C], 1)]), n, q[:, [0, 2]], *materials.ground, snow=lie.ravel())
    place(k, components, materials)
