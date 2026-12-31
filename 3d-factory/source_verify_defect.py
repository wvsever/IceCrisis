"""Trusted synthetic defect creator only, never production artwork."""
from pathlib import Path
import sys
import bpy
args = sys.argv[sys.argv.index("--") + 1:]
source, target, mode = args
bpy.ops.wm.open_mainfile(filepath=source, load_ui=False, use_scripts=False)
if mode == "text":
    text = bpy.data.texts.new("synthetic-refused-script")
    text.write("raise RuntimeError('This text must never execute')")
    text.use_fake_user = True
elif mode in {"external-image", "packed"}:
    p = Path(target).with_suffix(".png")
    image = bpy.data.images.new("Synthetic texture", width=2, height=2, alpha=False)
    image.pixels[:] = [.2,.4,.7,1,.6,.7,.8,1,.9,.8,.2,1,.2,.3,.4,1]
    image.filepath_raw = str(p)
    image.file_format = "PNG"
    image.save()
    bpy.data.images.remove(image)
    image = bpy.data.images.load(str(p), check_existing=False)
    image.use_fake_user = True
    if mode == "packed":
        image.pack()
        mesh = next(o for o in bpy.context.scene.objects if o.type == "MESH")
        # Also exercise a real normalized two-bone blend on one vertex.
        for group in mesh.vertex_groups:
            group.remove([0])
            group.add([0], 0.5, "REPLACE")
        mat = mesh.data.materials[0]
        mat.use_nodes = True
        node = mat.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = image
        mat.node_tree.links.new(node.outputs["Color"], mat.node_tree.nodes.get("Principled BSDF").inputs["Base Color"])
elif mode == "weight":
    mesh = next(o for o in bpy.context.scene.objects if o.type == "MESH")
    for group in mesh.vertex_groups:
        group.remove([0])
elif mode == "clip":
    rig = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
    rig.animation_data.nla_tracks[0].name = "synthetic-wrong-clip-name"
elif mode == "unweighted-bone":
    rig = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bone = rig.data.edit_bones.new("synthetic_auxiliary")
    bone.head = (.12,0,.1)
    bone.tail = (.12,0,.2)
    bone.parent = rig.data.edit_bones["root"]
    bone.use_connect = False
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.update()
elif mode == "multi-mesh":
    mesh = next(o for o in bpy.context.scene.objects if o.type == "MESH")
    second = mesh.copy()
    second.data = mesh.data.copy()
    second.name = "Synthetic secondary skinned mesh"
    bpy.context.scene.collection.objects.link(second)
    # Distinct geometry and a different normalized influence assignment.
    # Both objects have vertex indices 0..7, so index-only matching is invalid.
    for vertex in second.data.vertices:
        vertex.co *= .35
    indices = [v.index for v in second.data.vertices]
    for group in second.vertex_groups:
        group.remove(indices)
    second.vertex_groups["tip"].add(indices,1,"REPLACE")
    second.data.update()
    bpy.context.view_layer.update()
elif mode == "root-motion":
    rig = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
    root = rig.pose.bones["root"]
    root.rotation_mode = "XYZ"
    strip = rig.animation_data.nla_tracks[0].strips[0]
    for layer in strip.action.layers:
        for action_strip in layer.strips:
            for bag in action_strip.channelbags:
                if bag.slot_handle == strip.action_slot.handle:
                    for curve in list(bag.fcurves):
                        curve.data_path = root.path_from_id("rotation_euler")
                    curve = bag.fcurves.new(data_path=root.path_from_id("location"), index=0)
                    for frame,value in ((1,0.),(13,.06),(25,.12)):
                        curve.keyframe_points.insert(frame,value)
                    curve.update()
    bpy.context.scene.frame_set(1)
elif mode in {"unweighted-clip", "ancestor-clip", "inactive-armature", "rotation-mode-clip"}:
    rig = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
    mesh = next(o for o in bpy.context.scene.objects if o.type == "MESH")
    if mode == "inactive-armature":
        next(m for m in mesh.modifiers if m.type == "ARMATURE").show_viewport = False
    elif mode == "rotation-mode-clip":
        rig.pose.bones["tip"].rotation_mode = "QUATERNION"
    else:
        indices = [v.index for v in mesh.data.vertices]
        for group in mesh.vertex_groups:
            group.remove(indices)
        # Keep every vertex normalized, but remove all direct weights from
        # the animated tip (negative) or root (positive ancestor case).
        mesh.vertex_groups["root" if mode == "unweighted-clip" else "tip"].add(indices, 1, "REPLACE")
        if mode == "ancestor-clip":
            rig.pose.bones["root"].rotation_mode = "XYZ"
            strip = rig.animation_data.nla_tracks[0].strips[0]
            for layer in strip.action.layers:
                for action_strip in layer.strips:
                    for bag in action_strip.channelbags:
                        if bag.slot_handle == strip.action_slot.handle:
                            for curve in bag.fcurves:
                                curve.data_path = rig.pose.bones["root"].path_from_id("rotation_euler")
elif mode in {"constrained-clip", "shape-key-masks-static-rig"}:
    # Every action still has varying, bound and positively weighted channels;
    # the evaluated rig cannot rotate the tip.
    rig = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
    limit = rig.pose.bones["tip"].constraints.new("LIMIT_ROTATION")
    limit.owner_space = "LOCAL"
    limit.use_limit_x = limit.use_limit_y = limit.use_limit_z = True
    limit.min_x = limit.max_x = limit.min_y = limit.max_y = limit.min_z = limit.max_z = 0
    if mode == "shape-key-masks-static-rig":
        # The mesh moves at the very same times as the skeletal clips, but
        # only because of a shape key. The neutralized rig must not get credit.
        mesh = next(o for o in bpy.context.scene.objects if o.type == "MESH")
        mesh.shape_key_add(name="Basis")
        shape = mesh.shape_key_add(name="Synthetic independent deformation")
        shape.data[0].co.x += .2
        for frame, value in ((1, 0), (13, 1), (25, 0)):
            shape.value = value
            shape.keyframe_insert(data_path="value", frame=frame)
        bpy.context.scene.frame_set(1)
elif mode in {"duplicated-vertices", "reordered-vertices", "stable-modifier"}:
    mesh = next(o for o in bpy.context.scene.objects if o.type == "MESH")
    if mode == "duplicated-vertices":
        modifier = mesh.modifiers.new("Synthetic repeated authored IDs", "ARRAY")
        modifier.count = 2
    elif mode == "stable-modifier":
        modifier = mesh.modifiers.new("Synthetic topology-preserving smooth", "SMOOTH")
        modifier.factor = .1
        modifier.iterations = 1
    else:
        # Sort the points by negative original index. The geometry and
        # vertex count are unchanged, but vertex ordering is reversed.
        group = bpy.data.node_groups.new("Synthetic vertex order reversal", "GeometryNodeTree")
        group.interface.new_socket(name="Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
        group.interface.new_socket(name="Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
        inp = group.nodes.new("NodeGroupInput")
        out = group.nodes.new("NodeGroupOutput")
        index = group.nodes.new("GeometryNodeInputIndex")
        negative = group.nodes.new("ShaderNodeMath")
        negative.operation = "MULTIPLY"
        negative.inputs[1].default_value = -1
        sort = group.nodes.new("GeometryNodeSortElements")
        sort.domain = "POINT"
        group.links.new(inp.outputs["Geometry"], sort.inputs["Geometry"])
        group.links.new(index.outputs["Index"], negative.inputs[0])
        group.links.new(negative.outputs[0], sort.inputs["Sort Weight"])
        group.links.new(sort.outputs["Geometry"], out.inputs["Geometry"])
        modifier = mesh.modifiers.new("Synthetic equal-count reorder", "NODES")
        modifier.node_group = group
elif mode in {"material-revision", "binding-revision", "singular-binding", "position-revision"}:
    mesh = next(o for o in bpy.context.scene.objects if o.type == "MESH")
    if mode == "material-revision":
        mesh.data.materials[0].diffuse_color = (.3, .4, .5, 1)
    elif mode == "binding-revision":
        mesh.location.x += .01
    elif mode == "singular-binding":
        mesh.scale.x = 0
    else:
        mesh.data.vertices[0].co.x += .01
    bpy.context.view_layer.update()
elif mode in {"rest-revision", "hierarchy-revision"}:
    rig = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    tip = rig.data.edit_bones["tip"]
    if mode == "rest-revision":
        tip.tail.x += .05
    else:
        tip.use_connect = False
        tip.parent = None
    bpy.ops.object.mode_set(mode="OBJECT")
elif mode in {"static-clip", "object-only-clip", "muted-clip"}:
    rig = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
    track = rig.animation_data.nla_tracks[0]
    strip = track.strips[0]
    if mode == "muted-clip":
        track.mute = True
    else:
        curves = [curve for layer in strip.action.layers for action_strip in layer.strips
                  for bag in action_strip.channelbags
                  if bag.slot_handle == strip.action_slot.handle for curve in bag.fcurves]
        if not curves:
            raise RuntimeError("Fixture action slot lacks curves")
        for curve in curves:
            if mode == "object-only-clip":
                curve.data_path = "location"
            else:
                value = curve.keyframe_points[0].co.y
                for point in curve.keyframe_points:
                    point.co.y = value
                    point.handle_left.y = value
                    point.handle_right.y = value
                curve.update()
else:
    raise RuntimeError("Unknown synthetic fixture variant")
bpy.ops.wm.save_as_mainfile(filepath=target, compress=False)
if mode in {"packed", "ancestor-clip", "unweighted-bone", "multi-mesh", "root-motion", "stable-modifier", "rest-revision", "hierarchy-revision",
            "material-revision", "binding-revision", "position-revision"}:
    bpy.ops.export_scene.gltf(filepath=str(Path(target).with_suffix(".glb")), export_format="GLB",
        export_animations=True, export_animation_mode="NLA_TRACKS",
        export_force_sampling=True, export_frame_range=False, export_yup=True)
