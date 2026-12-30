"""Original DEV whisker tubes; input uses shifted, pre-reach rest metres."""
import numpy as np


def unit(v):
    n = np.linalg.norm(v)
    if not np.isfinite(n) or n < 1e-10:
        raise ValueError("invalid direction")
    return v / n


def sample(field, points):
    points = np.asarray(points, dtype=float)
    values = np.asarray(field(points), dtype=float)
    if values.shape != points.shape[:-1] or not np.isfinite(values).all():
        raise ValueError("invalid skin field")
    return values


def root_on_muzzle(field, side, y, z, shift):
    """Find outermost interior-to-exterior crossing along the lateral ray."""
    x = np.linspace(.010, .090, 81)
    p = np.column_stack((side*x, np.full_like(x, y), np.full_like(x, z))) + shift
    d = sample(field, p)
    crossings = np.flatnonzero((d[:-1] <= 0) & (d[1:] > 0))
    if not len(crossings) or d[-1] <= 0:
        return None
    i = crossings[-1]
    lo, hi = p[i].copy(), p[i+1].copy()
    for _ in range(18):
        mid = (lo + hi) / 2
        if sample(field, mid[None])[0] <= 0:
            lo = mid
        else:
            hi = mid
    root = (lo + hi) / 2
    eps = np.eye(3) * .00015
    normal = unit(sample(field, root + eps) - sample(field, root - eps))
    return (root, normal) if normal[0] * side >= .35 else None


def strand(root, normal, side, length, radius, bend, rings=9, sides=6):
    """Closed tapered tube with outward-facing triangles; no hair cards."""
    t = np.linspace(0, 1, rings)
    direction = unit(.8 * normal + np.array([.20 * side, -.12, -.45]))
    centres = root - .00055 * normal + length * (
        t[:, None] * direction + t[:, None]**2 * np.array([0., -bend, -.12]))
    tangents = np.gradient(centres, axis=0)
    angles = np.arange(sides) * 2 * np.pi / sides
    vertices = []
    for i, tangent in enumerate(tangents):
        axis = unit(tangent)
        frame = unit(np.cross(axis, np.eye(3)[np.argmin(np.abs(axis))])) if i == 0 else unit(frame - axis * np.dot(frame, axis))
        other = np.cross(axis, frame)
        r = radius * (.045 + .955 * (1 - t[i])**1.25)
        vertices.extend(centres[i] + r * (np.cos(angles)[:, None] * frame + np.sin(angles)[:, None] * other))
    vertices.extend([centres[0], centres[-1]])
    triangles = []
    for i in range(rings-1):
        for j in range(sides):
            a = i*sides+j
            b = i*sides+(j+1)%sides
            triangles.extend([(a,b,a+sides), (b,b+sides,a+sides)])
    for j in range(sides):
        k = (j+1)%sides
        end = (rings-1)*sides
        triangles.extend([(rings*sides,k,j), (rings*sides+1,end+j,end+k)])
    return np.asarray(vertices), np.asarray(triangles), centres


def build(field, follicles, shift, mouth, reach):
    """Return independently authored meshes and explicit rejected-root records."""
    shift = np.asarray(shift, dtype=float)
    made, rejected = [], []
    for side, spots in zip((1, -1), follicles, strict=True):
        for i, (y, z, spot_radius) in enumerate(spots):
            key = (side, i)
            if y - mouth(z) < .006:
                rejected.append((key, "lip clearance")); continue
            found = root_on_muzzle(field, side, y, z, shift)
            if found is None:
                rejected.append((key, "no outward lateral surface")); continue
            root, normal = found
            length = .012 + .008 * ((i*7 + (side < 0)*3) % 11) / 10
            radius = np.clip(spot_radius * .09, .00010, .00019)
            bend = .10 + .13 * ((i*3 + (side < 0)) % 5) / 4
            v, tri, centres = strand(root, normal, side, length, radius, bend)
            if sample(field, centres[:1])[0] >= 0 or np.any(sample(field, centres[2:]) <= 0):
                rejected.append((key, "embedded strand or detached root")); continue
            exported = np.asarray(reach(v), dtype=float)
            if exported.shape != v.shape or not np.isfinite(exported).all():
                raise ValueError("invalid reach transform")
            made.append(dict(side=side, index=i, joint="head", vertices=exported,
                             triangles=tri, root_author_m=root, normal_author=normal,
                             length_parameter_m=length, radius_m=float(radius)))
    return made, rejected
