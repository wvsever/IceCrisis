"""Matched read-only cranial contour comparison on immutable registered Frost."""
import argparse
import json
from pathlib import Path
import subprocess
import sys

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE),str(HERE.parent/"full-head-review-v1"),
                str(HERE.parent/"cheek-throat-v1")]
import render_head as witness
from cheek_profile import audit
from crown_profile import displacement, crown_sections
import numpy as np

STAGE = "51af657afaad8ab5760dc554696909d59b331854398c84f97a3f0104eb1f588d"
ASSET = "85fbc1f35e56e37f0d66c3d038bb704060a5ba006553969b3e73b5092f40619f"
SOURCE_COMMIT = "636e2168cd38ab215b4174bbeadc12f6d318fea4"
MASTER_SHA = "470f1158fc6d375af50756197567a4a06c84b2b9b2dcb9d93980d9b78d47557e"
GLB_SHA = "c74c44f436088cd3c6719153b7c65e1b439c453170a4c6a274091a4359ec6711"
ASSEMBLY_SHA = "ad4226de27412acf2cd396648f3e1264b9a477547c145e2b12de7968b5289284"
AXES = np.array([[1.,0.,0.],[0.,0.,-1.],[0.,1.,0.]])
REPO = witness.REPO
INTEGRATION = HERE.parents[1]/"integration"


def git(*args):
    return subprocess.check_output(["git","-C",str(REPO),*args],text=True).strip()


def verify_inputs():
    require,sha = witness.require,witness.sha
    stage_file = INTEGRATION/STAGE/"stage.json"
    stage = json.loads(stage_file.read_text())
    require(stage["revision"]==STAGE and stage["stage"]=="DEV"
            and stage["id"]=="polar-bear-cub","Wrong immutable stage record")
    master,glb,assembly = [INTEGRATION/ASSET/name for name in
                           ("master.blend","model.glb","assembly.json")]
    for path, digest in ((master,MASTER_SHA),(glb,GLB_SHA),(assembly,ASSEMBLY_SHA)):
        require(path.is_file() and not path.is_symlink() and sha(path)==digest,
                "Registered source byte mismatch: "+path.name)
        rel = str(path.relative_to(REPO))
        require(git("rev-parse",SOURCE_COMMIT+":"+rel)==git("rev-parse","HEAD:"+rel),
                "Registered Git blob differs: "+rel)
    for role,path,digest in (("source",master,MASTER_SHA),("runtime",glb,GLB_SHA)):
        require(stage[role]=={"commit":SOURCE_COMMIT,"path":str(path.relative_to(REPO)),
                               "sha256":digest},"Stage binding mismatch: "+role)
    require(any(d=={"commit":SOURCE_COMMIT,"path":str(assembly.relative_to(REPO)),
                    "sha256":ASSEMBLY_SHA} for d in stage["dependencies"]),
            "Missing registered assembly binding")
    return master,glb,assembly,sha(stage_file)


def sculpt(body,strength):
    from mathutils import Vector
    mesh=body.data
    world=body.matrix_world.copy()
    inverse=world.inverted()
    points=np.array([tuple(world@v.co) for v in mesh.vertices])@AXES
    mesh.calc_loop_triangles()
    faces=np.array([tuple(t.vertices) for t in mesh.loop_triangles],dtype=np.int64)
    delta=displacement(points,strength)
    metrics=audit(points,faces,delta)
    changed=np.any(delta!=0,axis=1)
    witness.require(bool(changed.any())==bool(strength),"Missing crown intervention")
    for i in np.flatnonzero(changed):
        mesh.vertices[int(i)].co=inverse@Vector((points[i]+delta[i])@AXES.T)
    if changed.any():
        mesh.update()
    actual=np.array([tuple(world@v.co) for v in mesh.vertices])@AXES
    witness.require(np.array_equal(actual[~changed],points[~changed]),"Protected vertices moved")
    witness.require(np.max(np.abs(actual[changed]-(points+delta)[changed]),initial=0.)<1e-6,
                    "Unexpected mesh write error")
    witness.require(np.max(np.abs((actual-points)[:,[0,2]]),initial=0.)<1e-6,
                    "Non-dorsal displacement")
    metrics["actual"]=audit(points,faces,actual-points)
    metrics["baselineCrown"]=crown_sections(points)
    metrics["actualCrown"]=crown_sections(actual)
    return metrics


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expected-head",required=True)
    parser.add_argument("--out",type=Path,required=True)
    args=parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    require,sha=witness.require,witness.sha
    require(git("rev-parse","HEAD")==args.expected_head and not git("status","--porcelain"),
            "Require exact clean checkout")
    master,glb,assembly,stage_sha=verify_inputs()
    sys.path.insert(0,str(witness.GROOM))
    import bpy
    import build_review as review
    require(tuple(bpy.app.version)==(4,5,14),"Unexpected Blender version")
    old=json.loads(assembly.read_text())
    require(old["head"]=="5fed6fa04f7a75893c827d785e270477f853a407","Unexpected assembly head")
    renderer=Path(review.__file__).resolve()
    expected=next(row["sha256"] for row in old["visualReview"]["renderInputs"]
                  if row["path"].endswith("/groom-review-v1/build_review.py"))
    require(sha(renderer)==expected,"Original renderer changed")
    out=args.out.resolve()
    require(not out.is_relative_to(REPO),"Use external output")
    out.mkdir(parents=True,exist_ok=False)
    cases,config={},None
    modes=("cards-off","clay")
    for case,strength in (("baseline",0.),("crown",1.)):
        require(bpy.ops.wm.open_mainfile(filepath=str(master),load_ui=False)=={"FINISHED"},
                "Master reload failed")
        body=bpy.data.objects["Bear body"]
        rig=bpy.data.objects["Bear rig"]
        fur=bpy.data.objects["Bear fur cards"]
        rig.data.pose_position="REST"
        bpy.context.view_layer.update()
        metrics=sculpt(body,strength)
        review.VIEWS=dict(witness.VIEWS)
        review.MODES,review.RESOLUTION=modes,witness.RESOLUTION
        folder=out/case
        folder.mkdir()
        cameras,lights=review.render(folder,rig,fur)
        if config is None:
            config=(cameras,lights)
        else:
            witness.match_camera_light(config,(cameras,lights))
        cases[case]={"strength":strength,"mesh":metrics,"images":witness.inventory(folder,modes)}
    require(verify_inputs()==(master,glb,assembly,stage_sha),"Registered inputs changed")
    (out/"diagnostics.json").write_text(json.dumps({
        "head":args.expected_head,"stage":"DEV","stageRevision":STAGE,"stageSha256":stage_sha,
        "assetRevision":ASSET,"sourceCommit":SOURCE_COMMIT,"masterSha256":MASTER_SHA,
        "glbSha256":GLB_SHA,"assemblySha256":ASSEMBLY_SHA,"rendererSha256":expected,
        "profileSha256":sha(HERE/"crown_profile.py"),"builderSha256":sha(Path(__file__)),
        "cameraContractSha256":sha(Path(witness.__file__)),
        "blender":bpy.app.version_string,"resolution":[witness.RESOLUTION]*2,
        "cameras":config[0],"lights":config[1],"cases":cases,
        "classification":"offline rest-only registered master comparison",
        "groomRebound":False,"posedQualification":False,"runtimeAcceptance":False,
        "artisticAcceptance":False,
    },indent=2,allow_nan=False)+"\n")


if __name__=="__main__":
    main()
