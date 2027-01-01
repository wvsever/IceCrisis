"""Joints of the young polar bear and the landmarks that its surface and its clips share."""
import numpy as np

from bear_rig_contract import validate_rest
from core import smoothstep

SHIFT = np.array([0, 0, -.10])  # keeps the ground origin under the middle of the body


def at(x, y, z):
    return np.array([x, y, z], float) + SHIFT


def turned(p, pivot, angle):
    """Turn a point outwards about an upright axis through the pivot."""
    c, s = np.cos(angle), np.sin(angle)
    d = p - pivot
    return pivot + np.array([c * d[0] + s * d[2], d[1], c * d[2] - s * d[0]])


FORE_OUT, HIND_OUT = -.21, .17  # fore paws point slightly inwards, hind paws outwards
SHOULDER, ELBOW, WRIST = at(.103, .455, .175), at(.128, .295, .105), at(.118, .088, .150)
FBALL, FTOE = turned(at(.118, .026, .228), WRIST, FORE_OUT), turned(at(.118, .020, .290), WRIST, FORE_OUT)
HIP, KNEE, ANKLE = at(.098, .450, -.255), at(.128, .282, -.155), at(.118, .092, -.305)
HBALL, HTOE = turned(at(.118, .026, -.185), ANKLE, HIND_OUT), turned(at(.118, .020, -.123), ANKLE, HIND_OUT)
EYE, EYE_R = at(.0452, .6899, .4960), .0130
# Turning about x (the axis across the head) by these angles shuts an eye: upper lids down, lower lids up.
LID_CLOSED, LIDLOW_CLOSED = .84, -.40


def skeleton():
    b = {"root": (np.zeros(3), np.array([0, 0, .2]), None),
         "body": (at(0, .49, -.07), at(0, .49, .05), "root"),
         "pelvis": (at(0, .50, -.08), at(0, .50, -.30), "body"),
         "tail": (at(0, .545, -.355), at(0, .455, -.385), "pelvis"),
         "chest": (at(0, .49, .02), at(0, .51, .20), "body"),
         "neck1": (at(0, .530, .20), at(0, .585, .275), "chest"),
         "neck2": (at(0, .585, .275), at(0, .645, .355), "neck1"),
         "head": (at(0, .645, .355), at(0, .650, .59), "neck2"),
         "jaw": (at(0, .630, .445), at(0, .608, .555), "head"),
         "tongue": (at(0, .630, .490), at(0, .624, .545), "jaw"),
         # Soft tissue: it only ever lags a little behind the bone above it.
         "belly": (at(0, .400, -.03), at(0, .330, -.03), "body")}
    for side, m in (("L", 1), ("R", -1)):
        f = np.array([m, 1, 1])
        b["ear." + side] = (at(.072, .710, .349) * f, at(.096, .753, .346) * f, "head")
        b["lid." + side] = (EYE * f, (EYE + [0, .006, .010]) * f, "head")
        b["lidlow." + side] = (EYE * f, (EYE + [0, -.006, .010]) * f, "head")
        b["scapula." + side] = (at(.075, .580, .130) * f, SHOULDER * f, "chest")
        b["upperarm." + side] = (SHOULDER * f, ELBOW * f, "scapula." + side)
        b["forearm." + side] = (ELBOW * f, WRIST * f, "upperarm." + side)
        b["paw." + side] = (WRIST * f, FBALL * f, "forearm." + side)
        b["fingers." + side] = (FBALL * f, FTOE * f, "paw." + side)
        b["ham." + side] = (at(.085, .480, -.300) * f, at(.095, .380, -.320) * f, "pelvis")
        b["thigh." + side] = (HIP * f, KNEE * f, "pelvis")
        b["shin." + side] = (KNEE * f, ANKLE * f, "thigh." + side)
        b["foot." + side] = (ANKLE * f, HBALL * f, "shin." + side)
        b["toes." + side] = (HBALL * f, HTOE * f, "foot." + side)
    return validate_rest(b)


# Joints that surfaces attach to by hand instead of by distance.
ATTACHED = ("root", "tongue", "lid", "lidlow", "belly", "ham")
RADII = {"body": .16, "pelvis": .16, "tail": .035, "chest": .155, "neck1": .115, "neck2": .110, "head": .100,
         "jaw": .026, "ear": .024, "scapula": .085, "upperarm": .080, "forearm": .062, "paw": .054,
         "fingers": .040, "thigh": .095, "shin": .064, "foot": .054, "toes": .040}


def side_of(name):
    return {"L": 1, "R": -1}.get(name.rpartition(".")[2], 0) if "." in name else 0


NECK_STRETCH = np.array([0, .014, .045])  # how far the head sits ahead of where its parts are authored
HEAD_SCALE, NAPE = 1.09, at(0, .645, .355)  # how much larger it is, from the joint that carries it


def reach(p):
    """Draw out the neck: from the shoulders to the skull every point moves further along, and the head moves and grows as one.

    Head, face, hair and texture are authored around fixed landmarks. This is applied last, to everything alike:
    skin, locks, face and joints.
    """
    q = np.asarray(p, float) - SHIFT
    along = .86 * q[..., 2] + .5 * (q[..., 1] - .55)
    share = smoothstep(.150, .325, along) * smoothstep(.36, .50, q[..., 1])
    return p + (NECK_STRETCH + (HEAD_SCALE - 1) * (p - NAPE)) * np.asarray(share)[..., None]


def young_lips(q):
    """Metres that a cub's mouth lies higher: two arcs that meet under the nose, and corners that turn up. Nothing at the nose and the chin."""
    x, y, z = q[..., 0], q[..., 1], q[..., 2]
    near = smoothstep(.580, .606, y) * smoothstep(.651, .631, y)
    middle = .0062 * np.exp(-(x / .0115) ** 2) * smoothstep(.560, .585, z)
    corner = .0070 * smoothstep(.560, .505, z) * smoothstep(.440, .490, z)
    return near * (middle + corner)


def reach_young(p):
    """The same animal a few months old, instead of `reach`: a large round head on a short neck, a short muzzle, a short body on short legs.

    From the same author points, so skin, coat, face, joints, weights and clips stay one. Provisional proportions, judged by eye and not
    measured. Around the eyes and the nose it only scales, or the lids would no longer fit the balls.
    """
    q = np.asarray(p, float) - SHIFT
    along = .86 * q[..., 2] + .5 * (q[..., 1] - .55)
    share = (smoothstep(.130, .325, along) * smoothstep(.36, .50, q[..., 1]))[..., None]
    body = q * [1.13, .86, .84]
    nape = NAPE - SHIFT
    head = np.array(q)
    # The muzzle behind the nose is drawn in by this much, evenly between the two heights of z.
    lo, hi, shorter = .518, .588, .032
    t = np.clip((q[..., 2] - lo) / (hi - lo), 0, 1)
    head[..., 2] = q[..., 2] - shorter * t
    head[..., 1] += young_lips(q)
    # A high, round forehead.
    head[..., 1] += .012 * smoothstep(.700, .760, q[..., 1]) * smoothstep(.47, .41, q[..., 2])
    head = nape * [1.13, .86, .84] + np.array([0, .018, .012]) + YOUNG_HEAD * (head - nape)
    return body + (head - body) * share + SHIFT


YOUNG_HEAD = 1.32


def export_skeleton(bones=None, reach=reach):
    """The exact author-to-export rest transform shared by the mesh and rig.

    Input is untransformed author-space landmarks, never an exported skeleton.
    Keeps the existing public skeleton() interface for sculpting and weights.
    """
    if bones is None:
        bones = skeleton()
    validate_rest(bones)
    return validate_rest({
        name: (reach(head), reach(tail), parent)
        for name, (head, tail, parent) in bones.items()
    })
