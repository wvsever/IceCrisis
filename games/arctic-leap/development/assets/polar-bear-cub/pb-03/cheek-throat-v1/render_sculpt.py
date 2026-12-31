"""Matched offline cheek/throat sculpt controls on exact original master."""
import argparse
import json
from pathlib import Path
import subprocess
import sys

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "full-head-review-v1"))
# Blender -P does not automatically add this script directory to sys.path.
sys.path.insert(0, str(HERE))
import render_head as witness
from cheek_profile import displacement, audit, author
import numpy as np


def sculpt(body, strength):
    mesh = body.data
    # Rest local -> Blender world -> exported XYZ (Y up, +Z forward).
    world = body.matrix_world.copy()
    inv = world.inverted()
    from mathutils import Vector
    to_export = np.array([[1.,0.,0.],[0.,0.,-1.],[0.,1.,0.]])
    points = np.array([tuple(world @ v.co) for v in mesh.vertices]) @ to_export
    mesh.calc_loop_triangles()
    faces = np.array([tuple(t.vertices) for t in mesh.loop_triangles], dtype=np.int64)
    delta = displacement(points, strength)
    result = audit(points, faces, delta)
    changed = np.any(delta != 0, axis=1)
    witness.require(bool(changed.any()) == bool(strength), "Missing intervention or changed baseline")
    if strength:
        # Keep identical vertex IDs, faces, UVs and vertex groups; no save.
        for i in np.flatnonzero(changed):
            mesh.vertices[int(i)].co = inv @ Vector((points[i]+delta[i]) @ to_export.T)
        mesh.update()
    actual = np.array([tuple(world @ v.co) for v in mesh.vertices]) @ to_export
    witness.require(np.max(np.abs(actual[changed]-(points+delta)[changed]), initial=0.) < 1e-6,
                    "Unexpected mesh write error")
    witness.require(np.array_equal(actual[~changed], points[~changed]), "Protected vertices moved")
    result["actual"] = audit(points, faces, actual-points)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expected-head", required=True)
    parser.add_argument("--artifact", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    require, sha = witness.require, witness.sha
    repo = witness.REPO
    require(subprocess.check_output(["git","-C",str(repo),"rev-parse","HEAD"],text=True).strip()==args.expected_head
            and not subprocess.check_output(["git","-C",str(repo),"status","--porcelain"],text=True).strip(),
            "Exact clean checkout required")
    sys.path.insert(0, str(witness.GROOM))
    import bpy
    import build_review as review
    require(tuple(bpy.app.version)==(4,5,14), "Unexpected Blender version")
    root = args.artifact.resolve() / "guard"
    master, glb = root / witness.REVISION / "master.blend", root / witness.REVISION / "model.glb"
    report = root / "assembly.json"
    def source_ok():
        return (sha(master)==witness.MASTER_SHA and sha(glb)==witness.GLB_SHA
                and sha(report)==witness.ASSEMBLY_SHA)
    require(source_ok(), "Original artifact identity mismatch")
    assembly = json.loads(report.read_text())
    require(assembly["head"]==witness.HEAD, "Unexpected source head")
    renderer = Path(review.__file__).resolve()
    expected = next(row["sha256"] for row in assembly["visualReview"]["renderInputs"]
                    if row["path"].endswith("/groom-review-v1/build_review.py"))
    require(sha(renderer)==expected, "Renderer changed")
    out = args.out.resolve()
    require(not out.is_relative_to(repo), "Use external output")
    out.mkdir(parents=True, exist_ok=False)
    cases, config = {}, None
    modes = ("cards-off", "clay")
    for case, strength in (("baseline",0.),("half",.5),("full",1.)):
        require(bpy.ops.wm.open_mainfile(filepath=str(master),load_ui=False)=={"FINISHED"}, "Master reload failed")
        body = bpy.data.objects["Bear body"]
        rig = bpy.data.objects["Bear rig"]
        fur = bpy.data.objects["Bear fur cards"]
        rig.data.pose_position = "REST"
        bpy.context.view_layer.update()
        metrics = sculpt(body,strength)
        review.VIEWS = dict(witness.VIEWS)
        review.MODES, review.RESOLUTION = modes, witness.RESOLUTION
        folder = out / case
        folder.mkdir()
        cameras, lights = review.render(folder,rig,fur)
        if config is None:
            config = (cameras,lights)
        else:
            witness.match_camera_light(config,(cameras,lights))
        cases[case] = {"strength":strength,"mesh":metrics,"images":witness.inventory(folder,modes)}
    require(source_ok(), "Original bytes changed")
    (out/"diagnostics.json").write_text(json.dumps({
        "head":args.expected_head,"sourceHead":witness.HEAD,"sourceRevision":witness.REVISION,
        "sourceRun":52829994658,"sourceArtifact":18275630267,"masterSha256":witness.MASTER_SHA,
        "glbSha256":witness.GLB_SHA,"assemblySha256":witness.ASSEMBLY_SHA,"rendererSha256":expected,
        "profileSha256":sha(HERE/"cheek_profile.py"),"builderSha256":sha(Path(__file__)),
        "cameraContractSha256":sha(Path(witness.__file__)),"blender":bpy.app.version_string,
        "cameras":config[0],"lights":config[1],"resolution":[witness.RESOLUTION]*2,"cases":cases,
        "classification":"offline rest-only skin deformation experiment",
        "groomRebound":False,"posedQualification":False,"runtimeAcceptance":False,"artisticAcceptance":False,
    },indent=2,allow_nan=False)+"\n")


if __name__=="__main__":
    main()
