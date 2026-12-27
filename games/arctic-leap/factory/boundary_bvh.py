"""Deterministic bounded dual-tree traversal for boundary separation.

Each pruned node pair proves a positive coordinate-axis projection gap for
every represented triangle pair; unresolved leaves use the original predicate.
"""
import math
from dataclasses import dataclass

LEAF_SIZE=4
EXHAUSTIVE_PAIR_THRESHOLD=64


class Exhausted(Exception):
    pass


@dataclass(frozen=True)
class Node:
    lo: tuple
    hi: tuple
    count: int
    faces: tuple=()
    left: object=None
    right: object=None


def build(faces, charge):
    # Charge face visits before each bounds/sorting pass. Balanced splitting
    # bounds recursion depth and retains only one leaf reference per face.
    charge("hierarchyBuildFaceVisits",len(faces))
    lo=tuple(min(f[0][k] for f in faces) for k in range(3))
    hi=tuple(max(f[1][k] for f in faces) for k in range(3))
    if len(faces)<=LEAF_SIZE:
        return Node(lo,hi,len(faces),tuple(sorted(faces,key=lambda f:(f[2],f[3]))))
    axis=max(range(3),key=lambda k:hi[k]-lo[k])
    ordered=sorted(faces,key=lambda f:(f[0][axis]/2+f[1][axis]/2,f[2],f[3]))
    half=len(ordered)//2
    return Node(lo,hi,len(faces),left=build(ordered[:half],charge),right=build(ordered[half:],charge))


def box_gap(a,b,eps):
    # Bound the recentered coordinate magnitude used by the leaf predicate:
    # each distance is at most the combined box diagonal. Add a conservative
    # margin for coordinate subtraction, including large world offsets.
    extent=math.hypot(*(max(a.hi[k],b.hi[k])-min(a.lo[k],b.lo[k]) for k in range(3)))
    world=max(abs(v) for v in (*a.lo,*a.hi,*b.lo,*b.hi))
    if not math.isfinite(extent):
        return None
    margin=eps+128*math.ulp(max(1.,extent,world))
    gap=max(max(a.lo[k]-b.hi[k],b.lo[k]-a.hi[k]) for k in range(3))
    return gap if gap>margin else None


def traverse(a,b,eps,charge,separation):
    """Return contact witness or complete separation, with exact coverage.

    No pair list is materialized; depth-first frontier is bounded by the
    combined tree depths. Exhaustion propagates and cannot certify a pair.
    """
    stack=[(a,b)]
    minimum=None
    covered=pruned=0
    while stack:
        x,y=stack.pop()
        charge("hierarchyNodePairTests",1)
        gap=box_gap(x,y,eps)
        if gap is not None:
            count=x.count*y.count
            pruned+=count
            covered+=count
            minimum=gap if minimum is None else min(minimum,gap)
            continue
        if x.faces and y.faces:
            for f in x.faces:
                for g in y.faces:
                    charge("trianglePairTests",1)
                    value=separation(f[5],g[5],eps)
                    covered+=1
                    if value is None:
                        return {"contact":(f,g),"minimum":None,"covered":covered,"pruned":pruned}
                    minimum=value if minimum is None else min(minimum,value)
        elif not x.faces and (y.faces or x.count>=y.count):
            stack.append((x.right,y))
            stack.append((x.left,y))
        else:
            stack.append((x,y.right))
            stack.append((x,y.left))
    if covered!=a.count*b.count or minimum is None:
        raise ValueError("Incomplete hierarchy coverage")
    return {"contact":None,"minimum":minimum,"covered":covered,"pruned":pruned}
