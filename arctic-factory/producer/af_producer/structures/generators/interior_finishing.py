"""Low-cost interior finishing using existing structure surfaces.

No new texture atlas, shader, external asset or runtime dependency.
Metres, +Y up, deterministic variation in the existing sRGB tint contract.
"""
import math


def floor(k, width, depth, finish, board_width):
    """Staggered timber board finish with millimetre joints at LOD0.

    Preserve the original slab's bounds and floor level. Non-timber floors,
    disabled board courses and distant LODs keep the original slab.
    """
    if k.detail or finish.surface != "timber" or not board_width:
        k.box((0, -.06, 0), (width, .12, depth), *finish, along="x")
        return
    gap = .002
    # Recessed continuous backing makes the joints opaque.
    k.box((0, -.0615, 0), (width, .117, depth), finish.surface,
          tuple(v * .78 for v in finish.tint), finish.wear, along="x")
    rows = math.ceil(depth / board_width)
    pitch = depth / rows
    for row in range(rows):
        z0 = -depth / 2 + row * pitch
        z1 = -depth / 2 + (row + 1) * pitch
        if row:
            z0 += gap / 2
        if row + 1 < rows:
            z1 -= gap / 2
        x = -width / 2
        end = min(width / 2, x + k.rand(("floor", row, "start"), .45, 1.65))
        j = 0
        while x < width / 2 - 1e-8:
            # Merge a very short end piece rather than drawing a sliver.
            if width / 2 - end < .12:
                end = width / 2
            left = x + (gap / 2 if j else 0)
            right = end - (gap / 2 if end < width / 2 else 0)
            tint = tuple(min(1., v * k.rand(("floor", row, j, "tint"), .94, 1.06))
                         for v in finish.tint)
            with k.using(shift=(k.rand(("floor", row, j, "u"), 0, 4),
                                k.rand(("floor", row, j, "v"), 0, 4))):
                k.panel((left, 0, z1), (right, 0, z1), (left, 0, z0),
                        finish.surface, tint, finish.wear, along=(1, 0, 0), cell=4)
            x = end
            j += 1
            end = min(width / 2, x + k.rand(("floor", row, j, "length"), 1.2, 2.0))


def soft_box(k, centre, size, finish, radius=.025, along=None):
    """Closed chamfered solid at LOD0, ordinary box at distant LODs.

    Four horizontal rings preserve the exact envelope; chamfers catch light
    on cushion seams and furniture edges without a new material or modifier.
    """
    if k.detail:
        k.box(centre, size, *finish, along=along)
        return
    x, y, z = (s / 2 for s in size)
    r = min(radius, x * .45, y * .45, z * .45)

    def ring(a, b, level, corner):
        local = [(-a + corner, -b), (a - corner, -b), (a, -b + corner),
                 (a, b - corner), (a - corner, b), (-a + corner, b),
                 (-a, b - corner), (-a, -b + corner)]
        return [(centre[0] + u, centre[1] + level, centre[2] + v) for u, v in local]

    rings = [ring(x - r, z - r, -y, r / 2),
             ring(x, z, -y + r, r),
             ring(x, z, y - r, r),
             ring(x - r, z - r, y, r / 2)]
    grain = {"x": (1, 0, 0), "y": (0, 1, 0), "z": (0, 0, 1), None: None}[along]
    k.poly(rings[0], *finish, along=grain)
    k.poly(rings[-1][::-1], *finish, along=grain)
    for lower, upper in zip(rings, rings[1:]):
        for i in range(8):
            j = (i + 1) % 8
            k.poly([lower[j], lower[i], upper[i], upper[j]], *finish, along=grain)
