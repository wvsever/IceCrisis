"""PB-06: stable author-space bear rig interface and review diagnostics.

No Blender dependency, runtime physics or asset publication. Measurements are
for rig review, not anatomical acceptance or limits on game motion.
"""
import numpy as np

VERSION = "1.0.0"
PARENTS = {
    "root": None, "body": "root", "pelvis": "body", "tail": "pelvis",
    "chest": "body", "neck1": "chest", "neck2": "neck1", "head": "neck2",
    "jaw": "head", "tongue": "jaw", "belly": "body",
}
for side in ("L", "R"):
    for name, parent in (
        ("ear", "head"), ("lid", "head"), ("lidlow", "head"),
        ("scapula", "chest"), ("upperarm", "scapula." + side),
        ("forearm", "upperarm." + side), ("paw", "forearm." + side),
        ("fingers", "paw." + side), ("ham", "pelvis"), ("thigh", "pelvis"),
        ("shin", "thigh." + side), ("foot", "shin." + side),
        ("toes", "foot." + side),
    ):
        PARENTS[name + "." + side] = parent

CHAINS = {
    end + side: tuple(name + "." + side for name in names)
    for side in ("L", "R")
    for end, names in (
        ("F", ("upperarm", "forearm", "paw", "fingers")),
        ("H", ("thigh", "shin", "foot", "toes")),
    )
}
SECONDARY = ("belly", "ham.L", "ham.R", "tail", "ear.L", "ear.R")
CLIPS = ("idle", "walk", "run", "gallop", "crouch", "launch", "airborne",
         "catch", "land", "swim", "climb")
ATOL = 1e-8  # numerical author-space tolerance, not anatomical target


def validate_rest(bones):
    """Fail closed on incompatible topology, undefined landmarks or broken chains."""
    if set(bones) != set(PARENTS):
        raise ValueError("PB-06 joint inventory differs from rig interface v" + VERSION)
    seen = set()
    for name, (head, tail, parent) in bones.items():
        if parent != PARENTS[name] or (parent is not None and parent not in seen):
            raise ValueError(f"{name}: incompatible parent or evaluation order")
        for point in (head, tail):
            if np.shape(point) != (3,) or not np.isfinite(point).all():
                raise ValueError(f"{name}: non-finite or invalid landmark")
        if np.linalg.norm(np.asarray(tail) - head) <= ATOL:
            raise ValueError(f"{name}: degenerate segment")
        seen.add(name)
    for chain in CHAINS.values():
        for upstream, downstream in zip(chain, chain[1:]):
            if not np.allclose(bones[upstream][1], bones[downstream][0], atol=ATOL, rtol=0):
                raise ValueError(f"{upstream}/{downstream}: disconnected rest chain")
    return bones


def landmarks(bones):
    """Copy the current rest-space attachment interface; no duplicated coordinates."""
    validate_rest(bones)
    return {
        "version": VERSION,
        "units": "metres",
        "axes": "+X left, +Y up, +Z forward",
        "joints": {name: {"parent": parent, "head": np.asarray(head).tolist(),
                          "tail": np.asarray(tail).tolist()}
                   for name, (head, tail, parent) in bones.items()},
        "paw_chains": {name: list(chain) for name, chain in CHAINS.items()},
        "secondary": list(SECONDARY),
        "clips": list(CLIPS),
    }


def pose_diagnostics(bones, pose):
    """Measure continuity and rotations; scapular and soft-tissue offsets are intentional."""
    if set(pose.pos) != set(bones) or set(pose.rot) != set(bones):
        raise ValueError("incomplete pose")
    max_rotation_error = 0.
    for name in bones:
        rot = np.asarray(pose.rot[name])
        pos = np.asarray(pose.pos[name])
        if rot.shape != (3, 3) or pos.shape != (3,) or not np.isfinite(rot).all() or not np.isfinite(pos).all():
            raise ValueError(f"{name}: invalid pose")
        max_rotation_error = max(max_rotation_error,
                                 float(np.max(np.abs(rot.T @ rot - np.eye(3)))),
                                 abs(float(np.linalg.det(rot)) - 1.))
    paws = {}
    for name, chain in CHAINS.items():
        gaps = [float(np.linalg.norm(pose.point(a, bones[a][1]) - pose.pos[b]))
                for a, b in zip(chain, chain[1:])]
        tip = chain[-1]
        paws[name] = {"max_joint_gap_m": max(gaps),
                      "ball_m": np.asarray(pose.pos[tip]).tolist(),
                      "tip_m": pose.point(tip, bones[tip][1]).tolist()}
    return {"max_rotation_error": max_rotation_error, "paws": paws}


def skin_diagnostics(names, weights, bones):
    """Validate exported four-influence skin semantics; do not modify weights."""
    w = np.asarray(weights, dtype=float)
    if (len(set(names)) != len(names) or not set(names) <= set(bones)
            or w.ndim != 2 or w.shape[1] != len(names) or not len(w)
            or not np.isfinite(w).all() or (w < 0).any()):
        raise ValueError("invalid joint weights")
    totals = np.abs(w.sum(axis=1) - 1.)
    counts = np.count_nonzero(w, axis=1)
    if (totals > 1e-6).any() or (counts > 4).any():
        raise ValueError("unnormalized or over-influenced skin")
    return {"vertices": len(w), "max_weight_error": float(totals.max()),
            "max_influences": int(counts.max())}
