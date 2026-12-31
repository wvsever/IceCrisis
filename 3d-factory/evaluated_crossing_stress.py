"""Temporary evaluated Blender meshes for broad-phase calibration.

No production asset, render, skeletal biomechanics or performance verdict.
"""
import bpy
import math
import time
import resource
from crossing_metrics import new_budget

GRID_CELLS=64
DENSE_TRIANGLES=128
DENSE_WORK_LIMIT=1500


def verify_stress(scene,evaluate,require):
    started=time.perf_counter()
    objects=[]
    meshes=[]
    def create(name,vertices,faces):
        mesh=bpy.data.meshes.new(name)
        meshes.append(mesh)
        mesh.from_pydata(vertices,[],faces)
        mesh.update()
        obj=bpy.data.objects.new(name,mesh)
        objects.append(obj)
        scene.collection.objects.link(obj)
        return obj

    def grid(name,cells,reverse=False):
        vertices=[(4.*i/cells,4.*j/cells,0.) for j in range(cells+1) for i in range(cells+1)]
        faces=[]
        for j in range(cells):
            for i in range(cells):
                a=j*(cells+1)+i
                b=a+1
                c=a+cells+1
                d=c+1
                faces.extend(((a,b,d),(a,d,c)))
        obj=create(name,vertices,list(reversed(faces)) if reverse else faces)
        obj.shape_key_add(name="Basis")
        key=obj.shape_key_add(name="QA bounded bend")
        for vertex,co in zip(key.data,vertices):
            x,y,z=co
            vertex.co=(x,y,.02*x+.005*math.sin(1.7*y))
        return obj,key

    def measured(label,objs,expected,mode=None):
        report=evaluate(objs,new_budget(),4.,broadphase_mode=mode)
        require(report["triangleCount"]==expected,label+": evaluated triangle count changed")
        require(report["status"]=="measured-scope-only",label+": incomplete broad phase")
        broad=report["broadPhase"]
        require(broad["complete"] and broad["coveredUnorderedPairs"]==expected*(expected-1)//2,
                label+": missing unordered pair coverage")
        require(broad["candidatePairs"]==report["adjacentPairsExcluded"]+report["narrowPhasePairs"],
                label+": candidate accounting mismatch")
        return report

    def comparable(report):
        return {k:report[k] for k in ("triangleCount","narrowPhasePairs","adjacentPairsExcluded",
                    "crossingPairs","sameObjectPairs","differentObjectPairs","coplanarPairs",
                    "coplanarSameObjectPairs","coplanarDifferentObjectPairs","degenerateTrianglesExcluded")}

    try:
        # The probe is above the flat surface. The actual shape key bends
        # the grid through it, producing transverse intersections away from
        # exact grid vertices. This is intentionally not an animal mesh.
        probe=create("QA stress probe",[(1.63,1.39,.0413),(2.43,1.57,.0413),(1.89,2.38,.0413)],[(0,1,2)])
        sheet,key=grid("QA stress grid",GRID_CELLS)
        expected=2*GRID_CELLS**2+1
        flat=measured("flat",[sheet,probe],expected)
        require(flat["broadPhase"]["mode"]=="hierarchy" and flat["crossingPairs"]==0 and
                flat["coplanarDifferentObjectPairs"]==0,"Flat fixture reported an unexpected contact")
        key.value=1.
        bent=measured("deformed",[sheet,probe],expected)
        require(bent["differentObjectPairs"]>0 and bent["sameObjectPairs"]==0,
                "Evaluated deformation missed expected crossing or introduced self-crossing")

        reverse,reverse_key=grid("QA stress reversed grid",GRID_CELLS,True)
        reverse_key.value=1.
        reordered=measured("reordered",[reverse,probe],expected)
        require(comparable(bent)==comparable(reordered),
                "Reordered evaluated mesh changed geometric counts")
        require(abs(bent["maxCoplanarOverlapSquareMetres"]-reordered["maxCoplanarOverlapSquareMetres"])<1e-8,
                "Reordered evaluated mesh changed maximum coplanar area")

        # Same actual evaluated geometry through both paths; modest size
        # permits the original sweep under the unchanged work cap.
        small,small_key=grid("QA stress reference grid",16)
        small_key.value=1.
        reference=measured("legacy reference",[small,probe],513,"legacy-sweep")
        accelerated=measured("hierarchy reference",[small,probe],513,"hierarchy")
        require(comparable(reference)==comparable(accelerated),
                "Legacy and hierarchy disagreed on evaluated geometry")
        require(reference["broadPhase"]["candidatePairs"]==accelerated["broadPhase"]["candidatePairs"],
                "Legacy and hierarchy candidate counts differ")
        require(reference["differentObjectPairs"]>0,"Reference deformation missed crossing")

        # Dense coincident triangles have distinct indexed vertices: no
        # adjacency escape. Exhaustion must occur after build/leaf work and
        # must never publish winding evidence.
        vertices=[p for _ in range(DENSE_TRIANGLES) for p in ((0.,0.,0.),(1.,0.,0.),(0.,1.,0.))]
        dense=create("QA stress dense overlap",vertices,[(3*i,3*i+1,3*i+2) for i in range(DENSE_TRIANGLES)])
        budget=new_budget()
        budget["sweepStepsRemaining"]=DENSE_WORK_LIMIT
        exhausted=evaluate([dense],budget,1.)
        broad=exhausted["broadPhase"]
        require(exhausted["status"]=="partial-sweep-budget" and not broad["complete"] and
                0<broad["leafPairTests"] and broad["workUnits"]<=DENSE_WORK_LIMIT and
                exhausted["coplanarPairs"]>0 and
                exhausted["componentOccupancy"]["status"]=="unmeasured-sweep-incomplete" and
                exhausted["solidOccupancy"]["status"]=="unmeasured-sweep-incomplete",
                "Dense evaluated overlap exhaustion published incomplete evidence")
        require(budget["sweepStepsRemaining"]==DENSE_WORK_LIMIT-broad["workUnits"],
                "Dense fixture budget accounting mismatch")
        return {"syntheticNotArtwork":True,"gridCellsPerAxis":GRID_CELLS,
                "deformation":"evaluated Blender shape key; not skeletal animation",
                "flat":flat,"deformed":bent,"reordered":reordered,
                "referenceLegacy":reference,"referenceHierarchy":accelerated,
                "denseExhaustion":exhausted,"denseWorkLimit":DENSE_WORK_LIMIT,
                "elapsedSeconds":time.perf_counter()-started,
                "processPeakRssKiB":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss}
    finally:
        for obj in reversed(objects):
            bpy.data.objects.remove(obj,do_unlink=True)
        for mesh in reversed(meshes):
            bpy.data.meshes.remove(mesh)
