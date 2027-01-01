#!/usr/bin/env python3
"""Render structure parts on the review islet with the real runtime, as they will look in a scene.

    python scenes/preview_structures.py --out DIR --part NAME [--part NAME ...] [--views front34,back34,...]
        [--light clear-daylight] [--size 960x540] [--lod 0|1|2] [--profile full] [--together 8]

With --together, --part may also be the ID of an asset, for all of its parts, and each picture shows up to that many
parts side by side, in the order in which they were asked for.

Builds only the named parts, composes AF-LANDSCAPE-003 from the uncommitted worktree and captures it. Land parts stand
on the level yard, water parts float beside it. DIR/captures holds one PNG per part and view. Textures are cached in
--cache by the hash of the code that makes them. A development tool: its revisions are incomplete assets.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCENE, YARD = "AF-LANDSCAPE-003", "AF-TERRAIN-002"
# name: yaw from the front in degrees (positive towards +X), elevation in degrees, distance as a multiple of the framing distance
VIEWS = {"front34": (38, 11, 1.0), "back34": (215, 14, 1.0), "front": (0, 5, 1.0), "side": (90, 5, 1.0), "left": (270, 5, 1.0),
         "aerial": (50, 38, 1.05), "near": (30, 4, .42), "nearback": (205, 6, .42), "far": (30, 3, 4.0)}


def run(command, cwd, **environment):
    env = {**os.environ, "PYTHONDONTWRITEBYTECODE": "1", "PYTHONPATH": str(ROOT / "contracts"), "AF_PYTHON": sys.executable, **environment}
    done = subprocess.run([str(part) for part in command], cwd=cwd, env=env, capture_output=True, text=True)
    if done.returncode:
        sys.exit(f"failed: {' '.join(map(str, command))}\n{done.stdout[-3000:]}{done.stderr[-5000:]}")
    return done.stdout


def layout_for(built: Path, wanted: list[str], views: list[str], lod: int | None) -> tuple[dict, dict]:
    """A scene layout with the parts side by side and a camera per part and view; also what was built of each part."""
    base = json.loads((ROOT / "scenes" / "AF-LANDSCAPE-001.layout.json").read_text(encoding="utf-8"))
    parts = {}
    for folder in sorted(built.iterdir()):
        for info in folder.glob("*.json") if folder.is_dir() else ():
            meta = json.loads(info.read_text(encoding="utf-8"))
            if meta["assetId"] != YARD:
                parts |= {entry["part"]: {**entry, "assetId": meta["assetId"]} for entry in meta["parts"]}
    placements, cameras, land_x = [], [], 0.0
    land = [parts[n] for n in wanted if parts[n]["kind"] == "land"]
    gap, width = 9.0, sum(p["bounds"][1][0] - p["bounds"][0][0] + 9.0 for p in land)
    land_x, water_x = -width / 2, 0.0
    for name in wanted:
        entry = parts[name]; low, high = entry["bounds"]
        if entry["kind"] == "land":
            x, y, z = land_x + high[0] + gap / 2, 2.5, 0.0
            land_x += high[0] - low[0] + gap
        else:
            x, y, z = water_x + high[0], 0.0, -420.0
            water_x += high[0] - low[0] + 220
        placements.append({"id": name, "assetId": entry["assetId"], "part": name, "x": round(x, 3), "y": y, "z": z, "yawDegrees": 180})   # the front towards the sun
        bottom = max(low[1], 0.0)
        centre = [x - (low[0] + high[0]) / 2, y + (bottom + high[1]) / 2, z - (low[2] + high[2]) / 2]
        half = [(high[0] - low[0]) / 2, (high[1] - bottom) / 2, (high[2] - low[2]) / 2]
        for view in views:
            yaw, up, times = VIEWS[view]; a, e = math.radians(yaw), math.radians(up)
            across = abs(half[0] * math.cos(a)) + abs(half[2] * math.sin(a))
            depth = abs(half[0] * math.sin(a)) + abs(half[2] * math.cos(a))
            fov = 34; t = math.tan(math.radians(fov / 2))
            tall = half[1] * math.cos(e) + depth * math.sin(e)
            distance = (max(across / (t * 16 / 9), tall / t) * 1.12) * times + depth * min(times, 1.0)
            position = [centre[0] - distance * math.sin(a) * math.cos(e), centre[1] + distance * math.sin(e),
                        centre[2] + distance * math.cos(a) * math.cos(e)]
            position[1] = max(position[1], y + 1.7)
            cameras.append({"id": f"{name}--{view}".replace("--", "-"), "purpose": f"{name}, {view}", "position": [round(v, 3) for v in position],
                            "target": [round(v, 3) for v in centre], "verticalFovDegrees": fov, "near": 0.15, "far": 14000})
    switch = {None: [60, 250], 0: [1e6, 2e6], 1: [.001, 1e6], 2: [.001, .002]}[lod]
    policy = {"maxErrorPixels": 1.5 if lod is None else 1e9, "referenceHeightPixels": 1080, "referenceVerticalFovDegrees": 50}
    return parts, {
        "schemaVersion": 1, "kind": "scene-layout", "sceneId": SCENE, "title": "Structure review",
        "origin": "Centre of the review islet; sea level is Y = 0", "extent": {"min": [-3000, -100, -3000], "max": [3000, 600, 3000]},
        "lodPolicies": [{"id": "ground", **policy, "maxErrorPixels": 2, "minSwitchDistancesMetres": [300, 900]},
                        {"id": "structure", **policy, "minSwitchDistancesMetres": switch}],
        "tileSets": [{"assetId": YARD, "idPrefix": "ground", "lodPolicy": "ground"}],
        "structures": {"lodPolicy": "structure", "maxGroundRangeMetres": 3, "placements": placements},
        "cameras": cameras, "lighting": base["lighting"], "clearanceAnchors": [{"id": "yard", "terrainAnchor": "yard", "radiusMetres": 1}],
        "adapters": base["adapters"], "limitations": ["Development preview; not a reference scene."],
    }


def grouped_layout(layout: dict, parts: dict, wanted: list[str], count: int) -> list[list[str]]:
    """Put the parts of a layout in groups with one camera each: land parts in rows on the yard, water parts beside it."""
    groups, cameras = [], []
    for kind in ("land", "water"):
        names = [n for n in wanted if parts[n]["kind"] == kind]
        groups += [names[i:i + count] for i in range(0, len(names), count)]
    x, z, far, water, where = -72.0, 27.0, 0.0, 0.0, {}
    for number, names in enumerate(groups, 1):
        size = {n: [b - a for a, b in zip(*parts[n]["bounds"])] for n in names}; gap = .5 + .12 * max(s[0] for s in size.values())
        wide, deep = sum(s[0] + gap for s in size.values()), max(s[2] for s in size.values())
        tall = max(parts[n]["bounds"][1][1] for n in names); land = parts[names[0]]["kind"] == "land"
        if land:
            if x > -72 and x + wide > 72:
                x, z, far = -72.0, z - far - 3, 0.0
            left, middle, y = x, z - deep / 2, 2.5; x, far = x + wide + 3, max(far, deep)
            if middle - deep / 2 < -31 or wide > 144:
                sys.exit("the parts do not fit on the islet; ask for fewer at a time")
        else:
            left, middle, y = water, -420.0, 0.0; water += wide + 60
        centre = [left + wide / 2, y + tall * .45, middle]
        for n in names:                                        # turned by 180 degrees: the front towards the camera and the sun
            low, high = parts[n]["bounds"]; where[n] = (left + gap / 2 + high[0], middle + (low[2] + high[2]) / 2); left += size[n][0] + gap
        up = math.radians(13 if land else 8); t = math.tan(math.radians(17))
        distance = max(wide / 2 / (t * 16 / 9), (tall / 2 * math.cos(up) + deep / 2 * math.sin(up)) / t) * 1.04 + deep / 2
        cameras.append({"id": f"group-{number:02d}", "purpose": ", ".join(names)[:200], "target": [round(v, 3) for v in centre], "verticalFovDegrees": 34, "near": 0.15, "far": 14000,
                        "position": [round(centre[0], 3), round(centre[1] + distance * math.sin(up), 3), round(centre[2] + distance * math.cos(up), 3)]})
    for item in layout["structures"]["placements"]:
        item["x"], item["z"] = (round(v, 3) for v in where[item["id"]])
    layout["cameras"] = cameras
    return groups


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0], allow_abbrev=False)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--part", required=True, action="append")
    parser.add_argument("--views", default="front34,back34")
    parser.add_argument("--light", default="clear-daylight")
    parser.add_argument("--size", default="960x540")
    parser.add_argument("--profile", choices=("fixture", "full"), default="full")
    parser.add_argument("--lod", type=int, choices=(0, 1, 2), help="force one level of detail")
    parser.add_argument("--together", type=int, metavar="N", help="show up to N parts in each picture")
    parser.add_argument("--cache", type=Path, default=Path("/tmp/af-preview-cache"))
    a = parser.parse_args()
    out, views, python = a.out.resolve(), a.views.split(","), sys.executable
    unknown = set(views) - VIEWS.keys()
    if unknown:
        parser.error(f"unknown views {sorted(unknown)}; choose from {', '.join(VIEWS)}")
    if out.is_relative_to(ROOT.parent) or a.cache.resolve().is_relative_to(ROOT.parent):
        parser.error("--out and --cache must be outside the repository")
    if out.exists():
        if any(out.iterdir()) and not (out / "preview.layout.json").exists():
            parser.error(f"{out} is not empty and not an earlier preview")
        shutil.rmtree(out)
    out.mkdir(parents=True)
    sys.path[:0] = [str(ROOT / "producer")]
    from af_producer.structures.assets import MODULES, parts_of
    owner = {}
    for asset in MODULES:
        try:
            owner |= {p.name: asset for p in parts_of(asset)}
        except Exception as error:                             # someone may be working on another module
            print(f"note: {asset} does not load: {error}", file=sys.stderr)
    if a.together is not None:
        if a.together < 1:
            parser.error("--together must be at least 1")
        a.part = list(dict.fromkeys(n for p in a.part for n in ([x for x in owner if owner[x] == p] if p in MODULES else [p])))
    missing = [n for n in a.part if n not in owner]
    if missing:
        parser.error(f"unknown parts {missing}; choose from {', '.join(owner)}")
    cached, code = {}, ROOT / "producer" / "af_producer"
    for name, module, sources in (("materials", "af_producer.materials", ["materials*.py"]),
                                  ("surfaces", "af_producer.structures.textures", ["materials.py", "materials_[np]*.py", "structures/textures*.py", "structures/surfaces.py"])):
        digest = hashlib.sha256(b"".join(f.read_bytes() for pattern in sources for f in sorted(code.glob(pattern)))).hexdigest()[:12]
        target = cached[name] = a.cache / a.profile / f"{name}-{digest}"
        if not (target / "materials.json").exists():
            scratch = target.with_name(f"{name}.{os.getpid()}")
            run([python, "-m", module, "--profile", a.profile, "--out", scratch], ROOT / "producer")
            try:
                scratch.rename(target)
            except OSError:                                    # another preview was first
                shutil.rmtree(scratch)
    built = out / "built"
    chosen = [x for asset in sorted({owner[n] for n in a.part}) for x in ("--asset", asset)] + [x for n in a.part for x in ("--part", n)]
    print(run([python, "-m", "af_producer.structures", "--profile", a.profile, "--out", built, "--asset", YARD, *chosen], ROOT / "producer"), end="")
    layout = out / "preview.layout.json"
    parts, scene = layout_for(built, a.part, views, a.lod)
    if a.together:
        for number, names in enumerate(grouped_layout(scene, parts, a.part, a.together), 1):
            print(f"group-{number:02d}, left to right: {', '.join(names)}")
    layout.write_text(json.dumps(scene, indent=1), encoding="utf-8")
    commit = run(["git", "rev-parse", "HEAD"], ROOT).strip()
    composed = json.loads(run([python, "-m", "af_scenes", "compose", "--layout", layout, "--built", built, "--materials", cached["materials"],
                               "--surfaces", cached["surfaces"], "--commit", commit, "--store", out / "store", "--registry", out / "registry.json",
                               "--profile", a.profile, "--dirty"], ROOT / "scenes"))
    run(["node", ROOT / "runtime" / "tools" / "package.mjs", "--store", out / "store", "--registry", out / "registry.json", "--scene", SCENE,
         "--revision", composed["revision"], "--out", out / "package"], ROOT / "runtime")
    width, height = a.size.split("x")
    print(run(["xvfb-run", "-a", "-s", f"-screen 0 {width}x{height}x24", "node", "tools/preview.mjs", "--package", out / "package", "--out", out / "captures",
               "--profiles", a.light, "--size", a.size], ROOT / "runtime"), end="")
    for extra in ("store", "package"):
        shutil.rmtree(out / extra)
    print(f"images: {out / 'captures'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
