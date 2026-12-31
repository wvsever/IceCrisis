"""PB-05 distal sculpt in the existing author-space frame.

No changes to joint positions, contact semantics, digital pad or claw attachment
coordinates. Dimensions are sculpt controls, not measured adult morphometry.
"""
import numpy as np

from core import smoothstep


def dorsal_relief(p, landmarks, scales):
    """Signed field offset: five knuckle lobes and four shallow web valleys.

    The underside is unchanged; fade relief before the claw roots. This is
    continuous skin with short ursid digits, not five separated human fingers.
    """
    x, y, z = np.moveaxis(np.asarray(p), -1, 0)
    upper = smoothstep(.028, .047, y) * smoothstep(.091, .065, y)
    lobes = np.zeros_like(x, dtype=float)
    valleys = np.zeros_like(x, dtype=float)
    for (knuckle, end, tip), scale in zip(landmarks, scales):
        center = .45 * knuckle + .55 * end
        lobe = np.exp(-((x - center) / (.009 * scale))**2
                      - ((z - (tip - .029)) / .018)**2)
        lobe *= smoothstep(tip + .001, tip - .012, z)
        lobes = np.maximum(lobes, lobe * scale)
    for a, b in zip(landmarks, landmarks[1:]):
        # Midpoint of neighbouring knuckles (not the midpoint of the digits).
        center = .45 * (a[0] + b[0]) / 2 + .55 * (a[1] + b[1]) / 2
        tip = min(a[2], b[2])
        valley = np.exp(-((x - center) / .0065)**2
                        - ((z - (tip - .019)) / .018)**2)
        valley *= smoothstep(tip + .001, tip - .010, z)
        valleys = np.maximum(valleys, valley)
    return upper * (.0035 * valleys - .0045 * lobes)


def wrist_relief(q, wrist, ankle):
    """Local carpal/hock contour correction, leaving pads and proximal seams alone.

    A modest narrowing just above each wrist/hock with a broader posterior
    tendon region. The existing continuous base field supplies all mass.
    """
    x, y, z = np.moveaxis(np.asarray(q), -1, 0)
    result = np.zeros_like(x, dtype=float)
    for pivot, height, amplitude in ((wrist, .132, .0045),
                                      (ankle, .153, .0035)):
        gate = (smoothstep(.085, .111, y) *
                smoothstep(.225, .185, y))
        transverse = np.exp(-((x - pivot[0]) / .073)**2
                            - ((z - pivot[2]) / .082)**2)
        waist = np.exp(-((y - height) / .031)**2)
        result += amplitude * gate * transverse * waist
    return result


def pad_profile(b, end=1.95):
    """Broad, low contact cushion with unchanged floor and attachment rim.

    Parameter b is the existing radial ring angle. The exponent flattens
    the exposed central dome without moving the open outer attachment ring.
    This is rest geometry, not a loaded tissue simulation.
    """
    height = 1 - np.cos(end)
    fraction = np.clip((1 - np.cos(b)) / height, 0., 1.)
    return height * fraction ** 1.35


def claw_path(knuckle, end, tip, scale, front):
    """Follow the digit axis with a restrained lateral curve.

    Preserve the original root position/tangent, downward curvature,
    longitudinal reach and floor clearance; only the lateral offset changes.
    """
    t = np.linspace(0, 1, 6)
    bend = .20 + .65 * t
    step = np.stack([0 * bend, .10 - np.sin(bend), np.cos(bend)], 1)
    step *= (.034 if front else .029) * scale / 5
    path = np.array([end, .0375, tip + .007]) + np.cumsum(step, 0) - step[0]
    path[:, 0] += np.clip(.25 * (end - knuckle), -.0035, .0035) * smoothstep(.2, 1., t)
    return path
