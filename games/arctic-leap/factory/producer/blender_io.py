"""Everything that touches Blender: editable scene assembly, master save and pinned export."""
import json
from pathlib import Path
import tempfile

import bpy
from mathutils import Matrix, Vector
import numpy as np

import core

FPS = 24
# Author space (Y up, +Z forward) to Blender space (Z up, -Y forward).
AXES = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS


def triangles(quads, verts):
    """Split quads on the shorter diagonal and drop zero-area results."""
    a, b, c, d = quads.T
    ac = np.linalg.norm(verts[a] - verts[c], axis=1) <= np.linalg.norm(verts[b] - verts[d], axis=1)
    tri = np.concatenate([np.stack([a, b, np.where(ac, c, d)], 1),
                          np.stack([np.where(ac, a, b), c, d], 1)])
    return drop_flat(tri, verts)


def drop_flat(tri, verts):
    p = verts[tri].astype(np.float64)
    area = np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1)
    return tri[area > 1e-10]


def mesh_object(name, verts, tri, uv=None, normals=None, material_index=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata((verts @ AXES.T).tolist(), [], tri.tolist())
    mesh.update()
    if uv is not None:
        layer = mesh.uv_layers.new(name="UVMap")
        layer.data.foreach_set("uv", np.asarray(uv, np.float32).ravel())
    mesh.polygons.foreach_set("use_smooth", np.ones(len(tri), bool))
    if material_index is not None:
        mesh.polygons.foreach_set("material_index", np.asarray(material_index, np.int32))
    if normals is not None:
        mesh.normals_split_custom_set_from_vertices((normals @ AXES.T).tolist())
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def unwrap(verts, tri, angle=66, margin=.002):
    """Return per-corner UVs from Blender's angle-based projection."""
    obj = mesh_object("unwrap", verts, tri)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=np.radians(angle), island_margin=margin)
    bpy.ops.object.mode_set(mode="OBJECT")
    uv = np.empty(len(tri) * 6, np.float32)
    obj.data.uv_layers.active.data.foreach_get("uv", uv)
    mesh = obj.data
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.meshes.remove(mesh)
    return open_collapsed(uv.reshape(-1, 2))


def open_collapsed(uv, edge=1e-4):
    """Give collapsed UV triangles a tiny area; without one they have no tangent frame."""
    t = uv.reshape(-1, 3, 2).astype(np.float64)
    a, b = t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]
    flat = np.abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]) < 1e-9
    center = np.clip(t[flat].mean(1), edge, 1 - 2 * edge)
    t[flat] = center[:, None] + np.array([[0, 0], [edge, 0], [0, edge]])
    return t.reshape(-1, 2).astype(np.float32)


def decimate(verts, tri, target):
    """Collapse to a triangle budget, keeping detail where the surface bends."""
    obj = mesh_object("decimate", verts, tri)
    mod = obj.modifiers.new("Budget", "DECIMATE")
    mod.ratio = min(1, target / len(tri))
    mod.use_collapse_triangulate = True
    deps = bpy.context.evaluated_depsgraph_get()
    result = obj.evaluated_get(deps).to_mesh()
    v = np.empty(len(result.vertices) * 3, np.float32)
    result.vertices.foreach_get("co", v)
    result.calc_loop_triangles()
    t = np.empty(len(result.loop_triangles) * 3, np.int32)
    result.loop_triangles.foreach_get("vertices", t)
    mesh = obj.data
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.meshes.remove(mesh)
    v = v.reshape(-1, 3) @ AXES
    return weld(v, drop_flat(t.reshape(-1, 3), v))


def weld(verts, tri):
    """Merge the short side of needle triangles; their tips are too thin to carry a tangent."""
    for _ in range(8):
        e = np.stack([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]], 1)
        length = np.linalg.norm(verts[e[..., 0]] - verts[e[..., 1]], axis=2)
        short = e[length < length.max(1, keepdims=True) * .02]
        if not len(short):
            break
        verts, tri = collapse(verts, tri, short)
    return verts, tri


def collapse(verts, tri, edges):
    target = np.arange(len(verts))
    np.minimum.at(target, edges.max(1), edges.min(1))
    while (target[target] != target).any():
        target = target[target]
    tri = target[tri]
    tri = tri[(tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 2] != tri[:, 0])]
    used, tri = np.unique(tri, return_inverse=True)
    return verts[used], tri.reshape(-1, 3)


def surface(verts, tri, normal_of, angle=66):
    """Unwrap, removing the rare triangles for which Blender cannot build a tangent frame."""
    for _ in range(8):
        normals = normal_of(verts)
        uv = unwrap(verts, tri, angle)
        obj = mesh_object("tangents", verts, tri, uv, normals)
        mesh = obj.data
        mesh.calc_tangents()
        t = np.empty(len(tri) * 9, np.float32)
        mesh.loops.foreach_get("tangent", t)
        bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.meshes.remove(mesh)
        bad = tri[(np.linalg.norm(t.reshape(-1, 3, 3), axis=2) < .5).any(1)]
        if not len(bad):
            return verts, tri, uv, normals
        e = np.stack([bad[:, [0, 1]], bad[:, [1, 2]], bad[:, [2, 0]]], 1)
        length = np.linalg.norm(verts[e[..., 0]] - verts[e[..., 1]], axis=2)
        verts, tri = collapse(verts, tri, e[np.arange(len(bad)), length.argmin(1)])
    raise ValueError("Surface still has triangles without a tangent frame")


def bake(verts, tri, uv, normals, size):
    """Position and normal of every texel, so shading can be authored in 3D without seams."""
    data, mask = core.rasterize(uv, np.arange(len(uv)).reshape(-1, 3),
                                np.concatenate([verts, normals], 1).astype(np.float32), tri, size)
    n = data[..., 3:]
    return data[..., :3], n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6), mask


def image(name, pixels, color):
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / (name + ".png")
        path.write_bytes(core.png_bytes(pixels))
        img = bpy.data.images.load(str(path))
        img.pack()
    img.name = name
    img.filepath_raw = "//" + name + ".png"
    img.colorspace_settings.name = "sRGB" if color else "Non-Color"
    return img


def material(name, base, orm=None, normal=None, roughness=.8, cutout=False, two_sided=False):
    """Core metallic-roughness material. base is an RGB(A) texture or a linear colour tuple."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = not two_sided
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = nodes["Principled BSDF"]
    shader.inputs["Roughness"].default_value = roughness

    def texture(suffix, pixels, color):
        node = nodes.new("ShaderNodeTexImage")
        node.image = image(name + "-" + suffix, pixels, color)
        return node
    if isinstance(base, tuple):
        shader.inputs["Base Color"].default_value = (*base, 1)
    else:
        node = texture("base-color", base, True)
        links.new(node.outputs["Color"], shader.inputs["Base Color"])
        if cutout:
            clip = nodes.new("ShaderNodeMath")
            clip.operation = "ROUND"
            links.new(node.outputs["Alpha"], clip.inputs[0])
            links.new(clip.outputs[0], shader.inputs["Alpha"])
    if orm is not None:
        node, split = texture("orm", orm, False), nodes.new("ShaderNodeSeparateColor")
        links.new(node.outputs["Color"], split.inputs[0])
        links.new(split.outputs["Green"], shader.inputs["Roughness"])
        links.new(split.outputs["Blue"], shader.inputs["Metallic"])
        group = bpy.data.node_groups.get("glTF Material Output")
        if group is None:
            group = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
            group.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
        holder = nodes.new("ShaderNodeGroup")
        holder.node_tree = group
        links.new(split.outputs["Red"], holder.inputs["Occlusion"])
    if normal is not None:
        node, bump = texture("normal", normal, False), nodes.new("ShaderNodeNormalMap")
        links.new(node.outputs["Color"], bump.inputs["Color"])
        links.new(bump.outputs["Normal"], shader.inputs["Normal"])
    return mat


def armature(name, bones):
    arm = bpy.data.armatures.new(name)
    rig = bpy.data.objects.new(name, arm)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for bone, (head, tail, parent) in bones.items():
        e = arm.edit_bones.new(bone)
        e.head, e.tail = AXES @ head, AXES @ tail
        e.align_roll(Vector((1, 0, 0)))
        if parent:
            e.parent = arm.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    for bone in rig.pose.bones:
        bone.rotation_mode = "QUATERNION"
    return rig


def bind(obj, rig, names, weights):
    # glTF ignores parent transforms on skinned meshes, so the mesh stays at the scene root.
    for i, name in enumerate(names):
        used = np.nonzero(weights[:, i])[0]
        group = obj.vertex_groups.new(name=name)
        for v in used:
            group.add([int(v)], float(weights[v, i]), "REPLACE")
    obj.modifiers.new("Skin", "ARMATURE").object = rig


def animate(rig, clips, contacts=None):
    """clips: name -> list of poses, one per frame. Each becomes an editable NLA action."""
    order = [b.name for b in rig.data.bones]
    rest = {b.name: b.matrix_local.copy() for b in rig.data.bones}
    parent = {b.name: b.parent.name if b.parent else None for b in rig.data.bones}
    ad = rig.animation_data_create()
    for clip, poses in clips.items():
        ad.action = None
        tracks = {n: ([], []) for n in order}
        for pose in poses:
            world = {}
            for n in order:
                r = Matrix((AXES @ pose.rot[n] @ AXES.T).tolist()) @ rest[n].to_3x3()
                world[n] = Matrix.Translation(Vector(AXES @ pose.pos[n])) @ r.to_4x4()
                up = parent[n]
                base = rest[n] if up is None else world[up] @ (rest[up].inverted() @ rest[n])
                loc, rot, _ = (base.inverted() @ world[n]).decompose()
                locs, rots = tracks[n]
                if rots and rots[-1].dot(rot) < 0:
                    rot = -rot
                locs.append(loc)
                rots.append(rot)
        for n in order:
            bone = rig.pose.bones[n]
            locs, rots = tracks[n]
            moving = max(l.length for l in locs) > 1e-5
            for f in range(len(poses)):
                bone.rotation_quaternion = rots[f]
                bone.keyframe_insert("rotation_quaternion", frame=f, group=n)
                if moving:
                    bone.location = locs[f]
                    bone.keyframe_insert("location", frame=f, group=n)
            bone.location = (0, 0, 0)
            bone.rotation_quaternion = (1, 0, 0, 0)
        action = ad.action
        action.name = clip
        if contacts and clip in contacts:
            action["arcticLeapContacts"] = contacts[clip]
        ad.action = None
        track = ad.nla_tracks.new()
        track.name = clip
        track.strips.new(clip, 0, action).name = clip
    bpy.context.scene.frame_start = 0
    bpy.context.scene.frame_end = max(len(p) for p in clips.values()) - 1
    bpy.context.scene.frame_set(0)


def save(path):
    bpy.ops.wm.save_as_mainfile(filepath=str(path), compress=False)


def export(path):
    """The pinned export profile; source_verify_worker.py applies the same rules."""
    bpy.ops.export_scene.gltf(filepath=str(path), **export_options())


def export_options():
    options = dict(export_format="GLB", export_animations=True, export_animation_mode="NLA_TRACKS",
                   export_force_sampling=True, export_frame_range=False, export_yup=True)
    if any(n.type == "NORMAL_MAP" for m in bpy.data.materials if m.use_nodes for n in m.node_tree.nodes):
        options["export_tangents"] = True
    if any("arcticLeapContacts" in a for a in bpy.data.actions):
        options["export_extras"] = True
    return options


def reexport(master, path):
    bpy.ops.wm.open_mainfile(filepath=str(master), load_ui=False, use_scripts=False)
    export(path)


def report():
    scene = bpy.context.scene
    return json.loads(json.dumps({
        "blender": bpy.app.version_string,
        "vertices": sum(len(o.data.vertices) for o in scene.objects if o.type == "MESH"),
        "triangles": sum(len(o.data.polygons) for o in scene.objects if o.type == "MESH"),
        "bones": sum(len(o.data.bones) for o in scene.objects if o.type == "ARMATURE")}))
