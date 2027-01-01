"""Physical ranges, runtime scalars and their sources for each material."""
from __future__ import annotations

from .materials_tiles import TILE_METRES

ASSET_ID = "AF-MATERIAL-001"

_WARREN = {
    "source": "Warren & Brandt 2008, Optical constants of ice from the ultraviolet to the microwave (IOP_2008_ASCIItable.dat)",
    "url": "https://atmos.uw.edu/ice_optical_constants/",
    "checked": "2026-12-30",
}
_BRANDT = {
    "source": "Brandt et al. 2005, Surface Albedo of the Antarctic Sea-ice Zone, J. Climate 18, tables page",
    "url": "https://atmos.washington.edu/~brandt/ANARE_pages/tables1.htm",
    "checked": "2026-12-30",
    "note": "values read from a cached copy of table 3; the live page returned 404 on that date",
}
_AROLLA = {
    "source": "Measurement and parameterization of albedo variations at Haut Glacier d'Arolla, J. Glaciology",
    "url": "https://www.cambridge.org/core/product/C30D6E409BD60478FA65FD7131F55A33/core-reader",
    "checked": "2026-12-30",
}
_KOCHANSKI = {
    "source": "The Cryosphere 13, 1267 (2019), snow bedform observations",
    "url": "https://tc.copernicus.org/articles/13/1267/2019/",
    "checked": "2026-12-30",
}
_GULKANA = {
    "source": "Foliation pattern of Gulkana Glacier, Alaska Range, J. Glaciology",
    "url": "https://www.cambridge.org/core/journals/journal-of-glaciology/article/foliation-pattern-of-gulkana-glacier-alaska-range-alaska/7607BB515EE4699380CB9687B0D6DDC4",
    "checked": "2026-12-30",
}
_ESTIMATE = {"source": "artistic estimate"}

# 4 pi k / wavelength at 610, 550 and 450 nm from the Warren & Brandt table.
_ICE_ABSORPTION = [0.142, 0.052, 0.0026]


def _roughness(lo, hi):
    return {"perceptual": [lo, hi], "basis": "artistic estimate", "references": []}


MATERIALS = {
    "af-rock": {
        "description": "Fractured gneiss from a scanned cliff, with computed bands, sparse lichen and iron staining.",
        "tileMetres": TILE_METRES["af-rock"],
        "albedoRange": {
            "linear": [0.03, 0.42],
            "basis": "artistic estimate; no in-situ value for weathered Greenland gneiss was found",
            "references": [],
        },
        "roughnessRange": _roughness(0.6, 0.98),
        "scalars": {
            "ior": 1.5,
            "normalStrength": 1.0,
            "subsurfaceTint": [0.0, 0.0, 0.0],
            "subsurfaceStrength": 0.0,
            "transmission": 0.0,
            "wetAlbedoScale": 0.55,
            "wetRoughness": 0.28,
        },
    },
    "af-snow": {
        "description": "Dry wind-packed snow: soft lumps, crumbs, low carved noses and patchy ripples.",
        "tileMetres": TILE_METRES["af-snow"],
        "albedoRange": {
            "linear": [0.78, 0.96],
            "basis": "visible albedo 0.94 to 0.96 for snow-covered first-year ice is the ceiling; "
            "the lower part of the range is an artistic allowance for old, packed snow",
            "references": [_BRANDT],
        },
        "roughnessRange": _roughness(0.55, 0.95),
        "scalars": {
            "ior": 1.31,
            "normalStrength": 1.0,
            "subsurfaceTint": [0.80, 0.90, 1.0],
            "subsurfaceStrength": 0.35,
            "transmission": 0.0,
            "wetAlbedoScale": 0.8,
            "wetRoughness": 0.45,
            "sparkle": {
                "cellsPerMetre": 220.0,
                "density": 0.02,
                "intensity": 6.0,
                "facetRoughness": 0.08,
                "fadeStartMetres": 6.0,
                "fadeEndMetres": 30.0,
            },
        },
    },
    "af-sea-ice": {
        "description": "Wind-swept first-year sea ice: glossy windows, rime, refrozen cracks, fracture planes, bubbles.",
        "tileMetres": TILE_METRES["af-sea-ice"],
        "albedoRange": {
            "linear": [0.28, 0.84],
            "basis": "centred on visible albedos of 0.67 for bare first-year ice over 0.7 m thick and "
            "0.39 for young grey-white ice; frost and channel split are artistic",
            "references": [_BRANDT],
        },
        "roughnessRange": _roughness(0.18, 0.85),
        "scalars": {
            "ior": 1.31,
            "normalStrength": 1.0,
            "subsurfaceTint": [0.55, 0.80, 0.90],
            "subsurfaceStrength": 0.30,
            "transmission": 0.10,
            "absorptionPerMetre": _ICE_ABSORPTION,
            "wetAlbedoScale": 0.7,
            "wetRoughness": 0.10,
        },
    },
    "af-glacial-ice": {
        "description": "Foliated glacier ice: white bubbly layers, thin clear blue layers, dirt lines, melt scallops.",
        "tileMetres": TILE_METRES["af-glacial-ice"],
        "albedoRange": {
            "linear": [0.06, 0.80],
            "basis": "dirty and clean melting ice measured 0.07 to 0.39 broadband; brighter bubbly ice and the "
            "blue channel split are artistic",
            "references": [_AROLLA],
        },
        "roughnessRange": _roughness(0.12, 0.88),
        "scalars": {
            "ior": 1.31,
            "normalStrength": 1.0,
            "subsurfaceTint": [0.22, 0.58, 0.82],
            "subsurfaceStrength": 0.45,
            "transmission": 0.20,
            "absorptionPerMetre": _ICE_ABSORPTION,
            "wetAlbedoScale": 0.75,
            "wetRoughness": 0.08,
        },
    },
}

SCALAR_DOCS = {
    "ior": "Refractive index for the specular lobe. Ice 1.31 is measured (1.3110 at 550 nm); rock 1.5 is an estimate.",
    "normalStrength": "Multiplier on normal xy. 1 is physically scaled to heightMetres; do not exceed 1.5.",
    "subsurfaceTint": "Linear RGB multiplier for light that scattered inside the material. Artistic estimate.",
    "subsurfaceStrength": "0 to 1 weight of the wrapped or transmitted diffuse term. Artistic estimate.",
    "transmission": "0 to 1 fraction of diffuse light allowed through thin edges; scale by vertex mask A. Artistic estimate.",
    "absorptionPerMetre": "Linear RGB Beer-Lambert absorption of pure ice at 610, 550, 450 nm: exp(-a * metres). "
    "Derived from the cited table.",
    "wetAlbedoScale": "Albedo multiplier at vertex mask B = 1. Artistic estimate.",
    "wetRoughness": "Roughness reached at vertex mask B = 1. Artistic estimate.",
    "sparkle": "Per-pixel glint: hash cells of world position at cellsPerMetre, light the density fraction whose random "
    "facet normal meets the half vector within facetRoughness, multiply by intensity, fade with distance. Artistic estimate.",
}

# Sources for sizes and optics; albedo sources sit with each range.
REFERENCES = [
    {**_WARREN, "supports": "ice IOR 1.3110 at 550 nm; absorption 4 pi k / wavelength"},
    {**_KOCHANSKI, "supports": "ripples 0.5 to 2 cm tall at 10 to 25 cm wavelength; sastrugi were 14 to 40 cm deep, "
     "so the 6 cm range here is deliberately subtle and leaves large sastrugi to the meshes"},
    {**_GULKANA, "supports": "clear blue folia about 5 cm thick between bubbly white layers of 10 to 150 cm"},
]

# Steepness of each size of bump, root mean square of the slope along U, measured by band in two CC0 scans of snow. The snow
# recipe is tuned to lie between them. Wavelength up to (metres): slope. The size of Snow014 is not published; 2 m is a guess.
SNOW_SLOPES = {
    "polyhaven/snow_02": {1.0: 0.019, 0.5: 0.040, 0.25: 0.048, 0.125: 0.049, 0.0625: 0.047, 0.03125: 0.068},
    "ambientcg/Snow014": {1.0: 0.007, 0.5: 0.017, 0.25: 0.035, 0.125: 0.037, 0.0625: 0.025, 0.03125: 0.024},
}

# Runtime recipe against repetition. All noises are zero-mean, about [-1, 1],
# evaluated on world position in metres.
MACRO_VARIATION = {
    "basis": "artistic estimate",
    "recipe": [
        "Sample every map twice: uvA = uv, uvB = rotate(uv, detile.rotationDegrees) * detile.scale + detile.offset.",
        "w = smoothstep(-detile.blendWidth, detile.blendWidth, noise(p / detile.blendMetres)); mix(A, B, w).",
        "Rotate normal B's xy back by -detile.rotationDegrees before mixing, then renormalize.",
        "m = 0.6 * noise(p / wavelengthsMetres[0]) + 0.4 * noise(p / wavelengthsMetres[1]).",
        "albedo *= 1 + m * albedoAmplitude * tint; roughness += m * roughnessAmplitude.",
        "Use three-dimensional p on cliffs so walls vary with altitude.",
    ],
    "materials": {
        "af-rock": {
            "detile": {"scale": 0.731, "rotationDegrees": 7.0, "offset": [0.37, 0.61], "blendMetres": 9.0, "blendWidth": 0.25},
            "wavelengthsMetres": [37.0, 173.0],
            "albedoAmplitude": 0.28,
            "tint": [1.0, 0.94, 0.86],
            "roughnessAmplitude": 0.05,
        },
        "af-snow": {
            "detile": {"scale": 0.683, "rotationDegrees": 11.0, "offset": [0.29, 0.53], "blendMetres": 7.0, "blendWidth": 0.35},
            "wavelengthsMetres": [29.0, 141.0],
            "albedoAmplitude": 0.05,
            "tint": [1.0, 0.92, 0.84],
            "roughnessAmplitude": 0.08,
        },
        "af-sea-ice": {
            "detile": {"scale": 0.767, "rotationDegrees": 67.0, "offset": [0.41, 0.17], "blendMetres": 8.0, "blendWidth": 0.2},
            "wavelengthsMetres": [23.0, 97.0],
            "albedoAmplitude": 0.14,
            "tint": [1.0, 0.85, 0.75],
            "roughnessAmplitude": 0.10,
        },
        "af-glacial-ice": {
            "detile": {"scale": 0.709, "rotationDegrees": 9.0, "offset": [0.23, 0.71], "blendMetres": 11.0, "blendWidth": 0.2},
            "wavelengthsMetres": [31.0, 127.0],
            "albedoAmplitude": 0.18,
            "tint": [1.0, 0.72, 0.55],
            "roughnessAmplitude": 0.08,
        },
    },
}
