"""Procedural surface recipes for the four Arctic Factory materials.

Each recipe returns linear albedo (H, W, 3), height in metres (H, W),
roughness (H, W) and cavity strength for occlusion. Image right is +U, image
down is +V (glTF). On cliffs U is horizontal and strata run along U; on snow
the wind blows towards +U.

Lattice counts are cells per tile, so feature size = tileMetres / count.
"""
from __future__ import annotations

import numpy as np

from .materials_noise import blur, cellular, fbm, gradient, hash_grid, per_cell, smoothstep, soften
from .materials_scans import SCANS, scan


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


def _standard(x, sigma):
    """Zero mean and unit spread in every neighbourhood, so no single feature stands out and gives the repeat away."""
    x = x - blur(x, sigma)
    return x / np.sqrt(blur(x * x, sigma) + 1e-12)


def rock(resolution: int, seed: int, tile: float):
    """Fractured, ice-worn gneiss. Relief and texture are those of a scanned cliff; bands, stains and lichen are computed."""
    u, v = _grid(resolution)
    colour, relief = scan("marble-cliff-05", resolution)
    # Turned over its diagonal, the foliation of the cliff runs along U. Each seed starts at another place in the scan.
    shift = tuple(int(x * resolution) for x in hash_grid(2, 1, seed, 1)[0])
    colour = np.roll(colour.transpose(1, 0, 2), shift, (0, 1))
    shrink = tile / SCANS["marble-cliff-05"]["tileMetres"]      # smaller in all directions alike, so slopes stay real
    relief = np.roll(relief.T, shift, (0, 1)) * np.float32(shrink)
    texel = tile / resolution

    # The broadest swells are left to the terrain. What remains is drawn steeper than scanned: that cliff is smoother than a
    # shore worn by frost, and in scenes the true slopes looked like soft clay.
    relief = 1.7 * (relief - 0.6 * blur(relief, resolution / 9))
    light = colour @ _rgb(0.2126, 0.7152, 0.0722)
    near = _standard(np.log(light), resolution / 14)            # the photograph without its large patches
    hollow = np.clip((blur(relief, 0.10 / texel) - relief) / 0.05, 0, 1) if 0.10 / texel > 0.5 else np.zeros_like(relief)

    # Gneiss: light and dark layers of decimetres, folded, whose edges break up along the scanned grain.
    fold = fbm(u, v, 3, 3, seed, 2, 3, 0.4)
    s = v + 0.045 * fold + 0.06 * relief + 0.0022 * near
    t = u + 0.03 * fbm(u, v, 3, 4, seed, 3, 3)
    band = 0.8 * fbm(t, s, 2, 9, seed, 60, 3, 0.6) + 0.7 * fbm(t, s, 5, 43, seed, 61, 3, 0.6) + 0.10 * near
    patch = smoothstep(-0.35, 0.35, fbm(u, v, 4, 4, seed, 62, 3))
    mafic = smoothstep(0.16, 0.46, band) * (0.35 + 0.65 * patch)
    pale = smoothstep(0.20, 0.55, -band)
    rough = fbm(u, v, 24, 30, seed, 63, 5, 0.65)
    grain = gradient(u, v, resolution * 3 // 8, resolution * 3 // 8, seed, 64)

    albedo = np.broadcast_to(_rgb(0.186, 0.179, 0.171), u.shape + (3,)).copy()
    albedo = _blend(albedo, _rgb(0.080, 0.079, 0.081), 0.85 * mafic)
    albedo = _blend(albedo, _rgb(0.300, 0.287, 0.268), 0.70 * pale)
    # Hue of the photograph about its own mean, held back: the cliff is warmer than northern gneiss.
    hue = colour / light[..., None]
    albedo = albedo * (1 + 0.55 * (hue / hue.mean((0, 1), dtype=np.float64).astype(np.float32) - 1))
    albedo *= np.exp(np.clip(0.27 * near, -1.1, 0.6))[..., None] * (1 + 0.06 * grain + 0.10 * rough)[..., None]

    # Iron seeps out of cracks and is dragged down the face.
    seep = smoothstep(0.0, 0.45, fbm(u, v, 22, 6, seed, 70, 4, 0.6) + 0.12 * near)
    iron = seep * smoothstep(0.05, 0.5, blur(hollow, resolution / 200) + 0.2 * mafic)
    albedo = _blend(albedo, _rgb(0.190, 0.128, 0.084), 0.40 * iron)

    # Lichen: thin crusts that keep to faces and follow the texture of the stone.
    colony = smoothstep(0.05, 0.45, fbm(u, v, 9, 11, seed, 81, 5, 0.6))
    crust = np.zeros(u.shape, np.float32)
    for i, n in enumerate((97, 211)):
        f1, _, cell, _, _ = cellular(u, v, n, n, seed, 80 + 5 * i, 1.0)
        kind = per_cell(cell, n, n, seed, 82 + 5 * i)
        size = 0.10 + 0.55 * per_cell(cell, n, n, seed, 83 + 5 * i) ** 2
        spot = (1 - smoothstep(0.6, 1.15, f1 / size + 0.14 * near)) * colony * (1 - 0.8 * hollow)
        albedo = _blend(albedo, _rgb(0.052, 0.052, 0.049), 0.60 * spot * (kind < 0.66))
        albedo = _blend(albedo, _rgb(0.250, 0.262, 0.205), 0.50 * spot * ((kind >= 0.66) & (kind < 0.985)))
        albedo = _blend(albedo, _rgb(0.300, 0.150, 0.055), 0.50 * spot * (kind >= 0.985))
        crust = np.maximum(crust, spot)
    albedo = _even(albedo, resolution, 0.8)
    albedo *= (1 - 0.35 * hollow)[..., None]

    height = relief + 0.0012 * crust + 0.0016 * near + 0.0012 * grain
    roughness = 0.80 + 0.05 * rough - 0.03 * near - 0.05 * mafic + 0.08 * crust + 0.05 * iron
    return albedo, height, roughness, 0.9


def snow(resolution: int, seed: int, tile: float):
    """Wind-packed snow: soft lumps and crumbs, with low carved noses and ripples in patches.

    The steepness of each size of bump follows two scans of snow (SNOW_SLOPES in materials_data.py): gentle at a metre,
    steepest at a few centimetres, and hardly longer along the wind than across it. Long smooth waves would show the repeat.
    """
    u, v = _grid(resolution)
    y = v + 0.022 * fbm(u, v, 4, 4, seed, 1, 3, 0.35)
    base = fbm(u, y, 5, 7, seed, 2, 2)
    # Reading the noise at a height-dependent U steepens the faces that meet the wind and leaves tapering tails downwind.
    first = fbm(u, y, 9, 16, seed, 3, 2, 0.4)
    drift = fbm(u + 0.030 * first, y, 9, 16, seed, 3, 2, 0.4)
    exposed = smoothstep(0.02, 0.42, fbm(u, v, 5, 6, seed, 4, 3) + 0.25 * drift)

    # Where the pack is exposed the wind has carved noses: a short face that meets it and a long tail behind.
    nose = fbm(u, y, 13, 37, seed, 5, 2, 0.5)
    carved = fbm(u + 0.020 * nose + 0.012 * drift, y + 0.004 * drift, 13, 37, seed, 5, 2, 0.5) * exposed

    # Ripples cross the wind at 10 to 25 cm wavelength, in patches.
    ru = u + 0.020 * fbm(u, v, 7, 7, seed, 7, 3)
    rv = v + 0.020 * fbm(u, v, 7, 7, seed, 8, 3)
    ripples = gradient(ru, rv, 48, 17, seed, 9) * smoothstep(0.08, 0.5, fbm(u, v, 5, 5, seed, 10, 3)) * (1 - exposed)

    lumps = fbm(u, v, 19, 22, seed, 12, 3, 0.55)
    knobs = fbm(u, v, 71, 71, seed, 13, 2, 0.6)
    # Crumbs lie in drifts and hollows; the scoured crust between them is smoother.
    crumbs = fbm(u, v, 170, 170, seed, 14, 2, 0.7)
    grain = gradient(u, v, resolution * 3 // 8, resolution * 3 // 8, seed, 11)
    loose = (1 - 0.55 * exposed) * (0.65 + 0.7 * smoothstep(-0.3, 0.4, fbm(u, v, 15, 15, seed, 15, 4, 0.6)))

    height = (
        0.026 * base + 0.030 * drift + 0.030 * carved + 0.0045 * ripples + 0.0190 * lumps
        + (0.0062 * knobs + 0.0034 * crumbs + 0.0019 * grain) * loose
    )
    albedo = _blend(
        np.broadcast_to(_rgb(0.900, 0.910, 0.918), u.shape + (3,)), _rgb(0.858, 0.878, 0.897), 0.8 * exposed
    )
    albedo = albedo * (1 + 0.016 * lumps + (0.022 * crumbs + 0.026 * grain) * loose)[..., None]
    roughness = 0.84 - 0.13 * exposed + 0.04 * lumps + (0.04 * crumbs + 0.05 * grain) * loose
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


def _veils(u, v, n, seed, salt, warp, reach, continuity):
    """White fracture planes inside the ice: from a crack they fade away to one side only, some far, most not at all."""
    wu = u + warp * fbm(u, v, n + 1, n + 1, seed, salt, 6, 0.55)
    wv = v + warp * fbm(u, v, n + 1, n + 1, seed, salt + 1, 6, 0.55)
    _, gap, cell, _, _ = cellular(wu, wv, n, n, seed, salt + 2, 1.0)
    far = per_cell(cell, n, n, seed, salt + 5) ** 3
    # A subsurface veil belongs to an actual fracture reach, not every cell edge.
    return np.exp(-gap / (reach * far + 0.004)) * (far > 0.02) * smoothstep(0.0, 0.25, continuity)


def _bubble_visibility(clear, lead, rim, frost):
    """Optical visibility of trapped air, including refrozen margins.

    Frost hides internal detail. Bubbles are visible in clear ice and along
    refrozen crack margins, but never contribute to the height field.
    """
    return np.maximum(clear, np.maximum(0.6 * lead, 0.75 * rim)) * (1 - 0.80 * frost)


def sea_ice(resolution: int, seed: int, tile: float):
    """Wind-swept first-year ice: glossy grey windows, rime, refrozen cracks with white fracture planes, bubbles."""
    u, v = _grid(resolution)
    undulate = fbm(u, v, 5, 5, seed, 1, 3)
    mottled = fbm(u, v, 13, 13, seed, 2, 5, 0.65)
    # Oblique integer shears turn the cell network into crossing fracture sets.
    lead, lead_distance, reach = _cracks(u + v, v, 8, seed, 10, 0.024, 0.0050, -0.02)
    hair, _, hair_reach = _cracks(u, v - u, 13, seed, 20, 0.018, 0.0030, -0.08)
    hair2, _, _ = _cracks(u, v, 31, seed, 30, 0.009, 0.0018, 0.10)
    veil = np.maximum(_veils(u + v, v, 8, seed, 10, 0.024, 0.55, reach),
                      0.8 * _veils(u, v - u, 13, seed, 20, 0.018, 0.45, hair_reach))
    veil = veil * smoothstep(-0.35, 0.30, fbm(u, v, 23, 23, seed, 26, 5, 0.75))
    rim = (1 - smoothstep(0.004, 0.017, lead_distance)) * (1 - lead) * reach * smoothstep(-0.25, 0.25, mottled)

    # Rime and blown snow: thin where the wind sweeps, caught in crumbs elsewhere, with a ragged edge.
    crystals = gradient(u, v, resolution * 3 // 8, resolution * 3 // 8, seed, 41)
    clumps = fbm(u, v, resolution // 12, resolution // 12, seed, 42, 2)
    knobs = fbm(u, v, 53, 61, seed, 43, 3, 0.65)
    frost_field = fbm(u, v, 9, 14, seed, 40, 7, 0.68) + 0.10 * knobs + 0.10 * clumps + 0.05 * crystals
    frost = smoothstep(-0.07, 0.17, frost_field) * (1 - 0.75 * lead)
    thick = smoothstep(0.10, 0.45, frost_field)
    clear = smoothstep(0.02, 0.30, -frost_field)

    bubbles = np.zeros(u.shape, np.float32)
    swarm = smoothstep(-0.10, 0.35, fbm(u, v, 15, 15, seed, 52, 3))
    for i, n in enumerate((90, 190)):
        f1, _, cell, _, _ = cellular(u, v, n, n, seed, 50 + 10 * i, 1.0)
        size = 0.05 + 0.36 * per_cell(cell, n, n, seed, 51 + 10 * i) ** 3
        bubbles = np.maximum(bubbles, (1 - smoothstep(0.7, 1.2, f1 / size)) * swarm)
    bubbles *= _bubble_visibility(clear, lead, rim, frost)

    height = (
        0.020 * undulate + 0.007 * mottled - 0.007 * lead + 0.006 * rim - 0.005 * hair - 0.003 * hair2
        + 0.0045 * frost + thick * (0.006 + 0.0070 * knobs) + frost * (0.0030 * clumps + 0.0019 * crystals)
    )
    albedo = np.broadcast_to(_rgb(0.545, 0.598, 0.622), u.shape + (3,)).copy()
    albedo = _blend(albedo, _rgb(0.365, 0.440, 0.475), 0.85 * clear)
    albedo = _blend(albedo, _rgb(0.310, 0.400, 0.445), 0.75 * lead)
    albedo = _blend(albedo, _rgb(0.700, 0.745, 0.765), 0.70 * veil)
    albedo = _blend(albedo, _rgb(0.720, 0.765, 0.785), 0.55 * np.maximum(hair, 0.7 * hair2))
    albedo = _blend(albedo, _rgb(0.780, 0.800, 0.812), 0.85 * np.maximum(frost, 0.8 * rim))
    albedo = _blend(albedo, _rgb(0.740, 0.780, 0.795), 0.75 * bubbles)
    albedo *= (1 + 0.06 * mottled + (0.035 * crystals + 0.03 * clumps) * frost)[..., None]
    albedo = _even(albedo, resolution, 0.6)
    roughness = 0.34 - 0.10 * clear - 0.06 * lead + 0.42 * np.maximum(frost, rim) + 0.05 * mottled
    roughness += 0.10 * np.maximum(hair, hair2) + 0.05 * crystals * frost
    return albedo, height, roughness, 0.5


def glacial_ice(resolution: int, seed: int, tile: float):
    """Foliated glacier ice: white bubbly layers, thin clear blue ones, dirt."""
    u, v = _grid(resolution)
    fold = fbm(u, v, 3, 3, seed, 1, 4, 0.5)
    ripple = fbm(u, v, 13, 13, seed, 2, 4, 0.6)
    # Foliation dips one tile down per two tiles across; counts along s double.
    s = 2 * v + u + 0.11 * fold + 0.012 * ripple
    t = u - 0.05 * fold + 0.37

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

    # Sun and melt leave old ice as a rind of coarse, loosely bonded crystals, each a small facet with its own lean. Drawn
    # out noise or outlined cells in the relief would read as pen strokes or leather.
    rind = smoothstep(-0.45, 0.25, fbm(u, v, 7, 7, seed, 82, 5, 0.7))
    facets = np.zeros(u.shape, np.float32)
    for i, (n, lean) in enumerate(((58, 0.050), (121, 0.030))):
        _, _, cell, dx, dy = cellular(wu + i * wv + 0.214, wv + 0.437, n, n, seed, 80 + 5 * i, 1.0)
        facets += lean * (
            (per_cell(cell, n, n, seed, 81 + 5 * i) - 0.5) * dx + (per_cell(cell, n, n, seed, 83 + 5 * i) - 0.5) * dy
            + 0.25 * (per_cell(cell, n, n, seed, 84 + 5 * i) - 0.5)
        )
    knobs = fbm(u + 0.371, v + 0.613, 41, 41, seed, 88, 4, 0.6)          # moved, or the lattices of all noises meet at the edge
    height = (
        facet + cups + rind * (soften(facets) + 0.012 * knobs) + 0.006 * layer - 0.002 * clear + 0.020 * patchy
        + 0.0030 * grain * np.maximum(crust, rind) - 0.003 * trace
    )
    clear = (0.45 * blur(clear, 0.05 * resolution / tile) + 0.40 * clear) * (0.75 + 0.5 * smoothstep(-0.3, 0.3, knobs))
    albedo = np.broadcast_to(_rgb(0.520, 0.598, 0.638), u.shape + (3,)).copy()
    albedo = _blend(albedo, _rgb(0.690, 0.728, 0.748), 0.80 * np.maximum(milky, 0.8 * crust))
    albedo = _blend(albedo, _rgb(0.155, 0.325, 0.435), 0.78 * clear * (1 - 0.35 * crust))
    albedo = _blend(albedo, _rgb(0.680, 0.730, 0.752), 0.55 * np.maximum(bubbles, trace))
    albedo = _blend(albedo, _rgb(0.160, 0.138, 0.112), 0.75 * dirt)
    albedo *= (1 + 0.12 * patchy + 0.10 * knobs * rind + 0.05 * grain)[..., None]
    albedo = _even(albedo, resolution, 0.5)
    roughness = 0.32 - 0.12 * clear + 0.20 * np.maximum(milky, crust) + 0.35 * dirt + 0.08 * patchy + 0.12 * trace
    return albedo, height, roughness, 0.6


RECIPES = {
    "af-rock": rock,
    "af-snow": snow,
    "af-sea-ice": sea_ice,
    "af-glacial-ice": glacial_ice,
}
