"""Bounded bind-relative triangle strain and algebraic volume witnesses."""
import numpy as np

MAX_TRIANGLES = 250000
MAX_TRIANGLE_SAMPLES = 30000000


def areas(vertices, triangles):
    a, b, c = (vertices[triangles[:, i]] for i in range(3))
    return np.linalg.norm(np.cross(b - a, c - a), axis=1) * .5


def closed_oriented(triangles):
    """Indexed boundary test; does not establish absence of self-intersections."""
    if not len(triangles):
        return False
    edges = np.concatenate([triangles[:, [i, (i + 1) % 3]] for i in range(3)])
    if np.any(edges[:, 0] == edges[:, 1]):
        return False
    keys = np.sort(edges, axis=1)
    _, inverse, counts = np.unique(keys, axis=0, return_inverse=True, return_counts=True)
    orientation = np.bincount(inverse, weights=np.where(edges[:, 0] < edges[:, 1], 1., -1.))
    return bool(np.all(counts == 2) and np.all(orientation == 0))


def signed_volume(vertices, triangles):
    # A local origin reduces cancellation for meshes translated far from zero.
    a, b, c = (vertices[triangles[:, i]] - vertices[0] for i in range(3))
    return float(np.einsum("ij,ij->i", a, np.cross(b, c)).sum() / 6.)


class SurfaceStrain:
    def __init__(self, rest, topology, count, extent, budget):
        self.count, self.samples = count, 0
        self.reason = None
        self.groups, self.rows = [], []
        self.eps_area = max(1e-20, (extent * 1e-8)**2)
        self.eps_volume = max(1e-30, (extent * 1e-8)**3)
        source = topology.get("triangles")
        if topology.get("status") != "captured" or source is None:
            self.reason = "bind-triangles-unavailable"
            return
        objects = topology["objects"]
        if set(source) != {name for name, _, _ in objects}:
            self.reason = "incomplete-bind-triangles"
            return
        total = sum(len(t) for t in source.values())
        if not total or total > MAX_TRIANGLES or total * count > budget["triangleSamplesRemaining"]:
            self.reason = "triangle-sample-budget-or-empty"
            return
        offset = 0
        for name, n, _ in objects:
            triangles = source[name]
            local = rest[offset:offset+n]
            if (triangles.ndim != 2 or triangles.shape[1] != 3 or
                    triangles.dtype.kind not in "iu" or
                    (len(triangles) and (triangles.min() < 0 or triangles.max() >= n))):
                self.reason = "invalid-bind-triangles"
                return
            rest_area = areas(local, triangles)
            valid = rest_area > self.eps_area
            volume = None
            if valid.all() and closed_oriented(triangles):
                value = signed_volume(local, triangles)
                if abs(value) > self.eps_volume:
                    volume = value
            row = {"object": name, "triangleCount": len(triangles),
                   "nondegenerateBindTriangles": int(valid.sum()),
                   "areaStatus": "measured" if valid.any() else "unmeasured-no-nondegenerate-triangles",
                   "volumeStatus": "measured-algebraic" if volume is not None else
                       "unmeasured-open-inconsistent-or-near-zero-bind-volume",
                   "collapsedTriangleSamples": 0}
            if volume is not None:
                row["bindSignedVolumeCubicMetres"] = volume
            self.groups.append((name, offset, n, triangles, valid, rest_area[valid], volume))
            self.rows.append(row)
            offset += n
        budget["triangleSamplesRemaining"] -= total * count

    @property
    def enabled(self):
        return self.reason is None

    def observe(self, vertices, topology, t):
        if not self.enabled:
            return
        current = topology.get("triangles")
        if (topology.get("status") != "captured" or current is None or
                set(current) != {g[0] for g in self.groups} or
                len(vertices) != sum(g[2] for g in self.groups) or
                any(not np.array_equal(current[g[0]], g[3]) for g in self.groups)):
            self.reason = "triangle-correspondence-changed"
            return
        for (name, offset, n, triangles, valid, base, volume), row in zip(self.groups, self.rows):
            local = vertices[offset:offset+n]
            if len(base):
                now = areas(local, triangles[valid])
                ratios = now / base
                ids = np.flatnonzero(valid)
                for key, i, compare in (("minTriangleAreaRatio", int(ratios.argmin()), min),
                                        ("maxTriangleAreaRatio", int(ratios.argmax()), max)):
                    value = float(ratios[i])
                    if key not in row or compare(value, row[key]) != row[key]:
                        row[key] = value
                        row[key + "Witness"] = {"triangle": int(ids[i]),
                            "vertices": triangles[ids[i]].tolist(), "timeSeconds": t}
                row["collapsedTriangleSamples"] += int((now <= self.eps_area).sum())
            if volume is not None:
                ratio = signed_volume(local, triangles) / volume
                for key, compare in (("minSignedVolumeRatio", min), ("maxSignedVolumeRatio", max)):
                    if key not in row or compare(ratio, row[key]) != row[key]:
                        row[key] = ratio
                        row[key + "TimeSeconds"] = t
        self.samples += 1

    def finish(self):
        reason = self.reason or ("incomplete-samples" if self.samples != self.count else None)
        return {"status": "unmeasured" if reason else "measured-scope-only",
                "reason": reason, "sampleCount": self.samples, "expectedSampleCount": self.count,
                "objects": [] if reason else self.rows,
                "interpretation": "Per-object bind-relative triangle area and signed algebraic volume; "
                    "UV seams, open surfaces, self-intersections and disconnected shells limit physical interpretation."}


def verify_surface_strain_fixtures():
    rest = np.array([[0.,0.,0.],[1.,0.,0.],[0.,1.,0.],[0.,0.,1.]])
    faces = np.array([[0,2,1],[0,1,3],[0,3,2],[1,2,3]], dtype=np.int32)
    edges = np.array([[0,1]], dtype=np.int32)
    def run(tri, poses, changed=False, budget=MAX_TRIANGLE_SAMPLES):
        top = {"status":"captured","objects":[("tetra",4,edges)],"triangles":{"tetra":tri}}
        s = SurfaceStrain(rest, top, len(poses), 2., {"triangleSamplesRemaining":budget})
        for i, pose in enumerate(poses):
            now = dict(top, triangles={"tetra":tri[::-1]}) if changed and i == 1 else top
            s.observe(pose, now, float(i))
        return s.finish()
    rigid = run(faces, [rest, rest + [8.,-3.,2.]])
    row = rigid["objects"][0]
    assert abs(row["minTriangleAreaRatio"]-1.) < 1e-12
    assert abs(row["maxSignedVolumeRatio"]-1.) < 1e-12
    scaled = run(faces, [rest, rest*.5, rest*2.])
    row = scaled["objects"][0]
    assert abs(row["minTriangleAreaRatio"]-.25) < 1e-12
    assert abs(row["maxTriangleAreaRatio"]-4.) < 1e-12
    assert abs(row["minSignedVolumeRatio"]-.125) < 1e-12
    assert abs(row["maxSignedVolumeRatio"]-8.) < 1e-12
    flat = run(faces, [rest, rest * [1.,1.,0.]])
    assert flat["objects"][0]["collapsedTriangleSamples"] == 2
    assert flat["objects"][0]["minSignedVolumeRatio"] == 0.
    opened = run(faces[:-1], [rest,rest*.5])
    assert opened["objects"][0]["volumeStatus"].startswith("unmeasured")
    reversed_face = faces.copy()
    reversed_face[0] = reversed_face[0, ::-1]
    assert run(reversed_face,[rest,rest])["objects"][0]["volumeStatus"].startswith("unmeasured")
    changed = run(faces,[rest,rest],changed=True)
    assert changed["status"] == "unmeasured" and changed["objects"] == []
    limited = run(faces,[rest,rest],budget=1)
    assert limited["status"] == "unmeasured"
    return {"rigid":rigid,"scaled":scaled,"collapsed":flat,"open":opened,
            "changed":changed,"limited":limited}
