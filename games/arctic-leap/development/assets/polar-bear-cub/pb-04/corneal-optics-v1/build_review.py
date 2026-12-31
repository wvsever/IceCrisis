"""Generate original DEV optical evidence outside the checkout with Blender 4.5.14."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys

import bpy
import numpy as np
from mathutils import Vector

HERE = Path(__file__).resolve().parent
PROJECT = next(p for p in HERE.parents if p.name == "arctic-leap")
REPO = PROJECT.parents[1]
sys.path[:0] = [str(HERE), str(PROJECT.parents[1] / "3d-factory" / "producer")]
import bear_face
import bear_rig
import optics


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def mesh(name, v, t, uv, mat):
    data = bpy.data.meshes.new(name)
    data.from_pydata(v.tolist(), [], t.tolist())
    data.update()
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    data.materials.append(mat)
    if uv is not None:
        layer = data.uv_layers.new(name="Iris UV")
        for loop in data.loops:
            layer.data[loop.index].uv = uv[loop.vertex_index]
    for poly in data.polygons:
        poly.use_smooth = True
    return obj


def iris_material(name, image, roughness, coat):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    bsdf = nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Coat Weight"].default_value = coat
    bsdf.inputs["Coat Roughness"].default_value = .10
    bsdf.inputs["IOR"].default_value = 1.38
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = image
    mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def place(v, side):
    frame = np.column_stack((bear_face.OUT, bear_face.UP, bear_face.GAZE))
    return bear_rig.reach((v @ frame.T + bear_rig.EYE)*[side,1,1])


def aim(obj,target):
    obj.rotation_euler = (Vector(target)-obj.location).to_track_quat("-Z","Y").to_euler()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out",required=True,type=Path)
    parser.add_argument("--revision",required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else [])
    head = subprocess.check_output(["git","-C",str(REPO),"rev-parse","HEAD"],text=True).strip()
    if args.revision != head or subprocess.check_output(
        ["git","-C",str(REPO),"status","--porcelain","--untracked-files=no"],text=True).strip():
        parser.error("require matching exact revision and clean tracked checkout")
    if bpy.app.version[:3] != (4,5,14):
        parser.error("require Blender 4.5.14")
    if abs(bear_rig.EYE_R-optics.EYE_R)>1e-10:
        parser.error("eye attachment radius changed; requalify component")
    out = args.out.resolve()
    if out == REPO or REPO in out.parents:
        parser.error("output must be outside repository")
    out.mkdir(parents=True,exist_ok=False)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    pixels = bear_face.eye_texture()
    size = pixels.shape[0]
    image = bpy.data.images.new("Original procedural iris",width=size,height=size,alpha=True)
    image.colorspace_settings.name = "sRGB"
    rgba = np.concatenate((pixels[::-1]/255.,np.ones((size,size,1))),axis=2)
    image.pixels.foreach_set(rgba.astype(np.float32).ravel())
    image.pack()
    base_mat = iris_material("Opaque baseline approximation",image,.28,.65)
    inner_mat = iris_material("Recessed iris",image,.48,0)
    glass = bpy.data.materials.new("Cornea: isolated glass approximation")
    glass.use_nodes = True
    nodes = glass.node_tree.nodes
    nodes.clear()
    shader = nodes.new("ShaderNodeBsdfGlass")
    shader.inputs["IOR"].default_value = optics.CORNEAL_IOR
    shader.inputs["Roughness"].default_value = .04
    output = nodes.new("ShaderNodeOutputMaterial")
    glass.node_tree.links.new(shader.outputs[0],output.inputs["Surface"])
    outer, ot, uv = optics.cap(optics.outer_radius,np.radians(112))
    inner, it, iuv = optics.cap(lambda _:optics.IRIS_R,np.radians(112))
    shell, st = optics.corneal_shell()
    baseline, candidate = [], []
    for side in (-1,1):
        orient = lambda t: t if side>0 else t[:,::-1]
        baseline.append(mesh(f"Opaque baseline {side}",place(outer,side),orient(ot),uv,base_mat))
        candidate.append(mesh(f"Recessed iris {side}",place(inner,side),orient(it),iuv,inner_mat))
        candidate.append(mesh(f"Corneal shell {side}",place(shell,side),orient(st),None,glass))
    for obj in baseline:
        obj.hide_render = True
        obj.hide_set(True)
    for obj in candidate:
        obj["intended_joint"] = "head"
    bpy.ops.wm.save_as_mainfile(filepath=str(out/"layered-eye.blend"),compress=False)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 48
    scene.render.resolution_x = 900
    scene.render.resolution_y = 900
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.world = bpy.data.worlds.new("Review world")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (.20,.20,.20,1)
    bg.inputs[1].default_value = .35
    camera = bpy.data.objects.new("Camera",bpy.data.cameras.new("Camera"))
    bpy.context.collection.objects.link(camera)
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = .038
    scene.camera = camera
    lamp = bpy.data.objects.new("Key",bpy.data.lights.new("Key","AREA"))
    bpy.context.collection.objects.link(lamp)
    lamp.data.size = .06
    target = bear_rig.reach(bear_rig.EYE)
    samples = []
    for view, angle in (("axial",0.),("oblique",.55)):
        d = np.cos(angle)*bear_face.GAZE+np.sin(angle)*bear_face.OUT
        camera.location = Vector(target)+Vector(d)*.15
        aim(camera,target)
        for lighting, offset, energy, ambient in (("neutral",(.04,.08,.08),2.,.35),
                                                   ("low-key",(-.06,.04,.05),.18,.05)):
            lamp.location = Vector(target)+Vector(offset)
            lamp.data.energy = energy
            bg.inputs[1].default_value = ambient
            aim(lamp,target)
            for name in ("opaque","layered"):
                for obj in baseline:
                    obj.hide_render = name!="opaque"
                for obj in candidate:
                    obj.hide_render = name!="layered"
                scene.render.filepath = str(out/f"{view}-{lighting}-{name}.png")
                bpy.ops.render.render(write_still=True)
    for degrees in (0,15,30,45,60,75):
        angle = np.radians(degrees)
        ray = [np.sin(angle),0,-np.cos(angle)]
        hit = optics.trace_iris(0,0,ray)
        samples.append(dict(incident_degrees=degrees,hit=None if hit is None else
                            {k:v.tolist() if isinstance(v,np.ndarray) else v for k,v in hit.items()}))
    report = dict(revision=head,blender=bpy.app.version_string,
                  component_sha256=sha(HERE/"optics.py"),
                  master_sha256=sha(out/"layered-eye.blend"),
                  shell_triangles_per_eye=len(st),iris_triangles_per_eye=len(it),
                  evidence_type="isolated unrigged glass-shell approximation; numerical two-interface reference separate",
                  samples=samples,renders={p.name:sha(p) for p in sorted(out.glob("*.png"))})
    if len(report["renders"])!=8:
        raise RuntimeError("incomplete matched review set")
    (out/"report.json").write_text(json.dumps(report,indent=2)+"\n")


if __name__ == "__main__":
    main()
