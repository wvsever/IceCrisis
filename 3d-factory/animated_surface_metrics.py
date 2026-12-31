"""Bounded evaluated corner normals and recomputed active-UV tangents."""
import math
import resource
import time
import numpy as np

MAX_CORNERS_POSE = 120000
MAX_CORNER_SAMPLES = 2000000
EPS = 1e-10


def budget():
    return {"cornerSamplesRemaining": MAX_CORNER_SAMPLES}


def basis_metrics(normals, faces, tangents=None, signs=None):
    n = len(normals)
    if not n or normals.shape != (n,3) or faces.shape != normals.shape:
        raise ValueError("invalid corner arrays")
    if not np.isfinite(normals).all() or not np.isfinite(faces).all():
        raise ValueError("nonfinite evaluated normal")
    nl = np.linalg.norm(normals,axis=1)
    fl = np.linalg.norm(faces,axis=1)
    valid = (nl>EPS) & (fl>EPS)
    dots = np.zeros(n)
    dots[valid] = np.einsum("ij,ij->i",normals[valid],faces[valid])/(nl[valid]*fl[valid])
    error = np.abs(nl-1)
    report = {"cornerCount":n,"zeroNormalCorners":int((nl<=EPS).sum()),
              "zeroFaceNormalCorners":int((fl<=EPS).sum()),
              "opposingFaceNormalCorners":int((valid & (dots<0)).sum()),
              "maxNormalUnitLengthError":float(error.max()),"maxNormalErrorCorner":int(error.argmax()),
              "minCornerFaceNormalDot":float(dots[valid].min()) if valid.any() else None,
              "minCornerFaceNormalDotCorner":int(np.argmin(np.where(valid,dots,np.inf))) if valid.any() else None,
              "tangentStatus":"unmeasured-no-active-uv-or-recalculation-failed"}
    if tangents is not None:
        if tangents.shape != normals.shape or signs.shape != (n,):
            raise ValueError("invalid tangent arrays")
        if not np.isfinite(tangents).all() or not np.isfinite(signs).all():
            raise ValueError("nonfinite recomputed tangent")
        lengths=np.linalg.norm(tangents,axis=1)
        error=np.abs(lengths-1)
        good=(nl>EPS)&(lengths>EPS)
        dot=np.zeros(n)
        dot[good]=np.abs(np.einsum("ij,ij->i",normals[good],tangents[good])/(nl[good]*lengths[good]))
        report.update(tangentStatus="measured-recomputed-active-uv",
                      zeroTangentCorners=int((lengths<=EPS).sum()),
                      maxTangentUnitLengthError=float(error.max()),maxTangentErrorCorner=int(error.argmax()),
                      maxAbsNormalTangentDot=float(dot[good].max()) if good.any() else None,
                      maxAbsNormalTangentDotCorner=int(np.argmax(np.where(good,dot,-np.inf))) if good.any() else None,
                      invalidBitangentSignCorners=int((np.abs(np.abs(signs)-1)>1e-6).sum()))
    return report


def angular_difference(a,b):
    if a.shape!=b.shape or not len(a) or not ((np.linalg.norm(a,axis=1)>EPS)&(np.linalg.norm(b,axis=1)>EPS)).all():
        return None
    angle=np.arctan2(np.linalg.norm(np.cross(a,b),axis=1),np.einsum("ij,ij->i",a,b))
    i=int(angle.argmax())
    return float(angle[i]),i


class SurfaceMotion:
    def __init__(self,count):
        self.count=count
        self.observed=0
        self.first=self.previous=None
        self.reason=None
        self.max_step=None
        self.step_witness=None

    def observe(self,snapshots,t):
        if self.reason:
            return
        if not snapshots:
            self.reason="incomplete-or-unmeasured-pose"
        elif self.first is None:
            self.first=snapshots
        elif len(snapshots)!=len(self.previous):
            self.reason="corner-correspondence-changed"
        else:
            for (name,ids,polys,normals),(old_name,old_ids,old_polys,old_normals) in zip(snapshots,self.previous):
                if name!=old_name or not np.array_equal(ids,old_ids) or not np.array_equal(polys,old_polys):
                    self.reason="corner-correspondence-changed"
                    break
                delta=angular_difference(old_normals,normals)
                if delta is None:
                    self.reason="zero-or-unmatched-corner-normal"
                    break
                if self.max_step is None or delta[0]>self.max_step:
                    self.max_step=delta[0]
                    self.step_witness={"object":name,"corner":delta[1],"timeSeconds":t}
        if self.reason:
            self.first=self.previous=None
        else:
            self.previous=snapshots
            self.observed+=1

    def finish(self):
        if self.reason or self.observed!=self.count or self.count<2:
            return {"status":"unmeasured","reason":self.reason or "incomplete-samples","sampleCount":self.observed}
        maximum=-1
        witness=None
        for (name,_,_,a),(_,_,_,b) in zip(self.first,self.previous):
            delta=angular_difference(a,b)
            if delta is None:
                return {"status":"unmeasured","reason":"zero-or-unmatched-corner-normal","sampleCount":self.observed}
            if delta[0]>maximum:
                maximum=delta[0]
                witness={"object":name,"corner":delta[1]}
        return {"status":"measured-preview-poses-only","sampleCount":self.observed,
                "maxCornerNormalStepRadians":self.max_step,"stepWitness":self.step_witness,
                "loopCornerNormalDeltaRadians":maximum,"loopWitness":witness}


def evaluated_surface(meshes,remaining,dense_snapshots=None):
    import bpy
    started=time.perf_counter()
    reports=[]
    snapshots=[]
    count=0
    def finish(status,reason=None):
        return {"status":status,"reason":reason,"cornerSamplesProcessed":count,
                "objects":reports if status=="measured-scope-only" else [],
                "elapsedSeconds":time.perf_counter()-started,
                "processPeakRssKiB":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss}
    deps=bpy.context.evaluated_depsgraph_get()
    for obj in sorted(meshes,key=lambda o:o.name):
        evaluated=obj.evaluated_get(deps)
        mesh=evaluated.to_mesh(preserve_all_data_layers=True,depsgraph=deps)
        try:
            n=len(mesh.loops)
            if not n:
                continue
            if count+n>MAX_CORNERS_POSE or n>remaining["cornerSamplesRemaining"]:
                return finish("unmeasured","corner-sample-budget"),None
            count+=n
            remaining["cornerSamplesRemaining"]-=n
            normals=np.empty(n*3,dtype=np.float32)
            mesh.corner_normals.foreach_get("vector",normals)
            normals=normals.reshape(-1,3).astype(np.float64)
            polygon_lengths=np.empty(len(mesh.polygons),dtype=np.int32)
            mesh.polygons.foreach_get("loop_total",polygon_lengths)
            face_normals=np.empty(len(mesh.polygons)*3,dtype=np.float32)
            mesh.polygons.foreach_get("normal",face_normals)
            if int(polygon_lengths.sum())!=n or np.any(polygon_lengths<3):
                return finish("unmeasured","unsupported-polygon-layout"),None
            faces=np.repeat(face_normals.reshape(-1,3),polygon_lengths,axis=0).astype(np.float64)
            indices=np.empty(n,dtype=np.int32)
            mesh.loops.foreach_get("vertex_index",indices)
            tangents=signs=None
            uv=mesh.uv_layers.active
            uv_name=uv.name if uv else None
            uv_values=None
            if dense_snapshots is not None and uv is not None:
                uv_values=np.empty(n*2,dtype=np.float32)
                uv.data.foreach_get("uv",uv_values)
                uv_values=uv_values.reshape(-1,2)
                if not np.isfinite(uv_values).all():
                    return finish("unmeasured","nonfinite-active-uv"),None
            if uv_name:
                try:
                    mesh.calc_tangents(uvmap=uv_name)
                except RuntimeError:
                    pass
                else:
                    tangents=np.empty(n*3,dtype=np.float32)
                    signs=np.empty(n,dtype=np.float32)
                    mesh.loops.foreach_get("tangent",tangents)
                    mesh.loops.foreach_get("bitangent_sign",signs)
                    tangents=tangents.reshape(-1,3).astype(np.float64)
            try:
                row=basis_metrics(normals,faces,tangents,signs)
            except ValueError as exc:
                return finish("unmeasured",str(exc)),None
            row.update(object=obj.name,activeUV=uv_name)
            reports.append(row)
            snapshots.append((obj.name,indices,polygon_lengths,normals))
            if dense_snapshots is not None:
                dense_snapshots.append((obj.name,indices,polygon_lengths,uv_name,uv_values,normals,tangents,signs))
        finally:
            evaluated.to_mesh_clear()
    if not snapshots:
        return finish("unmeasured","no-evaluated-corners"),None
    return finish("measured-scope-only"),snapshots


def verify_surface_fixtures():
    normal=np.array([[0.,0.,1.],[0.,0.,1.]])
    tangent=np.array([[1.,0.,0.],[1.,0.,0.]])
    good=basis_metrics(normal,normal,tangent,np.ones(2))
    assert good["maxNormalUnitLengthError"]==0 and good["maxAbsNormalTangentDot"]==0
    bad=basis_metrics(np.array([[0.,0.,-1.],[0.,0.,0.]]),normal,normal,np.array([0.,1.]))
    assert bad["opposingFaceNormalCorners"]==1 and bad["zeroNormalCorners"]==1
    assert bad["maxAbsNormalTangentDot"]==1 and bad["invalidBitangentSignCorners"]==1
    ids=np.array([0,1]);polygons=np.array([2])
    def snapshot(a):return [("synthetic",ids,polygons,a)]
    motion=SurfaceMotion(3)
    motion.observe(snapshot(normal),0)
    motion.observe(snapshot(tangent),.5)
    motion.observe(snapshot(normal),1)
    loop=motion.finish()
    assert math.isclose(loop["maxCornerNormalStepRadians"],math.pi/2)
    assert loop["loopCornerNormalDeltaRadians"]==0
    invalid=SurfaceMotion(2)
    invalid.observe(snapshot(normal),0)
    invalid.observe([("synthetic",ids[::-1],polygons,tangent)],1)
    assert invalid.finish()["reason"]=="corner-correspondence-changed"
    assert SurfaceMotion(2).finish()["status"]=="unmeasured"
    return {"syntheticNotArtwork":True,"validBasis":good,"damagedBasis":bad,"returningNormal":loop,
            "changedCorrespondence":invalid.finish()}
