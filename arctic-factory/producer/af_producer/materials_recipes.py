"""Procedural surface recipes for the four Arctic Factory materials.

Each recipe returns linear albedo (H, W, 3), height in metres (H, W),
roughness (H, W) and cavity strength for occlusion. Image right is +U, image
down is +V (glTF). On cliffs U is horizontal and strata run along U; on snow
the wind blows towards +U.

Lattice counts are cells per tile, so feature size = tileMetres / count.
"""
from __future__ import annotations

import numpy as np

from .materials_noise import blur, cellular, fbm, gradient, per_cell, smoothstep, soften


def _grid(resolution: int):
    c = (np.arange(resolution, dtype=np.float64) + 0.5) / resolution
    return np.meshgrid(c, c)


def _rgb(*c):
    return np.array(c, np.float32)


def _blend(base, colour, t):
    return base + (colour - base) * t[..., None]


def _even(albedo, resolution, amount):
    """Flatten tile-scale brightness so no patch marks the repeat."""
    luma = albedo.mean(-1)
    broad = blur(luma, resolution / 24)
    # Linear in the ratio: float32 powers differ between NumPy versions.
    return albedo * (1 + np.float32(amount) * (np.float32(luma.mean(dtype=np.float64)) / broad - 1))[..., None]


def rock(resolution: int, seed: int, tile: float):
    """Banded gneiss with mafic layers, joint-bounded blocks and sparse lichen."""
    u, v = _grid(resolution)
    # Gentle folding bends the strata. The warp slope stays well below 1, or
    # layers close into eye shapes that give the tile away.
    fold = fbm(u, v, 3, 3, seed, 1, 3, 0.35)
    wobble = fbm(u, v, 9, 12, seed, 2, 3)
    s = v + 0.026 * fold + 0.004 * wobble
    t = u + 0.03 * fbm(u, v, 3, 4, seed, 3, 3)

    # Fractured blocks at four scales: each block has its own offset and tilt,
    # so breaks read as planar faces and ledges instead of drawn lines.
    facets = np.zeros(u.shape, np.float32)
    joint = np.zeros(u.shape, np.float32)
    tone = np.zeros(u.shape, np.float32)
    ragged_u = 0.012 * fbm(u, v, 14, 18, seed, 4, 5, 0.6)
    ragged_v = 0.007 * fbm(u, v, 14, 18, seed, 5, 5, 0.6)
    scales = ((11, 14, 0.10, 0.26), (19, 33, 0.055, 0.15), (43, 71, 0.026, 0.065), (110, 170, 0.007, 0.022))
    for i, (nx, ny, lift, tilt) in enumerate(scales):
        salt = 20 + 10 * i
        # Shear, now to one side and now to the other, keeps faces oblique rather than brick-like. A full shear would
        # draw every block out into a diagonal sliver; this triangle wave still closes at the tile's edge.
        wave = (s + 0.37 * i) % 1
        shear = 0.55 * np.minimum(wave, 1 - wave)
        fade = 0.5 ** i                                  # half a cell of offset: or joints of all scales gather at u = 0
        _, gap, cell, dx, dy = cellular(t + 0.5 / nx + shear + ragged_u * fade, s + ragged_v * fade, nx, ny, seed, salt)
        gx = per_cell(cell, nx, ny, seed, salt + 2) - 0.5
        gy = per_cell(cell, nx, ny, seed, salt + 3) - 0.30
        block = lift * (per_cell(cell, nx, ny, seed, salt + 1) - 0.5) + tilt * (gx * dx + gy * dy)
        # Weathering rounds the edges of big blocks most.
        bevel = (0.040, 0.022, 0.0, 0.0)[i] * resolution / tile
        facets += blur(block, bevel) if bevel >= 1 else block
        if i < 2:
            openness = smoothstep(0.05, 0.60, gradient(t, s, nx, ny, seed, salt + 4))
            joint = np.maximum(joint, (1 - smoothstep(0.0, (0.035, 0.06)[i], gap)) * openness)
        tone += (0.16, 0.22, 0.25, 0.20)[i] * (per_cell(cell, nx, ny, seed, salt + 5) - 0.5)
    facets = soften(facets)

    # Foliation: noise stretched along strata at metre to centimetre thickness. The thinner the layer the shorter it
    # runs, and it hardly shows in the relief: long fine ridges look like fur on every slope.
    coarse = fbm(t, s, 3, 13, seed, 60, 3)
    medium = fbm(t, s, 22, 60, seed, 61, 3)
    fine = fbm(t, s, 120, 190, seed, 62, 2)
    band = 0.75 * coarse + 0.80 * medium + 0.45 * fine
    rough = fbm(u, v, 24, 30, seed, 63, 5, 0.65)
    grain = gradient(u, v, resolution * 3 // 8, resolution * 3 // 8, seed, 64)
    grain2 = gradient(2 * u + v, 2 * v - u, resolution // 13, resolution // 13, seed, 65)

    height = facets + 0.012 * medium + 0.004 * fine + 0.065 * rough + 0.0025 * grain2 + 0.0014 * grain
    height -= 0.035 * joint

    mafic = smoothstep(0.10, 0.52, band)
    pale = smoothstep(0.14, 0.55, -band)
    albedo = np.broadcast_to(_rgb(0.182, 0.174, 0.164), u.shape + (3,)).copy()
    albedo = _blend(albedo, _rgb(0.072, 0.071, 0.073), 0.85 * mafic)
    albedo = _blend(albedo, _rgb(0.345, 0.325, 0.295), 0.80 * pale)
    albedo *= (1 + 0.45 * tone + 0.22 * rough + 0.16 * grain + 0.16 * grain2)[..., None]

    # Iron staining seeps from joints and mafic layers, dragged downslope (+V).
    seep = fbm(u, v, 22, 6, seed, 70, 4, 0.6)
    iron = smoothstep(0.0, 0.40, seep) * smoothstep(0.02, 0.45, blur(joint, resolution / 200) + 0.25 * mafic)
    albedo = _blend(albedo, _rgb(0.205, 0.130, 0.080), 0.45 * iron)

    # Lichen: thin ragged crusts of mixed size, gathered in loose colonies.
    colony = smoothstep(0.02, 0.42, fbm(u, v, 9, 11, seed, 81, 5, 0.6))
    crust = np.zeros(u.shape, np.float32)
    for i, n in enumerate((97, 211)):
        ring = 0.35 * fbm(u, v, n * 2, n * 2, seed, 90 + i, 2) if resolution >= 512 else 0
        f1, _, cell, _, _ = cellular(u, v, n, n, seed, 80 + 5 * i, 1.0)
        kind = per_cell(cell, n, n, seed, 82 + 5 * i)
        size = 0.10 + 0.55 * per_cell(cell, n, n, seed, 83 + 5 * i) ** 2
        patch = (1 - smoothstep(0.6, 1.15, f1 / size + ring)) * colony * (1 - 0.8 * joint)
        albedo = _blend(albedo, _rgb(0.060, 0.059, 0.055), 0.60 * patch * (kind < 0.62))
        albedo = _blend(albedo, _rgb(0.255, 0.265, 0.205), 0.55 * patch * ((kind >= 0.62) & (kind < 0.98)))
        albedo = _blend(albedo, _rgb(0.300, 0.150, 0.055), 0.50 * patch * (kind >= 0.98))
        crust = np.maximum(crust, patch)
    albedo = _even(albedo, resolution, 0.8)
    albedo *= (1 - 0.40 * joint)[..., None]
    height += 0.0012 * crust

    roughness = 0.80 + 0.06 * rough + 0.04 * grain2 - 0.06 * mafic + 0.09 * crust + 0.05 * iron
    return albedo, height, roughness, 0.9


def snow(resolution: int, seed: int, tile: float):
    """Wind-packed snow: low sastrugi, patchy ripples and grain clusters."""
    u, v = _grid(resolution)
    y = v + 0.022 * fbm(u, v, 4, 4, seed, 1, 3, 0.35)
    base = fbm(u, y, 3, 7, seed, 2, 2)
    # Reading the noise at a height-dependent U steepens the faces that meet
    # the wind and leaves long tapering tails downwind.
    first = fbm(u, y, 5, 14, seed, 3, 2, 0.4)
    drift = fbm(u + 0.050 * first, y, 5, 14, seed, 3, 2, 0.4)
    second = fbm(u, y, 11, 34, seed, 4, 2, 0.45)
    tails = fbm(u + 0.020 * second, y + 0.01 * drift, 11, 34, seed, 4, 2, 0.45)
    exposed = smoothstep(-0.15, 0.45, base + 0.5 * drift)

    # Thin eroded plates only where the pack is exposed, with rounded lips.
    plate_field = 2.2 * drift + 0.9 * tails + 0.12 * fbm(u, y, 22, 50, seed, 5, 3)
    step = plate_field - np.floor(plate_field)
    plates = np.floor(plate_field) + smoothstep(0.0, 0.55, step)

    # Ripples cross the wind at 10 to 25 cm wavelength, in patches.
    ru = u + 0.020 * fbm(u, v, 7, 7, seed, 6, 3)
    rv = v + 0.020 * fbm(u, v, 7, 7, seed, 7, 3)
    ripples = gradient(ru, rv, 48, 15, seed, 8)
    ripple_mask = smoothstep(0.0, 0.5, fbm(u, v, 5, 5, seed, 9, 3)) * (1 - 0.7 * exposed)

    lumps = fbm(u, v, 34, 38, seed, 12, 5, 0.7)
    grain = gradient(u, v, resolution * 3 // 8, resolution * 3 // 8, seed, 10)
    grain2 = gradient(2 * u + v, 2 * v - u, resolution // 11, resolution // 11, seed, 11)

    height = (
        0.040 * base + 0.050 * drift + 0.016 * tails + 0.012 * plates * exposed
        + 0.007 * ripples * ripple_mask + 0.0065 * lumps + 0.0010 * grain2 + 0.0010 * grain
    )
    albedo = _blend(
        np.broadcast_to(_rgb(0.900, 0.910, 0.918), u.shape + (3,)), _rgb(0.850, 0.872, 0.894), 0.8 * exposed
    )
    albedo = albedo * (1 + 0.020 * lumps + 0.022 * grain + 0.014 * grain2)[..., None]
    roughness = 0.84 - 0.15 * exposed + 0.04 * lumps + 0.05 * grain
    return albedo, height, roughness, 0.35


def _cracks(u, v, n, seed, salt, warp, width, gaps):
    """Crack network with varying width; higher gaps removes more reaches."""
    wu = u + warp * fbm(u, v, n + 1, n + 1, seed, salt, 6, 0.55)
    wv = v + warp * fbm(u, v, n + 1, n + 1, seed, salt + 1, 6, 0.55)
    _, gap, _, _, _ = cellular(wu, wv, n, n, seed, salt + 2, 1.0)
    reach = smoothstep(gaps - 0.12, gaps + 0.35, fbm(u, v, n + 1, n + 1, seed, salt + 3, 3))
    distance = gap / n
    w = np.float32(width) * (0.15 + 0.85 * reach)
    return (1 - smoothstep(0.35, 1.0, distance / w)) * smoothstep(0.0, 0.25, reach), distance, reach


def sea_ice(resolution: int, seed: int, tile: float):
    """Pale first-year ice: refrozen cracks, hairlines, frost and brine bubbles."""
    u, v = _grid(resolution)
    undulate = fbm(u, v, 4, 4, seed, 1, 4)
    mottled = fbm(u, v, 13, 13, seed, 2, 5, 0.65)
    # Oblique integer shears turn the cell network into crossing fracture sets.
    lead, lead_distance, reach = _cracks(u + v, v, 8, seed, 10, 0.024, 0.0050, -0.02)
    hair, _, _ = _cracks(u, v - u, 13, seed, 20, 0.018, 0.0030, -0.08)
    hair2, _, _ = _cracks(u, v, 31, seed, 30, 0.009, 0.0018, 0.10)
    rim = (1 - smoothstep(0.004, 0.017, lead_distance)) * (1 - lead) * reach * smoothstep(-0.25, 0.25, mottled)

    frost_field = fbm(u, v, 13, 19, seed, 40, 6, 0.78)
    crystals = gradient(u, v, resolution * 3 // 8, resolution * 3 // 8, seed, 41)
    clumps = fbm(u, v, resolution // 12, resolution // 12, seed, 42, 2)
    frost = smoothstep(-0.05, 0.30, frost_field + 0.16 * clumps) * (1 - 0.75 * lead)
    clear = smoothstep(0.0, 0.38, -frost_field)

    bubbles = np.zeros(u.shape, np.float32)
    swarm = smoothstep(-0.05, 0.35, fbm(u, v, 15, 15, seed, 52, 3))
    for i, n in enumerate((130, 260)):
        f1, _, cell, _, _ = cellular(u, v, n, n, seed, 50 + 10 * i)
        size = 0.05 + 0.33 * per_cell(cell, n, n, seed, 51 + 10 * i) ** 3
        bubbles = np.maximum(bubbles, (1 - smoothstep(0.7, 1.2, f1 / size)) * swarm)
    bubbles *= np.maximum(clear, 0.6 * lead)

    height = (
        0.022 * undulate + 0.009 * mottled - 0.007 * lead + 0.007 * rim - 0.005 * hair - 0.003 * hair2
        + 0.0050 * frost * (1 + 0.9 * clumps) + 0.0014 * frost * crystals
    )
    albedo = np.broadcast_to(_rgb(0.615, 0.655, 0.672), u.shape + (3,)).copy()
    albedo = _blend(albedo, _rgb(0.480, 0.548, 0.578), 0.75 * clear)
    albedo = _blend(albedo, _rgb(0.385, 0.470, 0.508), 0.75 * lead)
    albedo = _blend(albedo, _rgb(0.410, 0.495, 0.530), 0.60 * np.maximum(hair, 0.7 * hair2))
    albedo = _blend(albedo, _rgb(0.765, 0.785, 0.795), 0.75 * np.maximum(frost, 0.8 * rim))
    albedo = _blend(albedo, _rgb(0.770, 0.800, 0.812), 0.75 * bubbles)
    albedo *= (1 + 0.07 * mottled + 0.035 * crystals * frost)[..., None]
    albedo = _even(albedo, resolution, 0.6)
    roughness = 0.42 - 0.12 * clear - 0.08 * lead + 0.30 * np.maximum(frost, rim) + 0.05 * mottled
    roughness += 0.10 * np.maximum(hair, hair2) + 0.05 * crystals * frost
    return albedo, height, roughness, 0.5


def glacial_ice(resolution: int, seed: int, tile: float):
    """Foliated glacier ice: white bubbly layers, thin clear blue ones, dirt."""
    u, v = _grid(resolution)
    fold = fbm(u, v, 3, 3, seed, 1, 4, 0.5)
    ripple = fbm(u, v, 13, 13, seed, 2, 4, 0.6)
    # Foliation dips one tile down per two tiles across; counts along s double.
    s = 2 * v + u + 0.11 * fold + 0.012 * ripple
    t = u - 0.05 * fold

    layer = fbm(t, s, 1, 9, seed, 10, 3, 0.7)
    lamina = fbm(t, s, 2, 47, seed, 11, 2, 0.6)
    strength = smoothstep(-0.35, 0.25, fbm(u, v, 4, 4, seed, 12, 4))
    shade = 0.8 * layer + 0.55 * lamina * (0.4 + 0.6 * strength)
    # Clear folia are thin: a narrow slice of the phase of a layered field.
    folia = np.abs(fbm(t, s, 1, 13, seed, 13, 2, 0.5) + 0.06 * lamina)
    clear = (1 - smoothstep(0.012, 0.060, folia)) * smoothstep(0.1, 0.8, strength)
    clear = np.maximum(clear, 0.25 * smoothstep(0.28, 0.60, shade))
    milky = smoothstep(0.0, 0.45, -shade)

    # Melt scallops on the exposed face: cusped, soft-floored cups.
    wu = u + 0.016 * fbm(u, v, 14, 14, seed, 20, 3)
    wv = v + 0.016 * fbm(u, v, 14, 14, seed, 21, 3)
    a1, _, _, _, _ = cellular(wu + wv, wv, 24, 24, seed, 22)
    b1, _, _, _, _ = cellular(wu, wv - wu, 55, 55, seed, 23)
    scallop = smoothstep(-0.4, 0.3, fbm(u, v, 5, 5, seed, 24, 3))
    cups = (0.055 * a1 * a1 + 0.018 * b1 * b1) * (0.35 + 0.65 * scallop)

    # Broad spall faces, without drawn outlines.
    ru = u + v + 0.040 * fbm(u, v, 9, 9, seed, 30, 6, 0.6)
    rv = v + 0.040 * fbm(u, v, 9, 9, seed, 31, 6, 0.6)
    _, _, cell, dx, dy = cellular(ru, rv, 9, 11, seed, 32)
    facet = 0.03 * per_cell(cell, 9, 11, seed, 33)
    facet = facet + 0.12 * ((per_cell(cell, 9, 11, seed, 34) - 0.5) * dx + (per_cell(cell, 9, 11, seed, 35) - 0.5) * dy)
    facet = blur(facet, 0.10 * resolution / tile)

    # Healed fractures: thin white traces across the foliation.
    trace, _, _ = _cracks(u - v, v, 8, seed, 70, 0.02, 0.0024, 0.05)

    grain = gradient(u, v, resolution * 3 // 8, resolution * 3 // 8, seed, 40)
    patchy = fbm(u, v, 19, 19, seed, 41, 6, 0.7)
    crust = smoothstep(-0.05, 0.35, fbm(u, v, 9, 9, seed, 42, 6, 0.7))

    bub, _, cell, _, _ = cellular(u, v, 190, 190, seed, 50)
    size = 0.05 + 0.30 * per_cell(cell, 190, 190, seed, 51) ** 3
    bubbles = (1 - smoothstep(0.7, 1.25, bub / size)) * smoothstep(-0.1, 0.4, patchy)

    # Dirt lies in a few thin folia, broken into specks along their length.
    dirt_line = 1 - smoothstep(0.004, 0.030, np.abs(fbm(t, s, 1, 5, seed, 60, 2, 0.4)))
    specks = smoothstep(-0.10, 0.45, fbm(u, v, 40, 40, seed, 61, 5, 0.85) + 0.35 * grain)
    dirt = dirt_line * specks * smoothstep(0.0, 0.35, fbm(u, v, 5, 5, seed, 62, 4))

    # Sun and melt leave old ice as a rind of coarse, loosely bonded crystals: isotropic lumps from a hand down to a
    # fingertip. The folia stay a matter of colour; as relief, repeated at several scales, they read as pen strokes.
    _, c2, cell, _, _ = cellular(wu, wv, 72, 72, seed, 80)
    _, d2, _, _, _ = cellular(wu + 0.5 * wv, wv, 170, 170, seed, 81)
    rind = smoothstep(-0.45, 0.25, fbm(u, v, 7, 7, seed, 82, 5, 0.7))
    lumps = 0.030 * smoothstep(0, 0.45, c2) * per_cell(cell, 72, 72, seed, 83) + 0.010 * smoothstep(0, 0.45, d2)
    height = (
        facet + cups + rind * lumps + 0.006 * layer - 0.002 * clear + 0.022 * patchy
        + 0.0025 * grain * np.maximum(crust, rind) - 0.003 * trace
    )
    clear = 0.6 * blur(clear, 0.05 * resolution / tile) + 0.12 * clear
    albedo = np.broadcast_to(_rgb(0.520, 0.598, 0.638), u.shape + (3,)).copy()
    albedo = _blend(albedo, _rgb(0.690, 0.728, 0.748), 0.80 * np.maximum(milky, 0.8 * crust))
    albedo = _blend(albedo, _rgb(0.155, 0.325, 0.435), 0.78 * clear * (1 - 0.35 * crust))
    albedo = _blend(albedo, _rgb(0.680, 0.730, 0.752), 0.55 * np.maximum(bubbles, trace))
    albedo = _blend(albedo, _rgb(0.160, 0.138, 0.112), 0.75 * dirt)
    albedo *= (1 + 0.12 * patchy + 0.04 * grain)[..., None]
    albedo = _even(albedo, resolution, 0.5)
    roughness = 0.32 - 0.12 * clear + 0.20 * np.maximum(milky, crust) + 0.35 * dirt + 0.08 * patchy + 0.12 * trace
    return albedo, height, roughness, 0.6


RECIPES = {
    "af-rock": rock,
    "af-snow": snow,
    "af-sea-ice": sea_ice,
    "af-glacial-ice": glacial_ice,
}
