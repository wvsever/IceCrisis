"""AF-GLACIER-001: the glacier front and tongue in three levels."""
import os
import numpy as np
from . import glacier as gl
from .emit import F, LEVELS, _bounds, _emit, _tile_table, _write_json, grid_level, tile_metres
from .fracture import farthest, spread
from .lod import GridLod

GLACIER = "AF-GLACIER-001"


def make_glacier(t, profile, seed):
    p, masks, uv, info = gl.build_glacier(t, profile, seed)
    # row order runs towards +Z like the terrain, so winding is shared
    p, masks, uv = p[::-1], masks[::-1], uv[::-1]
    tile = 256 if profile.n > 1000 else 32
    g = GridLod(p.copy(), tile)
    scale = profile.lod_errors[0]
    weight = gl.local_weight(p, masks, info["faceRows"])
    # The front asks for finer shape, not finer masks: occlusion alone would keep every sample.
    g.build((.5 * scale, 2 * scale, 5.5 * scale), weight,
            masks[..., :3].astype(F) * np.array([1.2, .7, .8], F) / 255 * np.minimum(weight, 1)[..., None] ** F(.6))
    return g, masks, uv, info


def add_front(g, levels, face_rows, profile, seed):
    """The solid, broken front as closed shells inside the glacier tiles, one per level, and the error of each level with it."""
    blocks = gl.front_blocks(g.p[::-1], face_rows, g.s, 1.1 if profile.n > 1000 else 9.0, seed)
    rows = g.p.shape[0] - 1
    for k, level in enumerate(levels):
        gl.add_blocks(level, blocks, g.s, rows, tile_metres("af-glacial-ice"), k)
    changed = {gl.tile_of(q, g.s, rows) for q in blocks}; jobs = [(k, i) for k in (1, 2) for i, m in enumerate(levels[0]) if m.name.split("/")[1] in changed]
    surfaces = [np.concatenate([m.positions[m.indices] for m in level]) for level in levels]      # a shell may reach over the next tile
    def error(job):
        return farthest(levels[0][job[1]].positions, surfaces[job[0]])
    for (k, i), e in zip(jobs, spread(error, jobs)):
        levels[k][i].extras["geometricErrorMetres"] = round(e, 4)
    return len(blocks)
    return len(blocks)


def make(out, t, prof, seed, base, clock):
    """Write the asset into ``out`` and return its metadata."""
    g, masks, uvg, gi = make_glacier(t, prof, seed); n = g.normals()
    U = uvg.reshape(-1, 2)
    levels = [grid_level(g, k, GLACIER, lambda ix, iz: f"tile_{ix:02d}_{iz:02d}", "af-glacial-ice", masks,
                         lambda v: U[v], n, g.tile_errors(k)) for k in range(LEVELS)]
    gi["blocks"] = add_front(g, levels, gi["faceRows"], prof, seed)
    clock("glacier.mesh")
    files = _emit(out, GLACIER, "glacier", levels)
    info = {**base, "assetId": GLACIER, "files": files, "bounds": _bounds(levels), "tiles": _tile_table(levels), **gi,
            "maskChannels": {"R": "snow cover; 0 on crevasse walls, face and moraine debris", "G": "ambient occlusion; also darkened on moraines",
                             "B": "wetness/shore", "A": "ice thickness seen by light, relative: about 0.4 weathered crust, up to 1 in fresh breaks and deep crevasses, below 0.3 debris"}}
    _write_json(os.path.join(out, GLACIER, "glacier.json"), info)
    clock("glacier.write")
    return info
