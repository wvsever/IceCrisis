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
