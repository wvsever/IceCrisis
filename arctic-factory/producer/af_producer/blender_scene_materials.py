"""The contract's materials, sea, sky and haze as Cycles nodes, for blender_scene.py.

Maps, scalars and vertex masks are those the WebGPU viewer draws with. What that viewer has to fake (occlusion, bounced light,
reflections) is left to the path tracer. Relief comes from the height maps, which need no tangents on projected surfaces.
Node coordinates are Blender's: runtime (x, y, z) is (x, z, -y) here.
"""
from __future__ import annotations

import json
import math
import tempfile
from pathlib import Path

import bpy
import numpy as np

from .scene_light import ABSORPTION_WATER, describe
from .render_quality import water_scattering_density, WATER_SCATTERING_ANISOTROPY
from .air_column import ray_air_between
from .structures.surfaces import SURFACES
from .structures.kit import PANE, ROUND_PANE_CELL

PAINTED = {"painted-boards": 0.58, "painted-steel": 0.42, "corrugated": 0.46}     # roughness of sound paint
UPRIGHT = 0.45                                                                     # as in structures/kit.py
AIR, LAMPS = "af-air", "af-lamps"
# Match runtime/src/glazing-optics.js. This is a backed-pane approximation, not a transmissive solid.
GLASS_IOR, GLASS_BACKING_FLOOR, GLASS_BACKING_NEUTRAL_SHARE = 1.5, 0.12, 0.85


class Nodes:
    """Short names for building a node tree. Arguments are sockets or constants."""

    def __init__(self, tree):
        self.tree = tree
        tree.nodes.clear()

    def new(self, kind, inputs=(), output=0, **settings):
        node = self.tree.nodes.new(kind)
        for key, value in settings.items():
            setattr(node, key, value)
        for key, value in (inputs.items() if isinstance(inputs, dict) else enumerate(inputs)):
            if value is None:
                continue
            if isinstance(value, bpy.types.NodeSocket):
                self.tree.links.new(value, node.inputs[key])
            else:
                socket = node.inputs[key]
                socket.default_value = value[:3] if socket.type == "VECTOR" and isinstance(value, tuple) else value
        return node.outputs[output]

    def math(self, operation, a, b=None, clamp=False):
        return self.new("ShaderNodeMath", (a, b), operation=operation, use_clamp=clamp)

    def add(self, a, b): return self.math("ADD", a, b)
    def mul(self, a, b): return self.math("MULTIPLY", a, b)

    def ramp(self, value, low, high):
        """Smooth step from 0 at `low` to 1 at `high`; `low` may be the larger."""
        if low > high:
            return self.math("SUBTRACT", 1.0, self.ramp(value, high, low))
        return self.new("ShaderNodeMapRange", {0: value, 1: low, 2: high, 3: 0.0, 4: 1.0}, interpolation_type="SMOOTHSTEP")

    def mix(self, share, a, b):
        return self.new("ShaderNodeMix", {0: share, 6: a, 7: b}, output=2, data_type="RGBA", clamp_factor=True)

    def blend(self, share, a, b):
        return self.new("ShaderNodeMix", {0: share, 2: a, 3: b}, data_type="FLOAT", clamp_factor=True)

    def tint(self, a, b):
        return self.new("ShaderNodeMix", {0: 1.0, 6: a, 7: b}, output=2, data_type="RGBA", blend_type="MULTIPLY")

    def grey(self, value, colour):
        """Colour times a number."""
        return self.new("ShaderNodeVectorMath", {0: colour, "Scale": value}, operation="SCALE")

    def place(self):
        return self.new("ShaderNodeNewGeometry", output="Position")

    def scaled(self, vector, scale, offset=(0, 0, 0)):
        return self.new("ShaderNodeMapping", {0: vector, 1: offset, 3: scale if isinstance(scale, tuple) else (scale,) * 3})

    def noise(self, metres, detail=3.0, rough=0.55, offset=0.0, stretch=(1, 1, 1)):
        """Noise about 0.5 in the solid, with its largest lumps `metres` across."""
        at = self.scaled(self.place(), tuple(s / metres for s in stretch), (offset,) * 3)
        return self.new("ShaderNodeTexNoise", {"Vector": at, "Scale": 1.0, "Detail": detail, "Roughness": rough})

    def split(self, colour):
        node = self.tree.nodes.new("ShaderNodeSeparateColor")
        self.tree.links.new(colour, node.inputs[0])
        return node.outputs

    def attribute(self, name):
        node = self.tree.nodes.new("ShaderNodeAttribute")
        node.attribute_name = name
        return node.outputs["Color"], node.outputs["Alpha"]

    def height(self):
        """Metres above the sea."""
        return self.new("ShaderNodeSeparateXYZ", (self.place(),), output=2)

    def upward(self, bumped=None):
        normal = bumped or self.new("ShaderNodeNewGeometry", output="Normal")
        return self.new("ShaderNodeSeparateXYZ", (normal,), output=2)


# The ways in which rock splits and the size of its blocks in metres, as in the viewer (runtime/src/materials.js).
JOINTS = ((0.86, 0.22, 0.46), (-0.45, 0.3, 0.84), (0.16, 0.96, -0.22))
BLOCKS = (3.6, 4.7, 2.3)


def rgba(values):
    return (*values, 1.0)


class Library:
    def __init__(self, package, clay=False, glazing_condensation=0.0, water_scattering=0.0):
        self.water_scattering = water_scattering_density(water_scattering)
        if not math.isfinite(glazing_condensation) or not 0 <= glazing_condensation <= 1:
            raise ValueError('glazing_condensation must be in [0, 1]')
        self.glazing_condensation = glazing_condensation
        self.package, self.clay, self.made, self.images = package, clay, {}, {}
        self.specs, self.surfaces, self.snow_map = {}, {}, None
        for asset_id, path in package.roles("material-table"):
            folder = path.rpartition("/")[0]
            for item in json.loads(package.path(asset_id, path).read_text("utf-8"))["materials"]:
                target, key = (self.surfaces, item["surfaceIndex"]) if "surfaceIndex" in item else (self.specs, item["name"])
                target[key] = {**item, "asset": asset_id, "folder": f"{folder}/" if folder else ""}
        for asset_id, path in package.roles("metadata"):
            found = json.loads(package.path(asset_id, path).read_text("utf-8")).get("snowMap")
            if found:
                self.snow_map = (asset_id, found)
        air_group(), lamp_group()

    # Shared pieces

    def image(self, asset_id, path, colour=False):
        key = (asset_id, path)
        if key not in self.images:
            image = bpy.data.images.load(str(self.package.path(asset_id, path)))
            image.colorspace_settings.name = "sRGB" if colour else "Non-Color"
            self.images[key] = image
        return self.images[key]

    def tap(self, n, spec, key, vector, box=True):
        entry = spec["maps"][key]
        image = self.image(spec["asset"], spec["folder"] + entry["path"], key == "baseColor")
        settings = {"projection": "BOX", "projection_blend": 0.3} if box else {}
        if key == "height":
            settings["interpolation"] = "Cubic"                 # linear steps would show as facets close by
        return n.new("ShaderNodeTexImage", (vector,), image=image, **settings)

    def tiled(self, n, name, key, scale=1.0, offset=0.0):
        spec = self.specs[name]
        return self.tap(n, spec, key, n.scaled(n.place(), 1 / (spec["tileMetres"] * scale), (offset, offset * 0.7, offset * 1.3)))

    def relief(self, n, name, scale=1.0, offset=0.0):
        """Height in metres of a tile set drawn at `scale` times its size; slopes stay the same."""
        return n.mul(self.tiled(n, name, "height", scale, offset), self.specs[name]["maps"]["height"]["heightMetres"] * scale)

    def grain(self, n, name, share, scale=0.19, offset=0.35):
        """Brightness about 1 of a tile set drawn smaller, for what one texel spans close by."""
        mean = sum(w * v for w, v in zip((0.2126, 0.7152, 0.0722), self.specs[name]["measured"]["albedoMeanLinear"]))
        shade = n.new("ShaderNodeRGBToBW", (self.tiled(n, name, "baseColor", scale, offset),))
        return n.blend(share, 1.0, n.mul(shade, 1 / mean))

    def material(self, name, build):
        if name not in self.made:
            m = self.made[name] = bpy.data.materials.new(name)
            m.use_nodes = True
            m.cycles.emission_sampling = "NONE"                 # haze is not a lamp
            n = Nodes(m.node_tree)
            shader, volume = (clay(n), None) if self.clay and name != "sea" else build(n)
            group = n.tree.nodes.new("ShaderNodeGroup")
            group.node_tree = bpy.data.node_groups[AIR]
            n.tree.links.new(shader, group.inputs[0])
            out = n.tree.nodes.new("ShaderNodeOutputMaterial")
            n.tree.links.new(group.outputs[0], out.inputs["Surface"])
            if volume:
                n.tree.links.new(volume, out.inputs["Volume"])
        return self.made[name]

    def landscape(self, name, placed=False):
        if name == "af-rock":
            return self.material("af-rock/placed" if placed or not self.snow_map else name, lambda n: self.rock(n, placed))
        return self.material(name, {"af-snow": self.snowfield, "af-sea-ice": self.sea_ice, "af-glacial-ice": self.glacier}[name])

    def water(self):
        return self.material("sea", lambda n: sea(n, self.water_scattering))

    def structure(self, index):
        name = SURFACES[index][0]
        return self.material(f"af-structure/{name}", lambda n: self.surface(n, index, name))

    # Snow, rock and ice

    def snow_look(self, n):
        """Colour, roughness and height of wind-packed snow."""
        colour = n.tint(self.tiled(n, "af-snow", "baseColor"), n.mix(n.noise(29), rgba((0.95, 0.965, 0.985)), rgba((1, 1, 0.99))))
        colour = n.grey(self.grain(n, "af-snow", 0.8), colour)
        # Drift ridges half a metre to two metres apart, patchy, with crisp crests. Under an even sky a slope hardly shows, so
        # what does is that hollows see less of the sky.
        crest = n.math("SUBTRACT", 1.0, n.mul(n.math("ABSOLUTE", n.add(n.noise(1.5, 5, 0.6, 5.0, (0.35, 1.3, 0.6)), -0.5)), 4.5), clamp=True)
        drift = n.mul(crest, n.ramp(n.noise(11, 3, offset=2.0), 0.3, 0.55))
        pits = n.noise(0.11, 4, 0.7)
        colour = n.grey(n.mul(n.blend(drift, 0.8, 1.04), n.blend(n.ramp(pits, 0.3, 0.6), 0.86, 1.02)), colour)
        height = n.add(n.add(self.relief(n, "af-snow"), self.relief(n, "af-snow", 0.19, 0.35)), n.add(self.relief(n, "af-snow", 3.7, 0.4), n.mul(n.noise(9, 4, stretch=(0.5, 1.4, 1)), 0.22)))
        height = n.add(height, n.add(n.mul(drift, 0.11), n.mul(pits, 0.012)))
        return colour, 0.82, height

    def rock(self, n, placed):
        name = "af-rock"
        tone = n.grey(self.grain(n, name, 0.8, 0.21, 0.2), self.tiled(n, name, "baseColor"))
        for scale, share in ((5.3, 0.75), (23, 0.6)):           # enlarged octaves only darken and lighten
            shade = n.new("ShaderNodeRGBToBW", (self.tiled(n, name, "baseColor", scale, 0.3),))
            tone = n.grey(n.blend(share, 1.0, n.mul(shade, 1 / 0.173)), tone)
        hue = n.mix(n.ramp(n.noise(300), 0.4, 0.62), rgba((0.915, 0.98, 1.06)), rgba((0.985, 1.0, 1.0)))
        height, steep = n.height(), n.ramp(n.upward(), 0.62, 0.3)
        streak = n.mul(n.ramp(n.noise(28, stretch=(1, 1, 0.08)), 0.5, 0.68), steep)
        split, dealt = joints(n)
        dark = n.tint(n.grey(n.mul(n.blend(streak, 1.0, 0.58), dealt), tone), hue)
        # Weed and algae up to the tide mark, whose height wanders.
        tide = n.add(height, n.mul(n.add(n.noise(6), -0.5), 1.8))
        # Above it waves splash: dark wet rock, then specks of yellow lichen that live on salt, up to where the spray reaches.
        splash = n.mul(n.ramp(tide, 3.6, 1.4), n.math("ADD", n.noise(37), 0.45, clamp=True))
        salted = n.mul(n.mul(n.ramp(tide, 2.2, 4.0), n.ramp(tide, 11, 5)), n.ramp(n.noise(0.6, 5, 0.65, 9.0), 0.6, 0.68))
        dark = n.grey(n.blend(splash, 1.0, 0.62), n.mix(n.mul(salted, 0.5), dark, rgba((0.235, 0.19, 0.095))))
        weed = n.ramp(tide, 1.25, 0.7)
        dark = n.mix(n.mul(weed, 0.85), dark, rgba((0.032, 0.033, 0.026)))
        # Water fills the finest cracks; lit along them, each would be a bright straw.
        wet = n.ramp(tide, 1.6, 0.4)
        fine = n.mul(n.add(self.relief(n, name, 0.21, 0.2), self.relief(n, name, 0.045, 0.5)), n.blend(wet, 1.0, 0.3))
        relief = n.add(n.add(self.relief(n, name), fine), n.add(self.relief(n, name, 5.3, 0.3), n.mul(self.relief(n, name, 23, 0.6), 0.6)))
        snow, rough, pack = self.snow_look(n)
        ragged = n.add(n.mul(n.add(n.noise(47, 5), -0.5), 0.7), n.mul(n.add(n.noise(4, 5, 0.65), -0.5), 0.55))
        if self.snow_map and not placed:
            asset_id, found = self.snow_map
            (ox, oz), extent = found["origin"], found["extentMetres"]
            at = n.new("ShaderNodeMapping", {0: n.place(), 1: (-ox / extent, 1 + oz / extent, 0), 3: (1 / extent, 1 / extent, 0)})
            image = self.image(asset_id, found["path"][len(asset_id) + 1:])
            field = n.new("ShaderNodeTexImage", (at,), image=image, extension="EXTEND", interpolation="Cubic")
            lie = n.mul(n.add(n.upward(), -0.5), 0.5)
        else:
            field, lie = n.split(n.attribute("AFMASK")[0])[0], n.mul(n.add(n.upward(), -0.6), 0.6)
        # Where it thins out, snow stays in the hollows of the rock and the knobs come through, with an edge of a few centimetres.
        level = self.specs[name]["measured"]["heightMeanMetres"] / self.specs[name]["maps"]["height"]["heightMetres"]
        hollow = n.add(n.mul(n.add(self.tiled(n, name, "height"), -level), -0.5), n.mul(n.add(self.tiled(n, name, "height", 5.3, 0.3), -level), -0.45))
        fringe = n.mul(n.add(self.tiled(n, name, "height", 0.21, 0.2), -level), -0.16)
        lies = n.add(n.add(n.add(n.mul(n.add(field, -0.5), 1.5), ragged), lie), n.add(hollow, fringe))
        lies = n.add(lies, n.mul(n.ramp(tide, 2.6, 1.0), -2.0))                          # the sea washes it off
        lies = n.add(lies, n.mul(n.ramp(n.split(n.attribute("AFMASK")[0])[2], 0.1, 0.6), -1.4))  # and so does spray: wetness, mask B
        cover = n.ramp(lies, -0.015, 0.03)
        bump = bumped(n, n.blend(n.ramp(lies, -0.015, 0.12), relief, n.add(pack, 0.12)), normal=n.mix(cover, split, n.new("ShaderNodeNewGeometry", output="Normal")))
        damp = n.blend(n.ramp(n.noise(0.7, 4, 0.6), 0.4, 0.62), 0.5, 0.72)                # films and weed take turns; smoother, the whole band shines in a low sun
        return principled(n, n.mix(cover, dark, snow), n.blend(cover, n.blend(wet, n.blend(splash, 0.86, 0.72), damp), rough), bump), None

    def snowfield(self, n):
        colour, rough, height = self.snow_look(n)
        return principled(n, colour, rough, bumped(n, height), subsurface=(0.25, (0.03, 0.045, 0.06))), None

    def sea_ice(self, n):
        mask, path = n.attribute("AFMASK")
        red, _, blue = n.split(mask)[:3]
        level, up = n.height(), n.upward()
        wall = n.ramp(up, 0.85, 0.4)
        layers, lumps = n.noise(1.1, 4, stretch=(0.15, 0.15, 1)), n.noise(0.35, 5, 0.6)
        # Broken faces: facets at three sizes, white where the ice is bruised and clear where it parted cleanly.
        (large, tone), (middle, shade), (small, _) = facets(n, 1.1), facets(n, 0.31, 3.0), facets(n, 0.08, 7.0, 0.25)
        bruised = n.mul(n.ramp(n.add(n.mul(shade, 0.35), n.mul(n.noise(1.6, 5, 0.65), 0.8)), 0.5, 0.66), wall)
        # The sea soaks a hand's breadth; above it spray and melt leave a damp band with an uneven edge.
        reach = n.add(level, n.mul(n.add(lumps, -0.5), 0.22))
        soaked, damp = n.ramp(reach, 0.20, 0.11), n.ramp(reach, 0.38, 0.14)
        metres = n.add(n.mul(n.math("POWER", path, 1.5), 9.0), n.add(n.mul(soaked, 3.5), n.mul(n.mul(n.ramp(layers, 0.5, 0.62), wall), 2.0)))
        metres = n.mul(metres, n.blend(n.mul(bruised, n.math("SUBTRACT", 1.0, soaked)), 1.0, 0.35))
        flat = n.grey(self.grain(n, "af-sea-ice", 0.7), self.tiled(n, "af-sea-ice", "baseColor"))
        broken = n.grey(n.mul(self.grain(n, "af-glacial-ice", 0.8), n.mul(n.blend(tone, 0.86, 1.08), n.blend(shade, 0.9, 1.06))), self.tiled(n, "af-glacial-ice", "baseColor", 0.4))
        bare = n.tint(n.mix(wall, flat, broken), absorbed(n, metres, (0.162, 0.056, 0.0146)))
        bare = n.grey(n.mul(n.blend(soaked, 1.0, n.blend(n.ramp(level, -0.06, 0.0), 0.75, 0.46)), n.blend(damp, 1.0, 0.8)), bare)
        snow, rough, pack = self.snow_look(n)
        # Slush: soaked grains that stand out of a film of melt water.
        hollow = n.mul(n.mul(n.ramp(blue, 0.25, 0.7), n.ramp(up, 0.8, 0.95)), n.ramp(level, 0.03, 0.1))
        clods = n.ramp(n.add(lumps, n.mul(n.add(n.noise(0.05, 3, 0.6), -0.5), 0.5)), 0.44, 0.6)
        mush = n.tint(n.mix(clods, rgba((0.30, 0.42, 0.47)), rgba((0.66, 0.74, 0.78))), n.mix(clods, bare, snow))
        ragged = n.add(n.mul(n.add(n.noise(2.1, 5, 0.65), -0.5), 0.7), n.mul(n.add(lumps, -0.5), 0.35))
        cover = n.ramp(n.add(n.add(red, -0.42), n.add(ragged, n.mul(wall, -0.5))), -0.05, 0.05)
        cover = n.mul(n.mul(cover, n.math("SUBTRACT", 1.0, hollow)), n.math("SUBTRACT", 1.0, soaked))
        smooth = n.add(self.relief(n, "af-sea-ice"), self.relief(n, "af-sea-ice", 0.19, 0.35))
        creases = n.mul(n.math("ABSOLUTE", n.add(n.noise(0.9, 4, 0.5, 11), -0.5)), 0.45)
        fine = n.mul(n.add(small, self.relief(n, "af-glacial-ice", 0.19, 0.35)), n.blend(soaked, 1.0, 0.3))      # the sea smooths what it reaches
        height = n.blend(wall, smooth, n.add(n.add(n.add(large, creases), n.add(middle, fine)), n.mul(layers, 0.05)))
        height = n.blend(hollow, height, n.add(n.mul(clods, 0.018), n.mul(n.mul(clods, n.noise(0.03, 2)), 0.02)))
        # Two normals, not one height: the step between ice and snow is no real edge and would draw a dark line.
        bump = n.mix(cover, bumped(n, height), bumped(n, pack))
        bare_rough = n.blend(soaked, n.blend(damp, n.blend(bruised, 0.34, 0.6), 0.24), 0.1)
        bare_rough = n.blend(hollow, bare_rough, n.blend(clods, 0.06, 0.5))
        colour = n.mix(cover, n.mix(hollow, bare, mush), snow)
        return principled(n, colour, n.blend(cover, bare_rough, rough), bump, ior=1.31, subsurface=(0.25, (0.03, 0.08, 0.11))), None

    def glacier(self, n):
        mask, path = n.attribute("AFMASK")
        red, open_, _ = n.split(mask)[:3]
        cleft = n.math("SUBTRACT", 1.0, open_, clamp=True)
        # Clear veins are rare, thin and wavy: old cracks that froze again. They show in some parts of the front only.
        vein = n.math("ABSOLUTE", n.add(n.noise(17, 5, 0.55, stretch=(0.3, 0.3, 1)), -0.5))
        veins = n.mul(n.ramp(vein, 0.012, 0.0), n.ramp(n.noise(38, 3), 0.53, 0.64))
        # Where the front broke off lately the ice is clean and deep; elsewhere sun and air have made a bubbly, greyer crust.
        fresh = n.ramp(n.noise(46, 4, 0.55), 0.42, 0.62)
        metres = n.add(n.mul(n.mul(n.math("POWER", path, 2.0), 9.0), n.blend(fresh, 0.4, 1.8)), n.add(n.mul(cleft, 2.4), n.mul(veins, 4.0)))
        # Less than the viewer uses: here light really bounces between the walls of a cleft and gathers colour there.
        clean = n.tint(self.tiled(n, "af-glacial-ice", "baseColor"), absorbed(n, metres, (0.142, 0.052, 0.0026)))
        runnel = n.noise(3.4, 5, 0.6, stretch=(1, 1, 0.07))
        clean = n.grey(n.blend(n.ramp(runnel, 0.34, 0.66), 0.74, 1.04), clean)          # melt water runs down the crust
        layer = n.mul(n.ramp(n.noise(9, 5, 0.6, stretch=(0.12, 0.12, 1)), 0.54, 0.68), n.blend(fresh, 0.75, 0.2))
        clean = n.mix(layer, clean, n.tint(clean, rgba((0.72, 0.69, 0.63))))              # dust of single years
        debris = n.mul(n.ramp(path, 0.33, 0.09), n.ramp(n.add(n.noise(13, 5, 0.65), n.mul(path, -0.6)), 0.34, 0.46))
        ice = n.mix(debris, clean, rgba((0.15, 0.145, 0.135)))
        snow, rough, pack = self.snow_look(n)
        ragged = n.mul(n.add(n.noise(19, 5, 0.65), -0.5), 0.8)
        cover = n.mul(n.ramp(n.add(n.add(red, -0.5), ragged), -0.05, 0.05), n.ramp(n.upward(), 0.3, 0.55))
        cover = n.mul(cover, n.math("SUBTRACT", 1.0, debris))
        flakes = n.add(n.mul(chipped(n, 7.0), 0.55), n.mul(chipped(n, 2.1, 3.0), 0.14))
        ice = n.grey(self.grain(n, "af-glacial-ice", 0.7), ice)
        height = n.add(n.add(self.relief(n, "af-glacial-ice"), self.relief(n, "af-glacial-ice", 0.19, 0.35)), n.add(flakes, self.relief(n, "af-glacial-ice", 2.7, 0.2)))
        bump = bumped(n, n.blend(cover, height, n.add(pack, 0.15)))
        return principled(n, n.mix(cover, ice, snow), n.blend(cover, n.blend(debris, 0.34, 0.9), rough), bump, ior=1.31), None

    # Structures

    def surface(self, n, index, name):
        mask, _ = n.attribute("AFMASK")
        colour, wear = n.attribute("AFTINT")
        paint = srgb_to_linear(n, colour)
        settled = n.split(mask)[0]
        normal = n.new("ShaderNodeNewGeometry", output="Normal")
        if name == "glass":
            return backed_glazing(n, mask, colour, paint, wear, self.glazing_condensation), None
        if name == "snow":
            white, rough, height = self.snow_look(n)
            return principled(n, white, rough, bumped(n, n.mul(height, 0.5)), subsurface=(0.25, (0.03, 0.045, 0.06))), None
        if name == "ice":
            milky = n.ramp(n.add(wear, n.mul(n.add(n.noise(0.4), -0.5), 0.3)), 0.08, 0.5)
            return principled(n, n.mix(milky, n.tint(paint, rgba((0.55, 0.75, 0.82))), rgba((0.76, 0.81, 0.85))), n.blend(milky, 0.07, 0.5),
                              bumped(n, n.mul(n.noise(0.2), 0.02)), ior=1.31, subsurface=(0.4, (0.02, 0.05, 0.07))), None
        spec = self.surfaces[index]
        uv = n.new("ShaderNodeUVMap", uv_map="UVMap")
        base = self.tap(n, spec, "baseColor", uv, box=False)
        _, rough, mapped_metal = n.split(self.tap(n, spec, "orm", uv, box=False))[:3]
        if name in PAINTED:
            holds = self.tap(n, spec, "paint", uv, box=False)
            bared = n.mul(n.mul(n.math("POWER", wear, 2.0), n.ramp(n.noise(5), 0.35, 0.7)), 0.8)
            covered = n.ramp(n.math("SUBTRACT", holds, bared), -0.02, 0.02)
            shade = n.new("ShaderNodeRGBToBW", (base,))
            grain = n.add(n.mul(n.mul(shade, 1 / max(0.02, self.mean(spec))), 0.25), 0.75)
            fade = n.mix(n.mul(n.noise(3), 0.25), paint, n.grey(0.8, rgba((0.6, 0.6, 0.58))))
            look, rough = n.mix(covered, base, n.grey(grain, fade)), n.blend(covered, rough, n.add(PAINTED[name], n.mul(n.add(rough, -0.8), 0.4)))
        else:
            look = n.tint(base, paint)
        bump = n.new("ShaderNodeNormalMap", {0: 1.0, 1: self.tap(n, spec, "normal", uv, box=False)}, uv_map="UVMap")
        dirt = n.mul(n.ramp(n.noise(1.4, 5, 0.65, stretch=(1, 1, 0.25)), 0.5, 0.72), 0.10 if name in {"facade-coating", "coated-aluminium", "brushed-stainless", "solar"} else 0.18 if name == "concrete-paving" else 0.3)
        look = n.grey(n.math("SUBTRACT", 1.0, dirt), look)
        # Only faces that could hold snow carry its mask; on upright ones the channel means something else.
        lies = n.math("GREATER_THAN", n.upward(normal), UPRIGHT)
        cover = n.mul(n.ramp(n.add(n.add(settled, -0.5), n.mul(n.add(n.noise(0.7, 5, 0.65), -0.5), 0.8)), -0.06, 0.06), lies)
        snow, packed, snow_height = self.snow_look(n)
        # Match the runtime's exposed-metal factors, while honouring the
        # material table's packed metalness channel and dielectric coatings.
        metal = structure_metalness(n, name, mapped_metal, dirt)
        rough = n.math("ADD", rough, n.mul(dirt, 0.2), clamp=True)
        # Imported vertex exposure is already decoded and interpolated; do not
        # decode the categorical land bit from interpolated AFMASK colours.
        wet_attr = n.tree.nodes.new("ShaderNodeAttribute")
        wet_attr.attribute_name = "AFWET"
        wet = wet_attr.outputs["Fac"]
        look = n.grey(n.blend(wet, 1.0, 0.7), look)
        rough = n.blend(wet, rough, 0.25)
        # On inclined surfaces use small granular relief instead of stretching
        # large snowfield ridges across thin deposits.
        lie = n.ramp(n.upward(normal), 0.80, 0.97)
        grains = n.mul(n.noise(0.055, 3, 0.65), 0.006)
        snow_normal = bumped(n, n.blend(lie, grains, n.mul(snow_height, 0.5)))
        return snow_covered_surface(n, cover, look, rough, bump, metal,
                                    snow, packed, snow_normal), None

    def mean(self, spec):
        """Mean linear luminance of a base colour map."""
        image = self.image(spec["asset"], spec["folder"] + spec["maps"]["baseColor"]["path"], True)
        pixels = np.empty(len(image.pixels), np.float32)
        image.pixels.foreach_get(pixels)
        return float((np.clip(pixels.reshape(-1, 4)[:, :3], 0, 1) ** 2.2 @ np.float32((0.2126, 0.7152, 0.0722))).mean())


def structure_metalness(n, name, mapped_metal, dirt):
    """Only exposed metal surfaces use ORM metalness; coatings stay dielectric."""
    factor = {"metal": 0.8, "brushed-stainless": 1.0}.get(name, 0.0)
    if not factor:
        return 0.0
    clean = n.math("SUBTRACT", 1.0, n.mul(dirt, 0.6), clamp=True)
    return n.mul(n.mul(mapped_metal, factor), clean)


def snow_covered_surface(n, cover, colour, rough, normal, metal, snow, packed, snow_normal):
    """Mix separate surface closures, not a fictional white metallic substrate.

    Partial cover represents an area fraction, not a transparent snow layer.
    Snow has its own microgeometry instead of reflecting metal scratches.
    """
    exposed = principled(n, colour, rough, normal, metallic=metal)
    deposit = principled(n, snow, packed, snow_normal,
                         subsurface=(0.25, (0.03, 0.045, 0.06)))
    return n.new("ShaderNodeMixShader", (cover, exposed, deposit))


def srgb_to_linear(n, colour):
    """The packed AFTINT attribute contains sRGB numbers, not linear reflectance."""
    channels = []
    for value in n.split(colour)[:3]:
        low = n.mul(value, 1 / 12.92)
        high = n.math("POWER", n.mul(n.add(value, 0.055), 1 / 1.055), 2.4)
        channels.append(n.blend(n.math("GREATER_THAN", value, 0.04045), low, high))
    return n.new("ShaderNodeCombineColor", channels)


def glazing_edge_coverage(n, distance, short_side, corner, grain, needles, cold):
    """Same bounded edge-band arithmetic as the runtime glazing optics."""
    def unit(value):
        return n.math("MAXIMUM", 0.0, n.math("MINIMUM", 1.0, value))
    band = n.mul(n.add(0.008, n.mul(unit(corner), 0.045)), n.add(0.7, n.mul(unit(grain), 0.6)))
    band = n.math("MINIMUM", band, n.mul(n.math("MAXIMUM", 0.0, short_side), 0.12))
    exposure = unit(cold)
    reach = n.mul(band, exposure)
    ratio = n.math("DIVIDE", n.math("MAXIMUM", distance, 0.0), n.math("MAXIMUM", reach, 1e-6))
    fade = n.math("SUBTRACT", 1.0, unit(ratio))
    return n.mul(n.mul(n.mul(fade, fade), n.add(0.5, n.mul(unit(needles), 0.5))), n.mul(exposure, 0.45))


def glazing_condensation_coverage(n, amount, eligible, lower, grain, frost):
    """Match the runtime's bounded optional moisture-film control."""
    def unit(value):
        return n.math("MAXIMUM", 0.0, n.math("MINIMUM", 1.0, value))
    return n.mul(n.mul(n.mul(unit(amount), unit(eligible)), n.add(0.35, n.mul(unit(lower), 0.65))),
                 n.mul(n.mul(n.add(0.6, n.mul(unit(grain), 0.4)), n.math("SUBTRACT", 1.0, unit(frost))), 0.18))


def round_pane_distance(n, normalized_radius, short_side):
    radius = n.math("MAXIMUM", 0.0, n.math("MINIMUM", normalized_radius, 1.0))
    return n.mul(n.mul(n.math("SUBTRACT", 1.0, radius), n.math("MAXIMUM", short_side, 0.0)), 0.5)


def glazing_weather(n, mask, width, wear, optical, condensation):
    """Decode pane-local coordinates from the imported contract UV and AFMASK."""
    # The importer flips V: recover glTF coordinates before decoding 16 m cells.
    uv = n.new("ShaderNodeUVMap", uv_map="UVMap")
    xyz = n.new("ShaderNodeSeparateXYZ", (uv,)).node.outputs
    u, v = xyz[0], n.math("SUBTRACT", 1.0, xyz[1])
    cell = [n.math("FLOOR", n.mul(coord, 1 / 16)) for coord in (u, v)]
    x, y = [n.add(coord, n.mul(n.add(c, 0.5), -16)) for coord, c in zip((u, v), cell)]
    round_pane = n.math('GREATER_THAN', cell[0], ROUND_PANE_CELL - 0.5)
    cell[0] = n.add(cell[0], n.mul(round_pane, -ROUND_PANE_CELL))
    packed = n.math("ROUND", n.mul(n.split(mask)[2], 255))
    height = n.mul(n.math("FLOOR", n.mul(packed, 0.5)), PANE / 127)
    land = n.math("MODULO", packed, 2)
    edge_x, edge_y = [n.math("MAXIMUM", 0.0, n.add(n.mul(size, 0.5), n.mul(n.math("ABSOLUTE", coord), -1)))
                      for size, coord in ((width, x), (height, y))]
    bottom = n.math("MAXIMUM", 0.0, n.add(n.mul(height, 0.5), n.mul(y, -1)))
    corner = n.math("EXPONENT", n.mul(n.add(edge_x, bottom), -9))
    half_x, half_y = [n.math("MAXIMUM", n.mul(size, 0.5), 0.01) for size in (width, height)]
    nx, ny = n.math("DIVIDE", x, half_x), n.math("DIVIDE", y, half_y)
    radial = n.math("SQRT", n.add(n.mul(nx, nx), n.mul(ny, ny)))
    short_side = n.math("MINIMUM", width, height)
    distance = n.blend(round_pane, n.math("MINIMUM", edge_x, edge_y), round_pane_distance(n, radial, short_side))
    lower_arc = n.math("POWER", n.math("MAXIMUM", 0.0, n.math("MINIMUM", ny, 1.0)), 2)
    corner = n.blend(round_pane, corner, lower_arc)
    chance = n.math("FRACT", n.mul(n.math("SINE", n.add(n.add(n.mul(cell[0], 127.1), n.mul(cell[1], 311.7)), 6)), 43758.5453))
    cold = n.mul(n.mul(n.math("SUBTRACT", 1.0, n.mul(wear, 5), clamp=True), n.add(0.3, n.mul(chance, 0.7))), land)
    # Cycles uses its own procedural grain rather than the runtime noise texture.
    grain = n.noise(0.34, 3, offset=0.37)
    needles = n.math("SUBTRACT", 1.0, n.math("ABSOLUTE", n.add(n.mul(n.noise(0.34, 3, offset=1.37), 2), -1)))
    coverage = glazing_edge_coverage(n, distance, short_side, corner, grain, needles, cold)
    frost = n.mul(coverage, optical)
    lower = n.add(n.math("DIVIDE", y, n.math("MAXIMUM", height, 0.01)), 0.5)
    haze = glazing_condensation_coverage(n, condensation, n.mul(optical, land), lower, grain, frost)
    return frost, haze


def backed_glazing(n, mask, encoded, paint, wear, condensation=0.0):
    """Reflective dielectric over the contract's encoded backing, retaining lamps and blinds.

    Most generated windows have no modeled room behind their face. True BSDF
    transmission would expose opaque walls or empty space, so approximate the
    four optical interfaces and let Cycles trace the front-surface reflections.
    """
    width = n.mul(n.split(mask)[0], PANE)
    has_room = n.math("LESS_THAN", width, PANE - 0.03)
    r, g, b = n.split(encoded)[:3]
    maximum = n.math("MAXIMUM", n.math("MAXIMUM", r, g), b)
    minimum = n.math("MINIMUM", n.math("MINIMUM", r, g), b)
    signal = n.math("GREATER_THAN", n.math("SUBTRACT", maximum, minimum), 0.45)
    optical = n.mul(has_room, n.math("SUBTRACT", 1.0, signal))

    r, g, b = n.split(paint)[:3]
    cloth = n.ramp(n.math("MINIMUM", n.math("MINIMUM", r, g), b), 0.08, 0.11)
    clear = n.mul(optical, n.math("SUBTRACT", 1.0, cloth))
    neutral = n.math("MAXIMUM", n.add(n.add(n.mul(r, 0.2126), n.mul(g, 0.7152)), n.mul(b, 0.0722)), GLASS_BACKING_FLOOR)
    grey = n.new("ShaderNodeCombineColor", (neutral, neutral, neutral))
    backing = n.mix(clear, paint, n.mix(GLASS_BACKING_NEUTRAL_SHARE, paint, grey))

    # Use the same Schlick four-interface attenuation as the runtime glazing
    # recipe, but retain an opaque backing and real front-surface reflections.
    normal = n.new("ShaderNodeNewGeometry", output="Normal")
    incoming = n.new("ShaderNodeNewGeometry", output="Incoming")
    dot = n.new("ShaderNodeVectorMath", (normal, incoming), output="Value", operation="DOT_PRODUCT")
    cosine = n.math("ABSOLUTE", dot)
    grazing = n.math("SUBTRACT", 1.0, cosine, clamp=True)
    f0 = ((GLASS_IOR - 1) / (GLASS_IOR + 1)) ** 2
    reflection = n.add(f0, n.mul(1 - f0, n.math("POWER", grazing, 5)))
    through = n.math("DIVIDE", n.math("SUBTRACT", 1.0, reflection), n.add(1.0, n.mul(3.0, reflection)))
    attenuation = n.blend(optical, 1.0, through)

    glow = n.tree.nodes.new("ShaderNodeGroup")
    glow.node_tree = bpy.data.node_groups[LAMPS]
    frost, haze = glazing_weather(n, mask, width, wear, optical, condensation)
    strength = n.mul(n.mul(n.mul(n.mul(wear, glow.outputs[0]), attenuation), n.add(1.0, n.mul(frost, -0.6))), n.add(1.0, n.mul(haze, -0.5)))
    light_colour = n.mix(signal, rgba((1, 0.62, 0.30)), paint)
    colour = n.mix(optical, n.grey(0.12, paint), n.grey(attenuation, backing))
    colour = n.mix(frost, colour, rgba((0.74, 0.78, 0.82)))
    colour = n.mix(haze, colour, rgba((0.62, 0.66, 0.68)))
    roughness = n.blend(haze, n.blend(frost, n.blend(optical, 0.03, 0.07), 0.65), 0.42)
    return principled(n, colour, roughness, None,
                      emission=(light_colour, strength), ior=n.blend(optical, 1.9, GLASS_IOR))


def clay(n):
    return principled(n, rgba((0.45, 0.45, 0.45)), 0.9, None)


def principled(n, colour, roughness, normal, *, ior=1.5, metallic=0.0, subsurface=None, emission=None):
    inputs = {"Base Color": colour, "Roughness": roughness, "IOR": ior, "Metallic": metallic}
    if normal:
        inputs["Normal"] = normal
    if subsurface:
        inputs |= {"Subsurface Weight": subsurface[0], "Subsurface Radius": subsurface[1], "Subsurface Scale": 1.0}
    if emission:
        inputs |= {"Emission Color": emission[0], "Emission Strength": emission[1]}
    return n.new("ShaderNodeBsdfPrincipled", inputs)


def bumped(n, height, strength=1.0, normal=None):
    """Normal from a height in metres, on top of `normal` where that is given."""
    return n.new("ShaderNodeBump", {"Strength": strength, "Distance": 1.0, "Height": height, **({"Normal": normal} if normal else {})})


def joints(n):
    """(normal, brightness about 1) of rock that breaks along its joints, as the viewer's rock does: the mesh is too coarse for
    that and round, like something melted. In zones the normal snaps to the nearest joint, a little differently on each block."""
    def vector(operation, *parts, output=0):
        return n.new("ShaderNodeVectorMath", parts, output=output, operation=operation)
    normal, place = n.new("ShaderNodeNewGeometry", output="Normal"), n.place()
    face, total, cells = None, None, []
    for i, (x, y, z) in enumerate(JOINTS):
        length = (x * x + y * y + z * z) ** 0.5
        way = (x / length, -z / length, y / length)                                 # the viewer's axes, turned to Blender's
        side = vector("DOT_PRODUCT", normal, way, output="Value")
        sharp = n.math("MULTIPLY", n.math("POWER", n.math("ABSOLUTE", side), 6.0), side)   # one joint wins; the next starts at an edge
        part, share = vector("SCALE", way), n.math("ABSOLUTE", sharp)
        n.tree.links.new(sharp, part.node.inputs["Scale"])
        face, total = (vector("ADD", face, part), n.add(total, share)) if face else (part, share)
        along = n.add(vector("DOT_PRODUCT", place, way, output="Value"), n.add(n.mul(n.add(n.noise(37, offset=i * 5.0), -0.5), 8), n.mul(n.add(n.noise(9, offset=20 + i * 5.0), -0.5), 2.6)))
        cells.append(n.math("FLOOR", n.mul(along, 1 / BLOCKS[i])))
    chance = n.new("ShaderNodeTexWhiteNoise", {"Vector": n.new("ShaderNodeCombineXYZ", tuple(cells))}, output="Color", noise_dimensions="3D")
    face = vector("ADD", n.grey(n.math("DIVIDE", 1.0, n.math("MAXIMUM", total, 1e-5)), face), n.grey(0.8, vector("SUBTRACT", chance, (0.5, 0.5, 0.5))))
    zone = n.blend(n.ramp(n.add(n.mul(n.noise(37, offset=3.0), 0.6), n.mul(n.noise(140, offset=4.0), 0.4)), 0.42, 0.55), 0.5, 1.0)
    bent = vector("NORMALIZE", n.mix(n.mul(zone, 0.8), normal, vector("NORMALIZE", face)))
    return bent, n.add(1.0, n.mul(n.mul(n.add(n.split(chance)[0], -0.5), 0.36), zone))


def chipped(n, metres, offset=0.0):
    """Conchoidal breaks: shallow bowls that meet in sharp edges."""
    at = n.scaled(n.place(), 1 / metres, (offset,) * 3)
    bent = n.new("ShaderNodeVectorMath", (at, n.grey(0.5, n.new("ShaderNodeTexNoise", {"Vector": at, "Scale": 1.3}, output=1))), operation="ADD")
    return n.math("POWER", n.new("ShaderNodeTexVoronoi", {"Vector": bent, "Scale": 1.0}), 2.0)


def facets(n, metres, offset=0.0, depth=0.4):
    """(height in metres, tone 0 to 1) of a broken face: hollow scars about `metres` across that meet in sharp ridges."""
    at = n.scaled(n.place(), tuple(s / metres for s in (1, 1, 0.7)), (offset,) * 3)
    bend = n.new("ShaderNodeTexNoise", {"Vector": at, "Scale": 0.9, "Detail": 3.0}, output=1)
    at = n.new("ShaderNodeVectorMath", (at, n.grey(1.3, bend)), operation="ADD")
    cells = n.new("ShaderNodeTexVoronoi", {"Vector": at, "Scale": 1.0}).node.outputs
    return n.mul(n.math("POWER", cells["Distance"], 2.0), depth * metres), n.split(cells["Color"])[0]


def absorbed(n, metres, per_metre):
    """Colour that is left of white light after `metres` of ice."""
    parts = [n.math("EXPONENT", n.mul(metres, -k)) for k in per_metre]
    return n.new("ShaderNodeCombineColor", parts)


def sea(n, scattering=0.0):
    """Clear cold water: a rippled surface, light that goes down and is absorbed, and a little that plankton and bubbles send back."""
    height = n.mul(n.noise(23, 2, 0.5, stretch=(1, 0.45, 1)), 0.55)
    for metres, tall, offset in ((6.1, 0.16, 3.0), (1.3, 0.035, 7.0), (0.31, 0.006, 11.0)):
        height = n.add(height, n.mul(n.noise(metres, 3, 0.55, offset, (1, 0.55, 1)), tall))
    calm = n.add(n.mul(n.ramp(n.noise(420, 3), 0.35, 0.65), 0.75), 0.25)                # cat's paws and slicks
    normal = bumped(n, height, calm)
    return water_optics(n, normal, n.blend(calm, 0.012, 0.06), scattering)


WATER_IOR = 1.333
WATER_SURFACE_BACKSCATTER = 0.05  # artistic proxy, not a measured scattering coefficient


def water_optics(n, normal, roughness, scattering=0.0):
    """Coupled dielectric reflection/refraction with separate depth absorption.

    The same microfacet distribution handles both lobes, including total
    internal reflection. Keep a small front-face diffuse proxy until the
    CPU reference renderer enables actual in-water scattering. When enabled,
    omit the proxy to avoid double counting.
    """
    scattering = water_scattering_density(scattering)
    dielectric = n.new("ShaderNodeBsdfGlass", {
        "Color": rgba((1, 1, 1)), "Roughness": roughness,
        "IOR": WATER_IOR, "Normal": normal}, distribution="GGX")
    surface = dielectric
    if not scattering:
        backface = n.new("ShaderNodeNewGeometry", output="Backfacing")
        proxy_weight = n.mul(n.math("SUBTRACT", 1.0, backface), WATER_SURFACE_BACKSCATTER)
        back = n.new("ShaderNodeBsdfDiffuse", {"Color": rgba((0.010, 0.040, 0.046)), "Normal": normal})
        surface = n.new("ShaderNodeMixShader", (proxy_weight, dielectric, back))
    # Without refractive caustics, retain a straight-through shadow proxy.
    # Its neutral interface transmission avoids adding another spectral tint
    # to the absorption that is already accumulated inside the water volume.
    shadow = n.new("ShaderNodeLightPath", output="Is Shadow Ray")
    f0 = ((WATER_IOR - 1) / (WATER_IOR + 1)) ** 2
    clear = n.new("ShaderNodeBsdfTransparent", {0: rgba((1 - f0,) * 3)})
    strongest = max(ABSORPTION_WATER)
    volume = n.new("ShaderNodeVolumeAbsorption", {"Color": rgba([1 - k / strongest for k in ABSORPTION_WATER]), "Density": strongest})
    if scattering:
        scatter = n.new("ShaderNodeVolumeScatter", {"Color": rgba((1, 1, 1)), "Density": scattering,
                                                    "Anisotropy": WATER_SCATTERING_ANISOTROPY})
        volume = n.new("ShaderNodeAddShader", (volume, scatter))
    return n.new("ShaderNodeMixShader", (shadow, surface, clear)), volume


# Light and air

def air_group():
    """Camera-only distance haze, not a participating medium. Values are set by set_light()."""
    tree = bpy.data.node_groups.new(AIR, "ShaderNodeTree")
    tree.interface.new_socket("Shader", in_out="INPUT", socket_type="NodeSocketShader")
    tree.interface.new_socket("Shader", in_out="OUTPUT", socket_type="NodeSocketShader")


def lamp_group():
    """Brightness of a lit window, in the exposed units of the picture."""
    tree = bpy.data.node_groups.new(LAMPS, "ShaderNodeTree")
    tree.interface.new_socket("Strength", in_out="OUTPUT", socket_type="NodeSocketFloat")


def facing_sun(n, direction, sun):
    """1 towards the sun's side of the horizon, falling to 0 a quarter turn away."""
    flat = n.new("ShaderNodeVectorMath", (n.new("ShaderNodeVectorMath", (direction, (1, 1, 0)), operation="MULTIPLY"),), operation="NORMALIZE")
    length = math.hypot(sun[0], sun[1]) or 1
    dot = n.new("ShaderNodeVectorMath", (flat, (sun[0] / length, sun[1] / length, 0)), output="Value", operation="DOT_PRODUCT")
    return n.math("POWER", n.math("MAXIMUM", dot, 0.0), 3.0)


def set_air(light, sun):
    tree = bpy.data.node_groups[AIR]
    n = Nodes(tree)
    source, out = tree.nodes.new("NodeGroupInput"), tree.nodes.new("NodeGroupOutput")
    length = n.new("ShaderNodeLightPath", output="Ray Length")
    # Integrate the actual camera segment in the engine's exponential air model.
    # Geometry.Incoming points towards the ray origin; Blender is Z-up.
    incoming = n.new("ShaderNodeNewGeometry", output="Incoming")
    incoming_up = n.new("ShaderNodeSeparateXYZ", (incoming,), output=2)
    density = ray_air_between(n.math, n.height(), incoming_up, length, light.haze_height)
    distance_share = n.math("SUBTRACT", 1.0, n.math("EXPONENT", n.mul(n.mul(length, density), -light.haze_per_metre)), clamp=True)
    # This is a camera tint, not a volume. Let all non-camera rays evaluate
    # the original BSDF, including shadow rays through water and glass.
    # Otherwise every diffuse/specular bounce can pick up synthetic sky
    # emission, and the same haze can be counted repeatedly along a path.
    camera = length.node.outputs["Is Camera Ray"]
    share = n.mul(camera, distance_share)
    view = n.new("ShaderNodeVectorMath", {0: incoming, "Scale": -1.0}, operation="SCALE")
    colour = n.mix(facing_sun(n, view, sun), rgba(light.haze), rgba(light.haze_sunward))
    glow = n.new("ShaderNodeEmission", (colour, 1.0))
    tree.links.new(n.new("ShaderNodeMixShader", (share, source.outputs[0], glow)), out.inputs[0])
    tree = bpy.data.node_groups[LAMPS]
    n = Nodes(tree)
    tree.links.new(n.new("ShaderNodeValue"), tree.nodes.new("NodeGroupOutput").inputs[0])
    next(x for x in tree.nodes if x.type == "VALUE").outputs[0].default_value = 420 * light.lamp_exposure


def sky_illuminance(scene):
    """Mean green light of the current world on level ground, measured with a tiny picture of the whole sky."""
    small = bpy.data.scenes.new("af-sky-meter")
    small.world = scene.world
    small.render.engine = "CYCLES"
    small.cycles.device, small.cycles.samples, small.cycles.use_denoising = "CPU", 16, False
    small.render.resolution_x, small.render.resolution_y = 128, 64
    small.render.image_settings.file_format = "OPEN_EXR"
    data = bpy.data.cameras.new("af-sky-meter")
    data.type, data.panorama_type = "PANO", "EQUIRECTANGULAR"
    camera = bpy.data.objects.new("af-sky-meter", data)
    camera.rotation_euler = (math.pi / 2, 0, 0)
    small.collection.objects.link(camera)
    small.camera = camera
    with tempfile.TemporaryDirectory() as folder:
        small.render.filepath = str(Path(folder) / "sky.exr")
        bpy.ops.render.render(write_still=True, scene=small.name)
        image = bpy.data.images.load(small.render.filepath)
        pixels = np.array(image.pixels[:], np.float64).reshape(64, 128, 4)
        bpy.data.images.remove(image)
    bpy.data.scenes.remove(small)
    bpy.data.objects.remove(camera)
    up = np.sin((np.arange(64) + 0.5) / 64 * math.pi - math.pi / 2)[:, None]
    weight = np.clip(up, 0, None) * np.sqrt(1 - up ** 2) * (math.pi / 64) * (2 * math.pi / 128)
    return float((pixels[:, :, 1] * weight).sum())


def set_light(profile, instances=()):
    """Sun, sky and haze of a lighting profile, already multiplied by the exposure of the picture."""
    light, scene = describe(profile), bpy.context.scene
    sun = (light.sun[0], -light.sun[2], light.sun[1])                                  # towards the sun, in Blender's axes
    for o in [o for o in bpy.data.objects if o.type == "LIGHT"]:
        bpy.data.objects.remove(o)
    lamp = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    lamp.data.energy, lamp.data.color, lamp.data.angle = light.sun_strength, light.sun_colour, math.radians(light.sun_degrees)
    from mathutils import Vector
    lamp.rotation_euler = Vector(sun).to_track_quat("Z", "Y").to_euler()
    scene.collection.objects.link(lamp)

    world = scene.world = scene.world or bpy.data.worlds.new("sky")
    world.use_nodes = True
    n = Nodes(world.node_tree)
    direction = n.new("ShaderNodeTexCoord", output="Generated")
    up = n.math("MAXIMUM", n.new("ShaderNodeSeparateXYZ", (direction,), output=2), 0.0)
    if light.model in {"overcast", "twilight", "night"}:
        fall = n.math("EXPONENT", n.mul(up, -3.2))
        side = n.mix(facing_sun(n, direction, sun), rgba(light.horizon), rgba(light.sunward))
        base = n.mix(fall, rgba(light.zenith), side)
    else:                                                                              # scattering in real air
        base = n.new("ShaderNodeTexSky", sky_type="NISHITA", sun_disc=False, sun_elevation=math.radians(light.elevation),
                     sun_rotation=math.radians(light.azimuth), altitude=0, air_density=1.0, dust_density=0.6, ozone_density=1.4)
    gain = n.tree.nodes.new("ShaderNodeValue")
    gain.outputs[0].default_value = 1.0
    base = n.grey(gain.outputs[0], base)
    emission = n.new("ShaderNodeBackground", (base, 1.0))
    output = n.tree.nodes.new("ShaderNodeOutputWorld")
    n.tree.links.new(emission, output.inputs[0])
    measured = sky_illuminance(scene)
    gain.outputs[0].default_value = light.sky_illuminance / measured if measured > 0 else 0.0
    # Cloud on a flat layer, thinning out towards the horizon.
    flat = n.new("ShaderNodeVectorMath", (direction, n.new("ShaderNodeCombineXYZ", (n.add(up, 0.16),) * 3)), operation="DIVIDE")
    at = n.new("ShaderNodeMapping", {0: flat, 3: (0.9, 1.6, 0.0)})
    billow = n.new("ShaderNodeTexNoise", {"Vector": at, "Scale": 1.0, "Detail": 9.0, "Roughness": 0.58, "Distortion": 0.35})
    edge = 0.72 - 0.36 * light.cloud_cover
    cover = n.mul(n.ramp(billow, edge, edge + 0.22), n.mul(n.ramp(up, 0.015, 0.22), 0.75))
    shade = n.grey(n.add(0.72, n.mul(n.new("ShaderNodeTexNoise", {"Vector": at, "Scale": 3.1, "Detail": 6.0}), 0.5)), rgba(light.cloud))
    clouded = n.mix(cover, base, shade)
    n.tree.links.new(clouded, emission.node.inputs[0])
    set_air(light, sun)
    from .yard_lights import plan_photographic_lights
    fixtures = plan_photographic_lights(instances, light.model, light.lamp_exposure)
    for item in fixtures:
        position = Vector((item["position"][0], -item["position"][2], item["position"][1]))
        target = Vector((item["target"][0], -item["target"][2], item["target"][1]))
        data = bpy.data.lights.new("photographic-" + item["id"], "SPOT")
        data.color = item["color"]
        # Approximate flux of a softened cone in exposed renderer units, not calibrated watts.
        data.energy = item["intensity"] * 2 * math.pi * (1 - math.cos(item["angle"])) * .75
        data.spot_size, data.spot_blend = 2 * item["angle"], item["penumbra"]
        data.shadow_soft_size = .08
        obj = bpy.data.objects.new(data.name, data)
        obj.location = position
        obj.rotation_euler = (target - position).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(obj)
    return {"profile": profile["id"], "model": light.model, "sunLux": light.sun_lux, "exposure": light.exposure, "lampExposure": light.lamp_exposure, "skyGain": round(gain.outputs[0].default_value, 6), "localFixtures": fixtures}
