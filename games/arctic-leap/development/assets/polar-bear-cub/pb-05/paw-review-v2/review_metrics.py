"""PB-05 review-only claw correspondence and geometric strain measurements."""
import numpy as np


def claw_groups(actual, indices, generated, tolerance=2e-7):
    """Match the exact ordered producer parts to material-tagged mesh vertices.

    Fail closed if count, order or authored positions differ. No nearest
    neighbour matching across adjacent digits or assignment by appearance.
    """
    actual = np.asarray(actual, dtype=float)
    indices = np.asarray(indices, dtype=int)
    if len(generated) != 20 or len(indices) != len(np.unique(indices)):
        raise ValueError("Expected twenty distinct claw parts")
    indices = np.sort(indices)
    if (len(indices) == 0 or indices.min() < 0 or indices.max() >= len(actual)
            or not np.isfinite(actual).all()):
        raise ValueError("Invalid claw vertex indices")
    groups, offset = [], 0
    for part, joint in generated:
        vertices = np.asarray(part[0], dtype=float)
        group = indices[offset:offset+len(vertices)]
        offset += len(vertices)
        if (len(group) != len(vertices) or len(group) < 7 or
                not np.allclose(actual[group], vertices, rtol=0, atol=tolerance)):
            raise ValueError("Claw source/mesh correspondence mismatch")
        if joint not in ("fingers.L","fingers.R","toes.L","toes.R"):
            raise ValueError("Unexpected aggregate digit attachment")
        # Six distinct vertices of the first closed tube ring; the seventh
        # duplicates the first for UVs. Average gives its authored root.
        if not np.allclose(vertices[0], vertices[6], rtol=0, atol=tolerance):
            raise ValueError("Unexpected claw root ring")
        groups.append((group, joint, vertices[:6].mean(axis=0)))
    if offset != len(indices):
        raise ValueError("Unassigned claw vertices")
    if any(sum(joint == name for _,joint,_ in groups) != 5
           for name in ("fingers.L","fingers.R","toes.L","toes.R")):
        raise ValueError("Expected five claws per paw")
    return groups


def strain(before, after, triangles):
    """Area ratios for nondegenerate triangles touched by this deformation.

    Not a volume, intersection, collision or actual animated contact metric.
    Report degenerates separately rather than silently dividing by zero.
    """
    before, after = np.asarray(before), np.asarray(after)
    t = np.asarray(triangles, dtype=int)
    if (before.shape != after.shape or before.ndim != 2 or before.shape[1] != 3
            or t.ndim != 2 or t.shape[1] != 3 or not np.isfinite(before).all()
            or not np.isfinite(after).all() or (len(t) and
            (t.min() < 0 or t.max() >= len(before)))):
        raise ValueError("Invalid triangle strain input")
    touched = np.any(np.linalg.norm(after[t]-before[t],axis=2)>1e-10,axis=1)
    t = t[touched]
    def area(p):
        a,b,c = np.moveaxis(p[t],1,0)
        return np.linalg.norm(np.cross(b-a,c-a),axis=1)/2
    a,b = area(before),area(after)
    usable = a > 1e-12
    ratio = b[usable]/a[usable]
    return {"touchedTriangles":int(len(t)),
            "degenerateBaseline":int(np.count_nonzero(~usable)),
            "collapsedAfter":int(np.count_nonzero(usable & (b <= 1e-12))),
            "minAreaRatio":float(ratio.min()) if len(ratio) else None,
            "maxAreaRatio":float(ratio.max()) if len(ratio) else None,
            "p05AreaRatio":float(np.percentile(ratio,5)) if len(ratio) else None,
            "p95AreaRatio":float(np.percentile(ratio,95)) if len(ratio) else None}
