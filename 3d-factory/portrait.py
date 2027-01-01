"""Path-traced portraits of the bear and the pickup with Cycles on the CPU, for judging a model close up. Run by Blender:

blender -b --factory-startup -P 3d-factory/portrait.py -- --glb MODEL.glb --kind bear|pickup --out DIR
    [--views face,side,..] [--light day|overcast|golden] [--size 960x540] [--samples 96] [--hairs 1500000] [--denoise 0.75] [--crop .3,.3,.7,.8] [--bare]
    [--clip walk] [--at 0.3] [--scale 1] [--snow 0.35] [--livery ember] [--threads N]

The bear gets real hairs, grown from the hair data in the model that the games read too (TEXCOORD_1 and _2: root to tip in metres, and how
far hairs gather in locks), in the pose of any clip. `--bare` shows the skin with its loose locks, as the file is. The pickup stands on its
wheels in one of the colours of the game. DIR gets a PNG for each view and `portrait.json` with settings, seconds, peak memory and hashes.
"""
import argparse, hashlib, json, math, resource, sys, time
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector, kdtree

VIEWS = {  # eye, target (metres of the model: +Y up, +Z its front, +X its left), vertical view in degrees
    "bear": {"cubface": ((.25,.66,1.5),(0,.60,.36),15), "cubthree": ((.95,.70,1.25),(0,.60,.36),15), "face": ((.62, .80, 1.55), (.0, .70, .40), 22), "profile": ((1.9, .72, .46), (0, .64, .40), 20), "side": ((3.1, .75, .25), (0, .40, .05), 24), "three": ((1.9, .9, 2.3), (0, .40, .05), 24),
             "back": ((-1.1, 1.25, -2.4), (0, .42, 0), 26), "paw": ((.75, .28, 1.0), (.09, .07, .22), 20), "eye": ((.48, .76, .80), (.045, .705, .47), 16), "flank": ((1.3, .7, -.1), (.1, .48, -.1), 20), "chase": ((0, 1.9, -4.2), (0, .5, 0), 30)},
    "pickup": {"three": ((4.6, 1.75, 6.2), (0, .95, .1), 27), "side": ((8.2, 1.35, 0), (0, .95, -.1), 24), "rear": ((-4.0, 2.3, -6.4), (0, .95, -.2), 27), "chase": ((0, 3.0, -7.4), (0, 1.2, 0), 34),
               "front": ((.9, 1.35, 7.4), (0, 1.0, 0), 20), "wheel": ((2.6, .75, 2.9), (.95, .55, 1.6), 24), "cab": ((1.9, 2.6, -2.4), (.1, 1.2, .1), 34), "lamp": ((1.9, 1.35, 4.3), (.6, 1.0, 2.3), 20)},
}
LIGHT = {"day": (24, 215, 1.0, -1.15), "overcast": (35, 150, 0, -.35), "golden": (7, 250, 1.0, .1)}        # height and bearing of the sun, its strength, stops added
LIVERY = {"ember": (0xa30f08, 0x101417), "glacier": (0x0e6f9c, 0xf2f5f6), "moss": (0x2f5a34, 0xf0c83c), "night": (0x15181c, 0xff6a1f)}
SIDE, RADIUS, FRONT, REAR = .87, .43, 1.62, -1.78


def turned(v):
    return Vector((v[0], -v[2], v[1]))


def linear(hexed):
    return [((c / 255 + .055) / 1.055) ** 2.4 if c > 10 else c / 3294.6 for c in (hexed >> 16 & 255, hexed >> 8 & 255, hexed & 255)]


class Graph:
    """Short way to write shader nodes."""

    def __init__(self, name):
        self.m = bpy.data.materials.new(name); self.m.use_nodes = True; self.t = self.m.node_tree; self.t.nodes.clear(); self.out = self.t.nodes.new("ShaderNodeOutputMaterial")

    def node(self, kind, inputs=None, **fields):
        n = self.t.nodes.new("ShaderNode" + kind)
        for k, v in fields.items():
            setattr(n, k, v)
        for k, v in (inputs or {}).items():
            self.set(n.inputs[k], v)
        return n

    def set(self, socket, v):
        if isinstance(v, bpy.types.NodeSocket):
            self.t.links.new(v, socket)
        elif isinstance(v, (tuple, list)) and socket.type == "RGBA" and len(v) == 3:
            socket.default_value = (*v, 1)
        else:
            socket.default_value = v

    def math(self, op, a, b=0.0, c=0.0):
        n = self.t.nodes.new("ShaderNodeMath"); n.operation = op
        for s, v in zip(n.inputs, (a, b, c)):
            self.set(s, v)
        return n.outputs[0]

    def ramp(self, x, a, b):
        return self.node("MapRange", {0: x, 1: a, 2: b, 3: 0.0, 4: 1.0}, interpolation_type="SMOOTHSTEP").outputs[0]

    def mix(self, f, a, b):
        n = self.node("Mix", data_type="RGBA"); self.set(n.inputs[0], f); self.set(n.inputs[6], a); self.set(n.inputs[7], b); return n.outputs[2]

    def noise(self, scale, detail=4.0, rough=.55, at=None):
        return self.node("TexNoise", {"Vector": at or self.node("TexCoord").outputs["Object"], "Scale": scale, "Detail": detail, "Roughness": rough}).outputs[0]

    def done(self, shader):
        self.t.links.new(shader.outputs[0], self.out.inputs[0]); return self.m


def snow_material():
    g = Graph("snow"); at = g.node("TexCoord").outputs["Object"]; fine = g.noise(900, 2, .6, at); grain = g.noise(160, 5, .7, at)
    height = g.math("ADD", g.math("MULTIPLY", fine, .0012), g.math("MULTIPLY", grain, .004)); bump = g.node("Bump", {"Height": height, "Strength": .7, "Distance": 1.0})
    return g.done(g.node("BsdfPrincipled", {"Base Color": (.86, .89, .93), "Roughness": .62, "Subsurface Weight": .6, "Subsurface Radius": (.030, .022, .018), "Subsurface Scale": .25, "Normal": bump.outputs[0], "Specular IOR Level": .35}))


def ground(size=60):
    """Wind-packed snow, fine near the model."""
    n = 260; u = np.linspace(-1, 1, n); u = np.sign(u) * np.abs(u) ** 2.6 * size; x, y = np.meshgrid(u, u); rng = np.random.default_rng(4); z = np.zeros_like(x)
    for k in range(26):
        f = 1.2 * 1.17 ** k; a = rng.normal(.5, .5); p = rng.uniform(0, 6.28); z += np.sin((x * math.cos(a) + y * math.sin(a)) * f + p + .8 * np.sin(y * f * .31 + p * 2)) * .012 / f ** .9
    z -= z[np.hypot(x, y) < .8].mean() - .003; i = np.arange(n * n).reshape(n, n); q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
    m = bpy.data.meshes.new("snow"); m.from_pydata(np.stack([x, y, z], -1).reshape(-1, 3).tolist(), [], q.tolist()); m.polygons.foreach_set("use_smooth", np.ones(len(q), bool)); m.materials.append(snow_material()); o = bpy.data.objects.new("snow", m); bpy.context.scene.collection.objects.link(o); return o


def light(name):
    high, bearing, sun, stops = LIGHT[name]; scene = bpy.context.scene; w = bpy.data.worlds.new(name); scene.world = w; w.use_nodes = True; t = w.node_tree; back = t.nodes["Background"]
    if sun:
        sky = t.nodes.new("ShaderNodeTexSky"); sky.sky_type = "NISHITA"; sky.sun_elevation, sky.sun_rotation, sky.sun_disc, sky.sun_size = math.radians(high), math.radians(bearing), True, math.radians(.9); sky.air_density, sky.dust_density, sky.ozone_density = .55, .05, 2.2
        t.links.new(sky.outputs[0], back.inputs[0]); back.inputs[1].default_value = .11
    else:
        g = t.nodes.new("ShaderNodeTexGradient"); c = t.nodes.new("ShaderNodeTexCoord"); m = t.nodes.new("ShaderNodeMapping"); r = t.nodes.new("ShaderNodeValToRGB"); m.inputs["Rotation"].default_value[1] = math.pi / 2
        t.links.new(c.outputs["Generated"], m.inputs[0]); t.links.new(m.outputs[0], g.inputs[0]); t.links.new(g.outputs[0], r.inputs[0]); r.color_ramp.elements[0].color, r.color_ramp.elements[1].color = (.42, .47, .53, 1), (.80, .85, .90, 1); t.links.new(r.outputs[0], back.inputs[0]); back.inputs[1].default_value = .8
    scene.view_settings.view_transform = "AgX"; scene.view_settings.look = "AgX - Medium High Contrast"; scene.view_settings.exposure = stops


# ---------------------------------------------------------------- bear

def skinned(o):
    """Corners, rest and posed points, and the model's hair data of a skin."""
    m = o.data; n = len(m.vertices); rest = np.empty(n * 3, np.float32); m.vertices.foreach_get("co", rest); m.calc_loop_triangles(); tri = np.empty(len(m.loop_triangles) * 3, np.int32); m.loop_triangles.foreach_get("vertices", tri); loops = np.empty(len(m.loops), np.int32); m.loops.foreach_get("vertex_index", loops); data = []
    for k in (1, 2):
        uv = np.empty(len(loops) * 2, np.float32); m.uv_layers[k].uv.foreach_get("vector", uv); v = np.zeros((n, 2), np.float32); v[loops] = uv.reshape(-1, 2); data.append(np.stack([v[:, 0], 1 - v[:, 1]], 1))
    hair = np.stack([data[0][:, 0], -data[1][:, 0], data[0][:, 1]], 1)         # to Blender's axes
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); em = e.to_mesh(); posed = np.empty(n * 3, np.float32); em.vertices.foreach_get("co", posed); world = np.array(e.matrix_world); e.to_mesh_clear()
    return tri.reshape(-1, 3), rest.reshape(-1, 3), posed.reshape(-1, 3) @ world[:3, :3].T + world[:3, 3], hair @ np.array(o.matrix_world)[:3, :3].T * 0 + hair, data[1][:, 1]


def frames(p, tri):
    e, f = p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]]; n = np.cross(e, f); size = np.linalg.norm(n, axis=1); n = n / np.maximum(size, 1e-12)[:, None]; return np.stack([e, f, n], -1), size / 2


def grow(o, count, colours, seed=5):
    """Hairs on a posed skin. Each leans as the model says and is drawn towards the hair in the middle of its lock."""
    rng = np.random.default_rng(seed); tri, rest, posed, hair, clump = skinned(o); A, _ = frames(rest, tri); B, area = frames(posed, tri); turn = B @ np.linalg.pinv(A.astype(float))
    long = np.linalg.norm(hair, axis=1); weight = area * (long[tri].mean(1) > .0012) * (1 + 2.2 * np.clip(1 - long[tri].mean(1) / .02, 0, 1)); pick = rng.choice(len(tri), count, p=weight / weight.sum()); u = np.sqrt(rng.random(count)); v = rng.random(count); bary = np.stack([1 - u, u * (1 - v), u * v], 1); c = tri[pick]
    root = (posed[c] * bary[..., None]).sum(1); lean = (hair[c] * bary[..., None]).sum(1); lean = np.einsum("nij,nj->ni", turn[pick], lean); gather = (clump[c] * bary).sum(1); size = np.linalg.norm(lean, axis=1); keep = size > .0012; root, lean, gather, size, pick, c, bary = (a[keep] for a in (root, lean, gather, size, pick, c, bary)); count = len(root)
    guard = rng.random(count) < .16; lengths = np.where(guard, rng.uniform(.95, 1.35, count), rng.uniform(.45, 1.0, count)); steps = np.linspace(0, 1, 7); normal = B[pick][:, :, 2]
    flat = lean - (lean * normal).sum(1, keepdims=True) * normal; rise = (lean * normal).sum(1, keepdims=True) * normal; side = np.cross(normal, flat); side /= np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-9)
    spread = .019; want = int(min(count / 6, area.sum() / spread ** 2)); heads = rng.choice(count, want, replace=False); tree = kdtree.KDTree(want)        # hairs of one tuft are about as long, and lean the same way
    for i, k in enumerate(heads):
        tree.insert(root[k], i)
    tree.balance(); tuft = np.fromiter((tree.find(q)[1] for q in root), int, count); lengths *= rng.uniform(.72, 1.22, want)[tuft]; flat = flat + side * (rng.normal(0, .22, want)[tuft] * np.linalg.norm(flat, axis=1))[:, None]; rise = rise * rng.uniform(.75, 1.3, want)[tuft][:, None]; shade = rng.uniform(.93, 1.05, want)[tuft]
    wild = rng.normal(0, 1, (count, 3)) * size[:, None] * .07; sway = rng.normal(0, .07, count) * size
    def line(t):                                              # rises first, then lies over
        return rise * (1 - (1 - t) ** 1.7) * 1.05 + flat * (t ** 1.25) + side * (sway * np.sin(t * 5 + wild[:, 0] * 400))[:, None]
    points = np.stack([root + line(t) * lengths[:, None] + wild * t for t in steps], 1)
    for spread, pull, power in ((.0035, .80, .9), (.0095, .80, 1.3), (.024, .55, 2.0)):        # small tufts first, then the locks they make up
        want = int(min(count / 6, area.sum() / spread ** 2)); chosen = rng.choice(count, want, replace=False); tree = kdtree.KDTree(want); tip = root + flat * .3
        for i, k in enumerate(chosen):
            tree.insert(tip[k], i)
        tree.balance(); near = chosen[np.fromiter((tree.find(q)[1] for q in tip), int, count)]; g = np.clip(.42 + gather, 0, 1) * pull * rng.uniform(.6, 1, count)
        target = points[near]; reach = np.linalg.norm(root - root[near], axis=1); g = g * np.clip(1.6 - reach / (spread * 1.6), 0, 1)
        points = points + (target - points) * (g[:, None] * steps[None] ** power)[..., None]
    curves = bpy.data.hair_curves.new("coat"); curves.add_curves([len(steps)] * count); curves.position_data.foreach_set("vector", points.astype(np.float32).ravel())
    thick = (np.where(guard, .000150, .000095) * np.clip(size / .02, .55, 1) * (1e6 / count) ** .45)[:, None] * (1 - .75 * steps ** 2)[None]; curves.attributes.new("radius", "FLOAT", "POINT").data.foreach_set("value", thick.astype(np.float32).ravel())
    m = o.data; loops = np.empty(len(m.loops), np.int32); m.loops.foreach_get("vertex_index", loops); uv = np.empty(len(loops) * 2, np.float32); m.uv_layers[0].uv.foreach_get("vector", uv); corner = np.zeros((len(m.vertices), 2), np.float32); corner[loops] = uv.reshape(-1, 2); at = (corner[c] * bary[..., None]).sum(1)
    w, h = colours.size; pixels = np.empty(w * h * 4, np.float32); colours.pixels.foreach_get(pixels); pixels = pixels.reshape(h, w, 4); ij = np.clip((at * [w, h]).astype(int), 0, [w - 1, h - 1]); tint = pixels[ij[:, 1], ij[:, 0]].copy(); tint[:, :3] = np.where(tint[:, :3] <= .04045, tint[:, :3] / 12.92, ((tint[:, :3] + .055) / 1.055) ** 2.4)
    tint[:, :3] *= (rng.uniform(.88, 1.08, count) * shade)[:, None]; curves.attributes.new("tint", "FLOAT_COLOR", "CURVE").data.foreach_set("color", np.clip(tint, 0, 1).astype(np.float32).ravel())
    g = Graph("hair"); colour = g.node("Attribute", attribute_name="tint", attribute_type="GEOMETRY").outputs[0]; curves.materials.append(g.done(g.node("BsdfHairPrincipled", {"Color": colour, "Roughness": .28, "Radial Roughness": .42, "Coat": .0, "IOR": 1.55, "Random Roughness": .2}, model="CHIANG", parametrization="COLOR")))
    o2 = bpy.data.objects.new("coat", curves); bpy.context.scene.collection.objects.link(o2); return count


def shaded(m, much=.6):
    """Little light gets down to the skin between real hairs. As bright as in the file, it would show through them as a smooth haze."""
    t = m.node_tree; b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED"); old = b.inputs["Base Color"].links[0].from_socket; mix = t.nodes.new("ShaderNodeMix"); mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"; mix.inputs[0].default_value = 1; mix.inputs[7].default_value = (much, much * .92, much * .82, 1); t.links.new(old, mix.inputs[6]); t.links.new(mix.outputs[2], b.inputs["Base Color"]); b.inputs["Specular IOR Level"].default_value = .1


def bear(a):
    rig = next(o for o in bpy.data.objects if o.type == "ARMATURE"); clip = next((x for x in bpy.data.actions if x.name.split("_")[0] == a.clip or x.name == a.clip), None)
    if rig.animation_data:
        for t in rig.animation_data.nla_tracks:
            t.mute = True
        if clip is None:
            raise SystemExit(f"no clip {a.clip}: {[x.name for x in bpy.data.actions]}")
        rig.animation_data.action = clip
        if clip.slots:
            rig.animation_data.action_slot = clip.slots[0]
        lo, hi = clip.frame_range; f = lo + (hi - lo) * a.at; bpy.context.scene.frame_set(int(f), subframe=f % 1)
    parts = {m.name.split(".")[0]: (o, m) for o in bpy.data.objects if o.type == "MESH" for m in o.data.materials if m}; skin, coat = parts["bear-coat"]; facts = {}
    for eye in ("bear-eye",):
        b = next(n for n in parts[eye][1].node_tree.nodes if n.type == "BSDF_PRINCIPLED"); b.inputs["Coat Weight"].default_value = 1; b.inputs["Coat Roughness"].default_value = .02
    if not a.bare:
        parts["bear-fur"][0].hide_render = True; image = next(n for n in coat.node_tree.nodes if n.type == "TEX_IMAGE" and "base-color" in n.image.name).image; facts["hairs"] = grow(skin, a.hairs, image); shaded(coat)
    return facts


# ---------------------------------------------------------------- pickup

def pickup(a):
    paint, accent = (linear(c) for c in LIVERY[a.livery]); made = {}; raw = a.glb.read_bytes(); facts = {m["name"]: tuple(m["pbrMetallicRoughness"].get("baseColorFactor", (1, 1, 1, 1)))[:3] for m in json.loads(raw[20:20 + int.from_bytes(raw[12:16], "little")])["materials"]}
    def look(m):
        name = m.name.split(".")[0]; g = Graph(name); dirt = snow_mask(g, a.snow * {"paint": .9, "accent": .8, "trim": 1, "dark": .5, "tyre": 1.1, "metal": .5, "steel": .8, "rim": .9}.get(name, 0)); old = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"); has = lambda k: old.inputs[k].links[0].from_node.image if old.inputs[k].links and old.inputs[k].links[0].from_node.type == "TEX_IMAGE" else None
        base = {"paint": paint, "accent": accent}.get(name, facts.get(name, (.5, .5, .5))); rough = old.inputs["Roughness"].default_value; metal = old.inputs["Metallic"].default_value; f = {}
        if name == "screen":
            return g.done(g.node("BsdfPrincipled", {"Base Color": (.93, .97, .96), "Roughness": .01, "Transmission Weight": 1.0, "IOR": 1.01, "Coat Weight": 1.0, "Coat Roughness": .01, "Alpha": 1.0}))
        if name in ("trim", "dark", "tyre", "leather", "steel"):
            grain = g.noise(420 if name == "trim" else 160, 3); f["Normal"] = g.node("Bump", {"Height": grain, "Strength": .25, "Distance": .0006}).outputs[0]; rough = g.math("ADD", rough - .12, g.math("MULTIPLY", g.noise(9, 5), .2))
        if name == "paint":
            f.update({"Coat Weight": 1.0, "Coat Roughness": .03, "Specular IOR Level": .15}); rough = .32
        if name in ("lens", "display"):
            f["Coat Weight"] = 1.0
        if name in ("lamp", "tail", "amber"):
            f.update({"Emission Color": base, "Emission Strength": {"lamp": 5.0, "tail": .8, "amber": .6}[name], "Coat Weight": 1.0}); rough = .15
        colour = g.mix(dirt, base, (.82, .86, .9)); f.update({"Base Color": colour, "Roughness": g.math("ADD", rough, g.math("MULTIPLY", dirt, .5)), "Metallic": g.math("MULTIPLY", metal, g.math("SUBTRACT", 1, dirt))})
        if "Coat Weight" in f:
            f["Coat Weight"] = g.math("SUBTRACT", 1, dirt)
        return g.done(g.node("BsdfPrincipled", f))
    objects = {o.name.split(".")[0]: o for o in bpy.data.objects if o.type == "MESH"}
    for name, o in objects.items():
        o.hide_render = "lod" in name
        if o.hide_render:
            continue
        for s in o.material_slots:
            key = s.material.name; made[key] = made.get(key) or look(s.material); s.material = made[key]
    wheel = objects["wheel"]; wheel.hide_render = True
    for s in (1, -1):
        for z in (FRONT, REAR):
            o = bpy.data.objects.new("turned", wheel.data); o.matrix_world = Matrix.Translation(turned((s * SIDE, RADIUS - .012, z))) @ Matrix.Rotation(.28 if z > 0 else 0, 4, "Z") @ Matrix.Rotation(z * 2, 4, "X") @ wheel.matrix_world.to_3x3().to_4x4(); bpy.context.scene.collection.objects.link(o)
            for n, slot in enumerate(wheel.material_slots):
                o.material_slots[n].link = "OBJECT"; o.material_slots[n].material = slot.material
    st = objects["steering"]; st.matrix_world = Matrix.Translation(turned((.40, 1.44, .37))) @ Matrix.Rotation(.5, 4, "X") @ st.matrix_world.to_3x3().to_4x4()
    return {"livery": a.livery, "snow": a.snow}


def snow_mask(g, much):
    """Snow thrown up by the wheels: thick on the sills and behind the wheels, thin above; also what lies on top."""
    at = g.node("TexCoord").outputs["Object"]; xyz = g.node("SeparateXYZ", {0: g.node("NewGeometry").outputs["Position"]}); up = g.node("SeparateXYZ", {0: g.node("NewGeometry").outputs["Normal"]}).outputs[2]; grain = g.math("ADD", g.math("MULTIPLY", g.noise(5, 8, .62, at), .6), g.math("MULTIPLY", g.noise(60, 4, .6, at), .4))
    lies = g.math("ADD", g.math("SUBTRACT", 1, g.ramp(xyz.outputs[2], .35, 1.05)), g.math("MULTIPLY", g.ramp(up, .7, .98), .55)); return g.math("MULTIPLY", g.ramp(g.math("ADD", grain, g.math("MULTIPLY", lies, .42 * much)), .62, .76), min(1, much * 1.6))


def soften(scene, much):
    """Mixes the cleaned picture with the one as traced."""
    scene.view_layers[0].cycles.denoising_store_passes = True; scene.use_nodes = True; t = scene.node_tree; t.nodes.clear(); layers, mix, out = (t.nodes.new("CompositorNode" + k) for k in ("RLayers", "MixRGB", "Composite"))
    mix.inputs[0].default_value = much; t.links.new(layers.outputs["Noisy Image"], mix.inputs[1]); t.links.new(layers.outputs["Image"], mix.inputs[2]); t.links.new(mix.outputs[0], out.inputs[0])


def main(argv):
    p = argparse.ArgumentParser(prog="portrait.py"); p.add_argument("--glb", type=Path, required=True); p.add_argument("--kind", choices=VIEWS, required=True); p.add_argument("--out", type=Path, required=True); p.add_argument("--views"); p.add_argument("--light", choices=LIGHT, default="day")
    p.add_argument("--size", default="960x540"); p.add_argument("--samples", type=int, default=96); p.add_argument("--hairs", type=int, default=1500000); p.add_argument("--bare", action="store_true"); p.add_argument("--clip", default="idle"); p.add_argument("--at", type=float, default=0); p.add_argument("--snow", type=float, default=.35); p.add_argument("--livery", choices=LIVERY, default="ember"); p.add_argument("--threads", type=int, default=0); p.add_argument("--crop", help="only this part of the picture: left,top,right,bottom from 0 to 1"); p.add_argument("--denoise", type=float, help="0 to 1; the bear gets .75, because more wipes out single hairs")
    a = p.parse_args(argv); views = a.views.split(",") if a.views else list(VIEWS[a.kind])
    for v in views:
        if v not in VIEWS[a.kind]:
            p.error(f"views of the {a.kind}: {', '.join(VIEWS[a.kind])}")
    start = time.perf_counter(); bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=str(a.glb)); facts = (bear if a.kind == "bear" else pickup)(a); ground(); light(a.light); scene = bpy.context.scene; scene.render.engine = "CYCLES"; c = scene.cycles
    c.device, c.samples, c.use_adaptive_sampling, c.adaptive_threshold, c.use_denoising, c.denoiser = "CPU", a.samples, True, .03, True, "OPENIMAGEDENOISE"; c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.transparent_max_bounces = 16, 4, 5, 14, 8; c.caustics_reflective = c.caustics_refractive = False; c.sample_clamp_indirect = 10; scene.cycles_curves.shape = "RIBBONS"
    scene.render.use_persistent_data = True; scene.render.resolution_x, scene.render.resolution_y = map(int, a.size.split("x")); scene.render.image_settings.file_format = "PNG"
    if a.crop:
        r = scene.render; left, top, right, bottom = map(float, a.crop.split(",")); r.use_border = r.use_crop_to_border = True; r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = left, right, 1 - bottom, 1 - top
    soften(scene, a.denoise if a.denoise is not None else .75 if a.kind == "bear" else 1)
    if a.threads:
        scene.render.threads_mode, scene.render.threads = "FIXED", a.threads
    a.out.mkdir(parents=True, exist_ok=True); report = {"renderer": f"Blender {bpy.app.version_string} Cycles CPU", "glb": a.glb.name, "sha256": hashlib.sha256(a.glb.read_bytes()).hexdigest(), "light": a.light, "size": a.size, "samples": a.samples, "clip": a.clip if a.kind == "bear" else None, **facts, "loadSeconds": round(time.perf_counter() - start, 1), "views": {}}
    for v in views:
        eye, target, angle = VIEWS[a.kind][v]; cam = bpy.data.cameras.new(v); cam.sensor_fit, cam.angle, cam.clip_start = "VERTICAL", math.radians(angle), .02; o = bpy.data.objects.new(v, cam); o.location = turned(eye); o.rotation_euler = (turned(target) - turned(eye)).to_track_quat("-Z", "Y").to_euler(); scene.collection.objects.link(o); scene.camera = o
        path = a.out / f"{a.kind}-{v}-{a.light}{'-bare' if a.bare else ''}.png"; scene.render.filepath = str(path); t = time.perf_counter(); bpy.ops.render.render(write_still=True); report["views"][v] = {"image": path.name, "seconds": round(time.perf_counter() - t, 1), "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}; print("PORTRAIT", v, report["views"][v]["seconds"], flush=True)
    report["peakRssMiB"] = round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024); (a.out / f"portrait-{a.light}.json").write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    try:
        main(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    except Exception:                                    # Blender would end with status 0
        import traceback
        traceback.print_exc(); sys.exit(1)
