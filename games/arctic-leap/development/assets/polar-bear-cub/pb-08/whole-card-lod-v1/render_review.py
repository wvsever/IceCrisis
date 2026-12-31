"""Matched offline views of exact-source GLB and index-only card subsets."""
import argparse
import hashlib
import json
from pathlib import Path
import struct
import sys

HERE = Path(__file__).resolve().parent
PROJECT = next(p for p in HERE.parents if p.name == "arctic-leap")
sys.path[:0]=[str(HERE.parent/"groom-review-v1"),str(PROJECT.parents[1]/"3d-factory/producer")]
# Blender -P does not automatically add the executed script directory.
sys.path.insert(0,str(HERE))
from select_cards import require,sha


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--models",type=Path,required=True)
    p.add_argument("--out",type=Path,required=True)
    p.add_argument("--head",required=True)
    args=p.parse_args(sys.argv[sys.argv.index("--")+1:])
    import bpy
    import build_review as review
    require(bpy.app.version==(4,5,14),"Unexpected Blender version")
    selection=json.loads((args.out/"selection.json").read_text())
    original=dict(review.VIEWS)
    center,direction,scale=original["side"]
    review.VIEWS={
        "side":original["side"],
        "side-medium":(center,direction,3.3),
        "side-distant":(center,direction,6.6),
        "front":((0,.40,0),(0,-1,.03),1.65),
        "rear":((0,.40,0),(0,1,.03),1.65),
        "hindpaw":((.118,.07,-.25),(1,1,.35),.27),
    }
    reference=None
    records={}
    for name in ("full","half","quarter"):
        model=args.models/(name+".glb")
        row=selection["rows"][name]
        require(sha(model.read_bytes())==row["sha256"],"Model bytes changed")
        bpy.ops.wm.read_factory_settings(use_empty=True)
        require(bpy.ops.import_scene.gltf(filepath=str(model))=={"FINISHED"},"Import failed")
        rigs=[o for o in bpy.data.objects if o.type=="ARMATURE"]
        require(len(rigs)==1,"Expected one imported rig")
        fur=bpy.data.objects.get("Bear fur cards")
        require(fur is not None and fur.type=="MESH" and
                len(fur.data.polygons)==row["triangles"] and
                all(len(poly.vertices)==3 for poly in fur.data.polygons),
                "Imported guard triangle count mismatch")
        folder=args.out/name
        folder.mkdir()
        review.MODES=("cards-on","cards-off") if name=="full" else ("cards-on",)
        cameras,lights=review.render(folder,rigs[0],fur)
        config={"cameras":cameras,"lights":lights}
        if reference is None:
            reference=config
        require(config==reference,"Unmatched review configuration")
        files={}
        for view in review.VIEWS:
            for mode in review.MODES:
                image=folder/f"{view}-{mode}.png"
                raw=image.read_bytes()
                require(raw[:8]==b"\x89PNG\r\n\x1a\n" and
                        struct.unpack(">II",raw[16:24])==(512,512),"Invalid render")
                files[image.name]={"bytes":len(raw),"sha256":sha(raw)}
        require(set(files)=={x.name for x in folder.iterdir()},"Unexpected images")
        records[name]={"modelSha256":row["sha256"],"guardTriangles":row["triangles"],
                       "images":files}
    (args.out/"visual-review.json").write_text(json.dumps({
        "head":args.head,"selectionSha256":sha((args.out/"selection.json").read_bytes()),
        "rendererSha256":sha(Path(review.__file__).read_bytes()),
        "kind":"offline imported-GLB rest review, no runtime shells",
        "resolution":[512,512],"configuration":reference,"variants":records,
        "runtimeAcceptance":False,"artisticAcceptance":False},indent=2)+"\n")


if __name__=="__main__":
    main()
