"""Evaluated-mesh edge strain and vertex kinematics, not anatomical acceptance."""
import resource
import time
import numpy as np
from surface_strain import SurfaceStrain, MAX_TRIANGLE_SAMPLES, verify_surface_strain_fixtures

MAX_EDGES = 250000
MAX_VERTICES = 250000
MAX_EDGE_SAMPLES = 30000000
MAX_VERTEX_SAMPLES = 30000000


def new_deformation_budget():
    return {"edgeSamplesRemaining": MAX_EDGE_SAMPLES,
            "vertexSamplesRemaining": MAX_VERTEX_SAMPLES,
            "triangleSamplesRemaining": MAX_TRIANGLE_SAMPLES}


def topology_matches(reference, current):
    if reference.get("status") != "captured" or current.get("status") != "captured":
        return False
    a, b = reference["objects"], current["objects"]
    return len(a) == len(b) and all(
        x[0:2] == y[0:2] and np.array_equal(x[2], y[2]) for x,y in zip(a,b))


def edge_lengths(vertices, edges):
    return np.linalg.norm(vertices[edges[:,0]] - vertices[edges[:,1]], axis=1)


class Deformation:
    def __init__(self, rest, topology, count, duration, extent, budget):
        self.started = time.perf_counter()
        self.status = "unmeasured"
        self.reason = None
        self.topology = topology
        self.count = count
        self.dt = duration/(count-1)
        self.eps = max(1e-10, extent*1e-8)
        self.samples = 0
        self.edge_enabled = self.motion_enabled = False
        self.reference_edges = 0
        self.valid_edges = 0
        self.collapsed = 0
        self.max_collapsed_at_pose = 0
        self.witnesses = {}
        self.values = {}
        self.prev = self.prev_velocity = self.first_velocity = None
        self.edge_groups = []
        self.surface = SurfaceStrain(rest, topology, count, extent, budget)
        if topology.get("status") != "captured":
            self.reason = topology.get("status", "topology-unavailable")
            return
        self.reference_edges = sum(len(e) for _,_,e in topology["objects"])
        vertices = len(rest)
        if vertices > MAX_VERTICES or self.reference_edges > MAX_EDGES:
            self.reason = "pose-budget"
            return
        self.edge_enabled = self.reference_edges > 0 and self.reference_edges*count <= budget["edgeSamplesRemaining"]
        self.motion_enabled = vertices*count <= budget["vertexSamplesRemaining"]
        if not (self.edge_enabled or self.motion_enabled or self.surface.enabled):
            self.reason = "model-sample-budget"
            return
        if self.edge_enabled:
            budget["edgeSamplesRemaining"] -= self.reference_edges*count
            offset = 0
            for name,n,edges in topology["objects"]:
                local = rest[offset:offset+n]
                lengths = edge_lengths(local,edges)
                valid = lengths > self.eps
                self.valid_edges += int(valid.sum())
                self.edge_groups.append((name,offset,n,edges[valid],lengths[valid]))
                offset += n
        if self.motion_enabled:
            budget["vertexSamplesRemaining"] -= vertices*count
        self.status = "measuring"

    @property
    def enabled(self):
        return self.status == "measuring"

    def record(self, key, values, t, name, indices, minimum=False):
        if not len(values):
            return
        i = int(np.argmin(values) if minimum else np.argmax(values))
        val = float(values[i])
        if key not in self.values or (val < self.values[key] if minimum else val > self.values[key]):
            self.values[key] = val
            identity = indices[i]
            self.witnesses[key] = {"object": name, "timeSeconds": t,
                                   "vertices": [int(v) for v in np.atleast_1d(identity)]}

    def vertex_record(self,key,values,t):
        offset = 0
        for name,n,_ in self.topology["objects"]:
            local = values[offset:offset+n]
            if n:
                i = int(np.argmax(local))
                self.record(key, local[i:i+1], t, name, np.asarray([i]))
            offset += n

    def observe(self, vertices, topology, t):
        if not self.enabled:
            return
        if not topology_matches(self.topology, topology) or len(vertices) != sum(n for _,n,_ in self.topology["objects"]):
            self.status = "unmeasured"
            self.reason = "evaluated-topology-correspondence-changed"
            # Do not publish extrema from incomplete or ambiguous correspondence.
            self.values.clear()
            self.witnesses.clear()
            return
        self.surface.observe(vertices, topology, t)
        if self.edge_enabled:
            collapsed_now = 0
            for name,offset,n,edges,rest_lengths in self.edge_groups:
                lengths = edge_lengths(vertices[offset:offset+n],edges)
                ratios = lengths/rest_lengths
                self.record("maxRestEdgeStretchRatio",ratios,t,name,edges)
                self.record("minRestEdgeLengthRatio",ratios,t,name,edges,minimum=True)
                self.record("maxRestEdgeLengthChangeMetres",np.abs(lengths-rest_lengths),t,name,edges)
                collapsed_now += int((lengths <= self.eps).sum())
            self.collapsed += collapsed_now
            self.max_collapsed_at_pose = max(self.max_collapsed_at_pose,collapsed_now)
        if self.motion_enabled:
            if self.prev is not None:
                velocity = (vertices-self.prev)/self.dt
                self.vertex_record("maxVertexSpeedMetresPerSecond",np.linalg.norm(velocity,axis=1),t)
                if self.first_velocity is None:
                    self.first_velocity = velocity
                if self.prev_velocity is not None:
                    self.vertex_record("maxVertexAccelerationMetresPerSecondSquared",
                        np.linalg.norm((velocity-self.prev_velocity)/self.dt,axis=1),t-self.dt)
                self.prev_velocity = velocity
            self.prev = vertices
        self.samples += 1

    def finish(self):
        if self.enabled and self.samples == self.count:
            if self.motion_enabled and self.prev_velocity is not None:
                self.vertex_record("loopVelocityDeltaMetresPerSecond",
                    np.linalg.norm(self.prev_velocity-self.first_velocity,axis=1),self.dt*(self.count-1))
            self.status = "measured-scope-only"
        elif self.enabled:
            self.status = "unmeasured"
            self.reason = "incomplete-samples"
            self.values.clear()
            self.witnesses.clear()
        measured = self.status == "measured-scope-only"
        result = {"status": self.status, "reason": self.reason,
                  "sampleCount": self.samples, "expectedSampleCount": self.count,
                  "edgeStatus": ("measured" if self.valid_edges else "unmeasured-no-nonzero-rest-edges")
                      if measured and self.edge_enabled else "unmeasured",
                  "kinematicsStatus": "measured" if measured and self.motion_enabled else "unmeasured",
                  "surfaceStrain": self.surface.finish(),
                  "referenceEdges": self.reference_edges, "nonzeroRestEdges": self.valid_edges,
                  "restLengthToleranceMetres": self.eps,
                  "elapsedSeconds": time.perf_counter()-self.started,
                  "processPeakRssKiB": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
                  "interpretation": "World-space geometric strain/finite differences; intentional deformation, root motion and nonlooping clips require review."}
        if measured:
            result.update(self.values)
            result["witnesses"] = self.witnesses
            if self.edge_enabled:
                result["collapsedEdgeSamples"] = self.collapsed
                result["maxCollapsedEdgesAtPose"] = self.max_collapsed_at_pose
        return result


def verify_deformation_fixtures():
    """Analytic positive/negative arrays; called inside the Blender smoke run."""
    rest = np.array([[0.,0.,0.],[1.,0.,0.],[0.,1.,0.]])
    edges = np.array([[0,1],[0,2],[1,2]],dtype=np.int32)
    topology = {"status":"captured","objects":[("synthetic",3,edges)]}
    def run(poses, budget=None, changed=False):
        d = Deformation(rest,topology,len(poses),3,2,
                        new_deformation_budget() if budget is None else budget)
        for i,p in enumerate(poses):
            t = {"status":"captured","objects":[("synthetic",3,edges[::-1])]} if changed and i==1 else topology
            d.observe(p,t,float(i))
        return d.finish()
    rigid = run([rest+np.array([i,0,0]) for i in range(4)])
    assert abs(rigid["maxRestEdgeStretchRatio"]-1)<1e-12
    assert rigid["maxVertexAccelerationMetresPerSecondSquared"]==0
    assert rigid["loopVelocityDeltaMetresPerSecond"]==0
    stretch=rest.copy();stretch[1]=[3,0,0]
    collapse=rest.copy();collapse[1]=[0,0,0]
    damaged=run([rest,stretch,collapse,rest])
    assert damaged["maxRestEdgeStretchRatio"]==3
    assert damaged["minRestEdgeLengthRatio"]==0
    assert damaged["maxCollapsedEdgesAtPose"]==1
    assert damaged["maxVertexAccelerationMetresPerSecondSquared"]>0
    assert damaged["loopVelocityDeltaMetresPerSecond"]>0
    changed=run([rest]*4,changed=True)
    assert changed["reason"]=="evaluated-topology-correspondence-changed"
    assert "maxRestEdgeStretchRatio" not in changed
    limited=run([rest]*4,budget={"edgeSamplesRemaining":0,"vertexSamplesRemaining":0})
    assert limited["reason"]=="model-sample-budget"
    return {"syntheticNotArtwork":True,"rigid":rigid,"deformed":damaged,"changedTopology":changed,"limited":limited,
            "surfaceStrain": verify_surface_strain_fixtures()}
