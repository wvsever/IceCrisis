"""Blasted-rock fill: the level sites on which houses, tanks and stores stand where the bedrock is too rough."""
import numpy as np
from ..fields import fbm, smoothstep
from .kit import Part

DEPTH = 12.0        # the fill reaches this far below the level top, and the clearance check of a scene requires its rim to end under the terrain


def pad(half_x, half_z, depth=DEPTH, grid=1.0):
    """A level top of the given half size with rubble sides of about 52 degrees and a ragged edge. `grid` widens the mesh of a larger
    pad, so that it needs no more triangles than a small one."""
    reach = depth / 1.3 + 1.8
    def make(k):
        step = (.45, 1.1, 2.6)[k.detail] * grid; seed = 40 + int(half_x * 7 + half_z)
        nx, nz = (int(np.ceil(2 * (h + reach) / step)) for h in (half_x, half_z))
        x, z = np.linspace(-half_x - reach, half_x + reach, nx + 1), np.linspace(half_z + reach, -half_z - reach, nz + 1)
        gx, gz = np.meshgrid(x, z)
        far = np.hypot(np.maximum(np.abs(gx) - half_x + 1, 0), np.maximum(np.abs(gz) - half_z + 1, 0)) - 1
        out = np.maximum(far + 1.3 * fbm(gx / 5, gz / 5, seed, 3) * smoothstep(-1, 1, far), 0)
        # stones: each cell of a jittered lattice is one tilted block
        cx, cz = gx + .8 * fbm(gx / 2, gz / 2, seed + 1, 2), gz + .8 * fbm(gx / 2, gz / 2, seed + 2, 2)
        block = fbm(np.floor(cx / 1.1) * .37, np.floor(cz / .9) * .41, seed + 3, 2) * .8
        y = .05 * fbm(gx / 1.7, gz / 1.7, seed + 4, 3) - .03 - depth * np.clip(out * 1.3 / depth, 0, 1) + block * smoothstep(0, 2, out)
        k.grid(np.stack([gx, np.maximum(y, -depth), gz], -1), "masonry", crease=50)
    return make


PARTS = (
    Part("ground_small", "Rock fill for a hut or drying rack", "land", pad(6.5, 8.5), .62, "af-rock"),
    Part("ground_large", "Rock fill for a tank, boathouse or stack", "land", pad(9.5, 13.5), .62, "af-rock"),
    Part("ground_yard", "Rock fill for a store or tank", "land", pad(6.5, 6.5), .62, "af-rock"),
    Part("ground_house", "Rock fill for a small house and its drifts", "land", pad(8.2, 10.2, 13.6, 1.16), .62, "af-rock"),
    Part("ground_hall", "Rock fill for a church or large house and its drifts", "land", pad(11.8, 14.0, 12.8, 1.1), .62, "af-rock"),
)
