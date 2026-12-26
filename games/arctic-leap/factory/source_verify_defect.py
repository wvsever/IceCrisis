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
else:
    raise RuntimeError("Unknown synthetic fixture variant")
bpy.ops.wm.save_as_mainfile(filepath=target, compress=False)
if mode == "packed":
    bpy.ops.export_scene.gltf(filepath=str(Path(target).with_suffix(".glb")), export_format="GLB",
        export_animations=True, export_animation_mode="NLA_TRACKS",
        export_force_sampling=True, export_frame_range=False, export_yup=True)
