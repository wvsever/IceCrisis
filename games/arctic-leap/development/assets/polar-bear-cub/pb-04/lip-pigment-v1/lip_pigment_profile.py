"""Controlled lip pigment experiment; no geometry or roughness change."""
import hashlib
import numpy as np


def pigment(color):
    src = np.asarray(color)
    if src.ndim != 3 or src.shape[0] != src.shape[1] or src.shape[2] != 3 or src.dtype != np.uint8 or src.shape[0] < 128:
        raise ValueError("Expected square RGB8 facial atlas")
    size = src.shape[0]
    # The producer's patch("lip") is column 2, row 1 in a 3x2 atlas,
    # where image row zero corresponds to UV v=1. Use a smooth guard
    # inside the lip cell, outside the actual sampled .12.. .88 inset.
    y,x = (np.mgrid[:size,:size]+.5)/size
    u,v = 3*x-2, 2*(1-y)-1
    edge = np.minimum(np.minimum(u,1-u),np.minimum(v,1-v))
    weight = np.clip((edge-.04)/.07,0,1)
    weight = weight*weight*(3-2*weight)
    # Dark, restrained brown-gray pigment: increase existing encoded
    # values by at most 35%, preserving fine procedural variation.
    # This is an appearance hypothesis, not a measured Frost color.
    delta = np.minimum(src.astype(float)*.35, 12.)*weight[...,None]
    out = np.minimum(np.rint(src.astype(float)+delta),255).astype(np.uint8)
    changed = np.any(out!=src,axis=2)
    if not changed.any() or np.any(changed & (edge<=.04)):
        raise ValueError("Lip pigment mask did not remain isolated")
    return out, {"changedTexels":int(changed.sum()),
                 "maxChannelDelta":int(np.max(out.astype(int)-src.astype(int))),
                 "outsideMaskUnchanged":True,
                 "beforeSha256":hashlib.sha256(src.tobytes()).hexdigest(),
                 "afterSha256":hashlib.sha256(out.tobytes()).hexdigest()}


def wrap(original, record):
    def atlas(size=512):
        color,orm=original(size)
        result,details=pigment(color)
        record.update(details)
        return result,orm
    return atlas
