"""Joints of the young polar bear and the landmarks that its surface and its clips share."""
import numpy as np

SHIFT = np.array([0, 0, -.10])  # keeps the ground origin under the middle of the body


def at(x, y, z):
    return np.array([x, y, z], float) + SHIFT


SHOULDER, ELBOW, WRIST, FBALL, FTOE = (at(.103, .455, .175), at(.128, .295, .105), at(.118, .088, .150),
                                       at(.118, .026, .228), at(.118, .020, .290))
HIP, KNEE, ANKLE, HBALL, HTOE = (at(.098, .450, -.255), at(.128, .282, -.155), at(.118, .092, -.305),
                                 at(.118, .026, -.185), at(.118, .020, -.123))
TOES = (-.048, -.025, 0, .025, .048)
EYE, EYE_R = at(.0590, .6975, .4995), .0152


def skeleton():
    b = {"root": (np.zeros(3), np.array([0, 0, .2]), None),
         "body": (at(0, .49, -.07), at(0, .49, .05), "root"),
         "pelvis": (at(0, .50, -.08), at(0, .50, -.30), "body"),
         "tail": (at(0, .525, -.355), at(0, .475, -.40), "pelvis"),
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
        b["ear." + side] = (at(.074, .740, .390) * f, at(.086, .800, .393) * f, "head")
        b["lid." + side] = (EYE * f, (EYE + [0, .006, .010]) * f, "head")
        b["lidlow." + side] = (EYE * f, (EYE + [0, -.006, .010]) * f, "head")
        b["scapula." + side] = (at(.075, .580, .130) * f, SHOULDER * f, "chest")
        b["upperarm." + side] = (SHOULDER * f, ELBOW * f, "scapula." + side)
        b["forearm." + side] = (ELBOW * f, WRIST * f, "upperarm." + side)
        b["paw." + side] = (WRIST * f, FBALL * f, "forearm." + side)
        b["fingers." + side] = (FBALL * f, FTOE * f, "paw." + side)
        b["ham." + side] = (at(.085, .480, -.320) * f, at(.095, .380, -.350) * f, "pelvis")
        b["thigh." + side] = (HIP * f, KNEE * f, "pelvis")
        b["shin." + side] = (KNEE * f, ANKLE * f, "thigh." + side)
        b["foot." + side] = (ANKLE * f, HBALL * f, "shin." + side)
        b["toes." + side] = (HBALL * f, HTOE * f, "foot." + side)
    return b


# Joints that surfaces attach to by hand instead of by distance.
ATTACHED = ("root", "tongue", "lid", "lidlow", "belly", "ham")
RADII = {"body": .16, "pelvis": .16, "tail": .035, "chest": .155, "neck1": .115, "neck2": .110, "head": .100,
         "jaw": .026, "ear": .024, "scapula": .085, "upperarm": .080, "forearm": .062, "paw": .054,
         "fingers": .040, "thigh": .095, "shin": .064, "foot": .054, "toes": .040}


def side_of(name):
    return {"L": 1, "R": -1}.get(name.rpartition(".")[2], 0) if "." in name else 0
