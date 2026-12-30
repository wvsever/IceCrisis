"""AF-MATERIAL-002: seamless surface sets for structures (stub)."""
import argparse
import hashlib
import json
from pathlib import Path
import numpy as np
from ..materials_png import encode_png
from .surfaces import SURFACES

ASSET_ID = "AF-MATERIAL-002"
PROFILES = {"fixture": 128, "full": 1024}


def write_library(out, profile="full", seed=11):
    out, n, items = Path(out), PROFILES[profile], []
    for index, (name, tile) in enumerate(SURFACES):
        if tile is None:
            continue
        flat = lambda *c: np.broadcast_to(np.array(c, np.uint8), (n, n, len(c))).copy()
        maps = {"baseColor": encode_png(flat(200, 200, 200), srgb=True), "normal": encode_png(flat(128, 128, 255)),
                "orm": encode_png(flat(255, 170, 0)), "paint": encode_png(flat(255, 255, 255))}
        record = {}
        for key, data in maps.items():
            path = out / name / f"{key}.png"; path.parent.mkdir(parents=True, exist_ok=True); path.write_bytes(data)
            record[key] = {"path": f"{name}/{key}.png", "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}
        items.append({"name": name, "surfaceIndex": index, "tileMetres": tile, "resolution": n, "maps": record})
    meta = {"schemaVersion": 1, "assetId": ASSET_ID, "profile": profile, "seed": seed, "materials": items}
    (out / "materials.json").write_text(json.dumps(meta, sort_keys=True), encoding="utf-8")
    return meta


if __name__ == "__main__":
    ap = argparse.ArgumentParser(prog="af_producer.structures.textures")
    ap.add_argument("--profile", choices=sorted(PROFILES), default="full")
    ap.add_argument("--seed", type=int, default=11)
    ap.add_argument("--out", required=True)
    a = ap.parse_args(); write_library(a.out, a.profile, a.seed)
