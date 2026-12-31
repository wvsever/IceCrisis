"""Bounded deterministic unordered triangle-pair enumeration.

Small poses retain the legacy sweep. Large poses use the existing balanced
AABB hierarchy, with complete disjoint subtree pair coverage.
"""
from boundary_bvh import build, Exhausted

HIERARCHY_THRESHOLD=64


def overlaps(a,b,eps):
    return not any(a[1][k]<b[0][k]-eps or b[1][k]<a[0][k]-eps for k in range(3))


def node_overlaps(a,b,eps):
    return not any(a.hi[k]<b.lo[k]-eps or b.hi[k]<a.lo[k]-eps for k in range(3))


class BroadPhase:
    def __init__(self,boxes,eps,limit,mode=None):
        self.boxes=boxes
        self.eps=eps
        self.limit=limit
        self.mode=mode or ("hierarchy" if len(boxes)>HIERARCHY_THRESHOLD else "legacy-sweep")
        self.stats={"mode":self.mode,"workUnits":0,"hierarchyBuildFaceVisits":0,
                    "hierarchyNodePairTests":0,"leafPairTests":0,"legacyActiveInspections":0,
                    "hierarchicallyPrunedPairs":0,"coveredUnorderedPairs":0,
                    "expectedUnorderedPairs":len(boxes)*(len(boxes)-1)//2,
                    "candidatePairs":0,"complete":False}
        self.axis=max(range(3),key=lambda k:max(b[1][k] for b in boxes)-min(b[0][k] for b in boxes))
        self.boxes=sorted(boxes,key=self.order)

    def order(self,b):
        return b[0][self.axis],b[2],b[3]

    def charge(self,key,n=1):
        if n>self.limit-self.stats["workUnits"]:
            raise Exhausted()
        self.stats[key]+=n
        self.stats["workUnits"]+=n

    def candidate(self,a,b):
        if overlaps(a,b,self.eps):
            self.stats["candidatePairs"]+=1
            return (a,b) if self.order(a)<=self.order(b) else (b,a)
        return None

    def legacy(self):
        active=[]
        for box in self.boxes:
            survivors=[]
            for prior in active:
                self.charge("legacyActiveInspections")
                if prior[1][self.axis]<box[0][self.axis]-self.eps:
                    continue
                survivors.append(prior)
                pair=self.candidate(prior,box)
                if pair is not None:
                    yield pair
            survivors.append(box)
            active=survivors
        self.stats["coveredUnorderedPairs"]=self.stats["expectedUnorderedPairs"]

    def hierarchy(self):
        root=build(self.boxes,self.charge)
        stack=[(root,root,True)]
        while stack:
            a,b,same=stack.pop()
            self.charge("hierarchyNodePairTests")
            if not same and not node_overlaps(a,b,self.eps):
                n=a.count*b.count
                self.stats["hierarchicallyPrunedPairs"]+=n
                self.stats["coveredUnorderedPairs"]+=n
                continue
            if a.faces and b.faces:
                for i,x in enumerate(a.faces):
                    for y in (b.faces[i+1:] if same else b.faces):
                        self.charge("leafPairTests")
                        self.stats["coveredUnorderedPairs"]+=1
                        pair=self.candidate(x,y)
                        if pair is not None:
                            yield pair
            elif same:
                stack.extend(((a.right,a.right,True),(a.left,a.right,False),(a.left,a.left,True)))
            elif not a.faces and (b.faces or a.count>=b.count):
                stack.extend(((a.right,b,False),(a.left,b,False)))
            else:
                stack.extend(((a,b.right,False),(a,b.left,False)))
        if self.stats["coveredUnorderedPairs"]!=self.stats["expectedUnorderedPairs"]:
            raise ValueError("Incomplete unordered pair coverage")

    def pairs(self):
        try:
            yield from (self.hierarchy() if self.mode=="hierarchy" else self.legacy())
            self.stats["complete"]=True
        except Exhausted:
            # Partial results are lower bounds; callers must withhold occupancy.
            return
