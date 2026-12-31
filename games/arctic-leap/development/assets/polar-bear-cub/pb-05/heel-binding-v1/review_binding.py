"""Experiment on in-memory heel-pad weights in the original Frost master."""
import sys
from pathlib import Path
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path[:0]=[str(HERE),str(HERE.parent/"frost-attachment-v1")]
from heel_binding import interpolate
import audit_attachments as audit


def rebind(obj, source, components, indices, paw_data):
    # All nearest-face searches use only the correct paw's non-pad skin.
    before=audit.coords(obj.data).astype(float)
    names=[g.name for g in obj.vertex_groups]
    weights=np.zeros((len(before),len(names)))
    for v in obj.data.vertices:
        for g in v.groups:
            weights[v.index,g.group]=g.weight
    proposals={}
    receipts=[]
    for k,side in ((24,"L"),(25,"R")):
        ids,rim=components[k]
        if len(ids)!=71 or len(rim)!=14 or np.sign(source[ids,0].mean())!=(1 if side=="L" else -1):
            raise ValueError("Unexpected heel component identity")
        mapped=indices[ids]
        if np.any(mapped<0):
            raise ValueError("Complete heel correspondence required")
        faces=paw_data["hind."+side]["faces"]
        bvh=BVHTree.FromPolygons(before.tolist(),faces.tolist(),all_triangles=True)
        allowed={n+"."+side for n in ("thigh","shin","foot","toes")}
        for i in mapped:
            near,_,face_index,distance=bvh.find_nearest(Vector(before[i]))
            if near is None or distance is None or face_index is None:
                raise ValueError("Missing local heel support")
            face=faces[face_index]
            result=interpolate(tuple(near),before[face],weights[face])
            if any(names[j] not in allowed for j in np.flatnonzero(result>0)):
                raise ValueError("Nonlocal heel influence")
            proposals[int(i)]=result
        receipts.append({"pad":k,"paw":"hind."+side,"vertices":len(mapped),
                         "maximumWeightL1Change":float(max(np.abs(proposals[int(i)]-weights[i]).sum()
                                                           for i in mapped))})
    if len(proposals)!=142:
        raise ValueError("Unexpected heel write set")
    # Do not mutate until all proposals are valid.
    for i,w in proposals.items():
        for j in np.flatnonzero(weights[i]):
            obj.vertex_groups[int(j)].remove([i])
        for j in np.flatnonzero(w):
            obj.vertex_groups[int(j)].add([i],float(w[j]),"REPLACE")
    after=np.zeros_like(weights)
    for v in obj.data.vertices:
        for g in v.groups:
            after[v.index,g.group]=g.weight
    untouched=np.ones(len(before),bool)
    untouched[list(proposals)]=False
    if not np.array_equal(after[untouched],weights[untouched]):
        raise ValueError("Unrelated weights changed")
    for i,w in proposals.items():
        if not np.allclose(after[i],w,rtol=0,atol=1e-7):
            raise ValueError("Heel weight readback mismatch")
    if not np.array_equal(audit.coords(obj.data),before):
        raise ValueError("Rest coordinates changed")
    return {"kind":"closest-triangle-barycentric-weights", "components":receipts,
            "changedVertices":int(np.count_nonzero(np.any(after!=weights,axis=1))),
            "restCoordinatesUnchanged":True,"unrelatedWeightsUnchanged":True,
            "savedMaster":False}


if __name__=="__main__":
    audit.main(rebind=rebind)
