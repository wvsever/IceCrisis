"""AF-SEAICE-001: floes, brash and icebergs in three levels, and where the sea carries them."""
import os
from . import seaice as si
from .emit import Clock, _emit, _write_json, tile_metres

SEAICE = "AF-SEAICE-001"


def meshes(out, prof, seed):
    """Write the parts, which do not depend on the terrain; returns (file records, table of parts, clock stages)."""
    clock = Clock()
    levels, table = si.build_seaice(prof, seed, tile_metres("af-sea-ice")); clock("seaice.build")
    files = _emit(out, SEAICE, "seaice", levels); clock("seaice.write")
    return files, table, clock.stages


def finish(out, t, made, prof, seed, base, clock):
    """Place the parts on the water of terrain ``t`` and write the metadata."""
    files, table, stages = made
    place = si.place_floes(t, table, seed, (1500, 2400) if prof.n > 1000 else (60, 40))
    info = {**base, "assetId": SEAICE, "files": files, "floes": table, "placements": place,
            "placementConvention": "Origin at the waterline; rotate yaw about +Y, uniform scale, translate to (x, 0, z).",
            "clearChannelHalfWidthMetres": si.CHANNEL_HALF_WIDTH}
    _write_json(os.path.join(out, SEAICE, "seaice.json"), info); clock.stages += stages; clock("seaice.place")
    return info
