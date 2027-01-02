"""Turns built assets and a layout into stored revisions and the resolved scene descriptor."""

from __future__ import annotations

import bisect
import importlib.metadata
import math
import platform
import tempfile
import zlib
from pathlib import Path
from typing import Any

from af_contracts import build, canonical
from af_contracts.errors import ContractError
from af_contracts.receipts import load_source_receipts

from .built import BuiltAsset, BuiltMaterials, pixel_scale
from .layout import placed_parts

ROOT = Path(__file__).resolve().parents[2]
PROFILES = ("fixture", "full")
TERRAIN, GLACIER, SEAICE, MATERIAL, LIGHT = (
    "AF-TERRAIN-001", "AF-GLACIER-001", "AF-SEAICE-001", "AF-MATERIAL-001", "AF-LIGHT-001")
HOUSES, PLATFORMS, SHIPS, PROPS, LANDMARK = ("AF-HOUSE-001", "AF-PLATFORM-001", "AF-SHIP-001", "AF-PROP-001", "AF-LANDMARK-001")
ITEMS = {"AF-ROCK-001": "Boulders, ledges, arches, sea stacks and cairns", "AF-ICEFORM-001": "Ice blocks, spires, arches and walls, and built snow",
         "AF-PLANT-001": "Trees, shrubs, grass and dead wood in winter", "AF-PROP-002": "Camps, stores and supplies",
         "AF-COURSE-001": "Barriers, gates, ramps, buoys and other marks of a course", "AF-RUIN-001": "Old stone and timber to climb, cross, open and solve",
         "AF-STATION-001": "Research station: modules, power, antennas and pipes",
         "AF-SEAICE-002": "Broken edges and pressure ridges that follow the outline of a floe",
         "AF-ROAD-001": "Bridges, causeways, guard walls, marker stones and snow cuttings of Norwegian roads"}
DEFINED = {"AF-HOUSE-002": "Generated Norwegian and Greenlandic houses", "AF-STATION-002": "Generated research stations: modules, halls, outposts",
           "AF-HARBOUR-001": "Quays and bridges made from structure definitions",
           "AF-OFFICE-001": "Office buildings made from structure definitions",
           "AF-INDUSTRY-001": "Halls, silos, tank farms and process plant made from structure definitions",
           "AF-SHIP-002": "Ships and boats made from structure definitions",
           "AF-NATURE-001": "Arrangements of rock, ice, snow and plants made from structure definitions"}
RIDGES, ROADS = "AF-SEAICE-002", "AF-ROAD-001"
STRUCTURES = (HOUSES, PLATFORMS, SHIPS, PROPS, LANDMARK, *ITEMS, *DEFINED)
YARD, SKERRIES = GROUNDS = "AF-TERRAIN-002", "AF-TERRAIN-003"
SURFACES = "AF-MATERIAL-002"
STRUCTURE_MATERIAL = "af-structure"
# The glacier is fitted to the synthetic terrain and floes are placed on its water.
SOURCES = {
    TERRAIN: ("SRC-AF-SYNTHETIC-TERRAIN-001",),
    GLACIER: ("SRC-AF-SYNTHETIC-GLACIER-001", "SRC-AF-SYNTHETIC-TERRAIN-001"),
    SEAICE: ("SRC-AF-SYNTHETIC-SEAICE-001", "SRC-AF-SYNTHETIC-TERRAIN-001"),
    MATERIAL: ("SRC-AF-POLYHAVEN-MARBLE-CLIFF-05", "SRC-AF-PROCEDURAL-MATERIALS-002"),
    LIGHT: ("SRC-AF-ORIGINAL-LIGHTING-001",),
    **{asset_id: ("SRC-AF-PROCEDURAL-STRUCTURES-001",) for asset_id in (*STRUCTURES, YARD, SURFACES)},
    SKERRIES: ("SRC-AF-KARTVERKET-ATLANTIC-ROAD-001", "SRC-AF-PROCEDURAL-STRUCTURES-001"),
    ROADS: ("SRC-AF-KARTVERKET-ATLANTIC-ROAD-001", "SRC-AF-KARTVERKET-STORSEISUNDET-001", "SRC-AF-PROCEDURAL-STRUCTURES-001"),
}
TITLES = {
    TERRAIN: "Synthetic Greenland-inspired fjord terrain", GLACIER: "Synthetic tidewater glacier front and tongue",
    SEAICE: "Synthetic sea-ice floes, brash and icebergs", MATERIAL: "Procedural rock, snow, sea-ice and glacial-ice materials",
    LIGHT: "Lighting recipes for the reference fjord",
    HOUSES: "Greenlandic and Norwegian timber houses", PLATFORMS: "Offshore drilling platforms", SHIPS: "Moored and anchored ships",
    PROPS: "Harbour, storage and settlement scenery", LANDMARK: "Head office with its car park, and the plants round it", YARD: "Review islet for single objects",
    SKERRIES: "Skerries of the Atlantic road near Storseisundet",
    SURFACES: "Procedural painted wood, steel, concrete and other structure surfaces", **ITEMS, **DEFINED,
}
LICENCE = {"name": "Original project work; no public licence has been granted", "attribution": "IceCrisis Arctic Factory"}
LIMITATIONS = {
    TERRAIN: ["Original synthetic relief, not surveyed geography.", "Open at the outer edges of the extent."],
    GLACIER: ["Artistic shape, not a real glacier.", "Open where the ice meets the rock and at the landscape edge."],
    SEAICE: ["Not a replacement for the approved floe model.", "Freeboard and distribution are artistic estimates."],
    MATERIAL: ["Rock albedo, roughness ranges and most scalars are artistic estimates; materials.json marks them."],
    LIGHT: ["Illuminance, luminance and haze are artistic estimates, not measurements."],
    **{asset_id: ["Generic original designs; not a real building, vessel or installation, and not engineering data.",
                  "Static scenery without collision geometry; that belongs to the games."] for asset_id in STRUCTURES},
    LANDMARK: ["An artistic reading of a real office without its names, numbers or signs; sizes are estimates and nothing was measured.",
               "Static scenery without collision geometry; that belongs to the games."],
    ROADS: ["The lines of bridge_storseisundet and bridge_atlantic_* follow height data of Kartverket, CC BY 4.0, changed; name Kartverket wherever they are used.",
            "All other shapes and sizes are estimates after photographs, not engineering data.", "Static scenery without collision geometry; that belongs to the games."],
    YARD: ["Review ground only; not part of any landscape."],
    SKERRIES: ["From height data of Kartverket, CC BY 4.0, changed: turned, reduced to 4 m and smoothed; name Kartverket wherever it is used.",
               "Relief finer than 4 m, snow and everything under water are invented. Houses and car parks are left out.", "Open at the outer edges of the extent."],
    SURFACES: ["Colours, wear and roughness are artistic estimates."],
}
VIEW_DISTANCES = "Intended view distances put the measured LOD error at one pixel for 1080 lines and a 50 degree field of view."
ONLY_PLACED = "Holds only the parts that one scene places, not the whole asset."
DIRTY = "Built from a worktree with uncommitted changes, so the recorded commit does not identify the exact input."
IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]


def switch_distances(errors: list[float], policy: dict[str, Any]) -> list[float]:
    """Distances where lod<i> gives way to lod<i+1>, from the measured errors of one part."""
    minimum = policy["minSwitchDistancesMetres"]
    if len(minimum) != len(errors) - 1:
        raise ContractError(f"LOD policy {policy['id']}: {len(errors)} levels need {len(errors) - 1} minimum distances")
    scale = pixel_scale(policy["referenceHeightPixels"], policy["referenceVerticalFovDegrees"]) / policy["maxErrorPixels"]
    result: list[float] = []
    for floor, error in zip(minimum, errors[1:]):
        result.append(max(floor, math.ceil(error * scale - 1e-6), result[-1] + 1 if result else 0))
    return result


def lod_policy(errors: list[float], policy: dict[str, Any]) -> dict[str, Any]:
    if len(errors) == 1:
        return {"type": "fixed", "level": 0}
    return {"type": "distance", "switchDistancesMetres": switch_distances(errors, policy)}


def centreline(terrain_meta: dict[str, Any]):
    """x of the channel centre as a function of z, interpolated in the producer's published table."""
    table = sorted((z, x) for x, z in terrain_meta["centreline"])
    keys = [z for z, _ in table]

    def at(z: float) -> float:
        if not keys[0] <= z <= keys[-1]:
            raise ContractError(f"z {z} is outside the published centreline")
        i = min(max(bisect.bisect_right(keys, z), 1), len(keys) - 1)
        (z0, x0), (z1, x1) = table[i - 1], table[i]
        return x0 + (x1 - x0) * (z - z0) / (z1 - z0)
    return at


def place_floes(layout: dict[str, Any], seaice: BuiltAsset, terrain_meta: dict[str, Any]) -> list[dict[str, Any]]:
    """Explicit floes first, then drift floes that touch neither them nor a keep-out circle."""
    spec, axis = layout["floes"], centreline(terrain_meta)
    radius = {floe["part"]: floe["radiusMetres"] for floe in seaice.meta["floes"]}
    placed = []
    for floe in spec["explicit"]:
        if floe["part"] not in radius:
            raise ContractError(f"floe {floe['id']}: part {floe['part']!a} was not built")
        placed.append({**floe, "yaw": math.radians(floe["yawDegrees"]), "r": radius[floe["part"]] * floe["scale"], "explicit": True})
    for i, a in enumerate(placed):
        for b in placed[:i]:
            if math.hypot(a["x"] - b["x"], a["z"] - b["z"]) < (a["r"] + b["r"]) * 0.8:  # floes are not round
                raise ContractError(f"floes {b['id']} and {a['id']} overlap")
    if spec["drift"] == "producer":
        blocked = [(c["x"], c["z"], c["radiusMetres"]) for c in spec["keepOut"]] + [(f["x"], f["z"], f["r"]) for f in placed]
        for index, item in enumerate(seaice.meta["placements"]):
            r = radius[item["part"]] * item["scale"]
            if all(math.hypot(item["x"] - x, item["z"] - z) >= r + other for x, z, other in blocked):
                placed.append({"id": f"floe-{index:04d}", "part": item["part"], "x": item["x"], "z": item["z"],
                               "yaw": item["yawRadians"], "scale": item["scale"], "r": r, "explicit": False})
    half = spec["clearChannelHalfWidthMetres"]
    for floe in placed:
        gap = abs(floe["x"] - axis(floe["z"])) - floe["r"]
        # The table is interpolated at 100 m steps; the producer itself keeps the exact distance.
        if half and gap < half - (0 if floe["explicit"] else 1):           # 0: no boats in this scene
            raise ContractError(f"{floe['id']}: reaches {half - gap:.1f} m into the clear channel")
    return placed


def place_structures(layout: dict[str, Any], assets: dict[str, BuiltAsset], built: Path, ground: str,
                     floes: list[dict[str, Any]] = ()) -> list[dict[str, Any]]:
    """Fixed heights as given; "ground" is the highest LOD0 ground under the footprint, "floe" the lower ice, "beside" the level of another part."""
    spec, surface, placed = layout["structures"], None, []
    for item in spec["placements"]:
        asset = assets.get(item["assetId"])
        entry = next((part for part in asset.meta["parts"] if part["part"] == item["part"]), None) if asset else None
        if entry is None:
            raise ContractError(f"structure {item['id']}: part {item['assetId']}/{item['part']} was not built")
        yaw, y = math.radians(item["yawDegrees"]), item["y"]
        if y in ("ground", "floe"):
            from .clearance import asset_surface, scene_surfaces  # needs NumPy
            if y == "floe":                                            # broken ice sinks into uneven ice and bridges its cracks
                if item["assetId"] != RIDGES:
                    raise ContractError(f"structure {item['id']}: only parts of {RIDGES} lie on a floe")
                near = [floe for floe in floes if math.hypot(floe["x"] - item["x"], floe["z"] - item["z"]) < floe["r"]]
                if not near:
                    raise ContractError(f"structure {item['id']}: there is no floe at its place")
                under = scene_surfaces({"instances": [{"assetId": SEAICE, "node": f"{SEAICE}/{floe['part']}", "matrix": _matrix(floe)} for floe in near]}, built)[SEAICE]
            elif surface is None:
                surface = asset_surface(built, ground)
            if y == "ground":
                under = surface
            (x0, _, z0), (x1, _, z1) = entry["groundFootprint"] if "groundFootprint" in entry else entry["bounds"]
            steps = [i / 4 for i in range(5)]
            heights = [under.top(item["x"] + x * math.cos(yaw) + z * math.sin(yaw), item["z"] - x * math.sin(yaw) + z * math.cos(yaw))
                       for x in (x0 + (x1 - x0) * i for i in steps) for z in (z0 + (z1 - z0) * i for i in steps)]
            if y == "floe" and min(heights) < -0.5:
                raise ContractError(f"structure {item['id']}: reaches over the edge of the floe")
            if y == "ground" and max(heights) - min(heights) > spec["maxGroundRangeMetres"]:
                raise ContractError(f"structure {item['id']}: the ground under it varies by {max(heights) - min(heights):.1f} m")
            level = max(heights) if y == "ground" else sorted(heights)[len(heights) // 4]
            y = round(level + item.get("lift", 0), 3)
        elif y == "beside":
            host = next((other for other in placed if other["id"] == item.get("beside")), None)
            if host is None:
                raise ContractError(f"structure {item['id']}: beside must name an earlier structure")
            y = round(host["y"] + item.get("lift", 0), 3)
        elif "lift" in item:
            raise ContractError(f"structure {item['id']}: lift is only for a part on the ground, on a floe or beside another")
        placed.append({**item, "yaw": yaw, "scale": 1, "y": y})
        if "fill" in item:
            if item["y"] != "ground" or not any(part["part"] == item["fill"] for part in assets[PROPS].meta["parts"]):
                raise ContractError(f"structure {item['id']}: fill {item['fill']} needs a ground height and that part of {PROPS}")
            placed.append({**{k: v for k, v in placed[-1].items() if k != "photographicLights"}, "id": f"{item['id']}-fill", "assetId": PROPS, "part": item["fill"]})
    return placed


def _matrix(floe: dict[str, Any]) -> list[float]:
    c, s = (round(f(floe["yaw"]) * floe["scale"], 7) for f in (math.cos, math.sin))  # hides last-bit libm differences
    return [c, 0, -s, 0, 0, floe["scale"], 0, 0, s, 0, c, 0, floe["x"], floe.get("y", 0), floe["z"], 1]


def compose(layout: dict[str, Any], built: Path, materials: Path, commit: str, store: Path, profile: str,
            dirty: bool = False, surfaces: Path | None = None) -> dict[str, dict[str, Any]]:
    """Store all revisions and return their descriptors by ID, the scene last."""
    built, store = Path(built), Path(store)
    receipts = load_source_receipts(ROOT / "sources" / "receipts")
    categories = {entry["id"]: entry["category"] for entry in canonical.read_json(ROOT / "contracts" / "catalogue.json")["entries"]}
    tile_sets = {item["assetId"]: item for item in layout["tileSets"]}
    floes, structures = layout.get("floes"), layout.get("structures")
    if set(tile_sets) not in ({TERRAIN, GLACIER}, {YARD}, {SKERRIES}) or layout["lighting"]["assetId"] != LIGHT or (floes and floes["assetId"] != SEAICE):
        raise ContractError(f"this composer builds {TERRAIN} with {GLACIER}, {YARD} or {SKERRIES}, plus {SEAICE} and {LIGHT} only")
    if floes and TERRAIN not in tile_sets:
        raise ContractError(f"floes need the channel of {TERRAIN}")
    placements = structures["placements"] if structures else []
    placed_assets = sorted({item["assetId"] for item in placements} | {PROPS for item in placements if "fill" in item})
    if not set(placed_assets) <= set(STRUCTURES):
        raise ContractError(f"unknown structure assets {sorted(set(placed_assets) - set(STRUCTURES))}")
    if structures and surfaces is None:
        raise ContractError(f"structures need the output of af_producer.structures.textures ({SURFACES})")
    geometry = [asset_id for asset_id in (TERRAIN, GLACIER, *GROUNDS) if asset_id in tile_sets] + ([SEAICE] if floes else []) + placed_assets
    python, numpy = platform.python_version(), importlib.metadata.version("numpy")
    wanted = (["timings.json"] if TERRAIN in tile_sets else []) + (["timings-structures.json"] if structures or set(GROUNDS) & set(tile_sets) else [])
    for timings in (canonical.read_json(built / name) for name in wanted):
        if (timings.get("python"), timings.get("numpy")) != (python, numpy):
            raise ContractError(f"{built} was built by Python {timings.get('python')} with NumPy {timings.get('numpy')}; "
                                f"compose with that interpreter, not Python {python} with NumPy {numpy}")
    toolchain = {"python": python, "numpy": numpy}
    extra = [DIRTY] if dirty else []

    def finish(asset_id: str, directory: Path, **fields: Any) -> dict[str, Any]:
        descriptor = build.build_asset_descriptor(
            directory, asset_id=asset_id, category=categories[asset_id], title=TITLES[asset_id], producer_commit=commit,
            sources=[build.source_reference(receipts[name]) for name in SOURCES[asset_id]], licence=LICENCE,
            limitations=[*LIMITATIONS[asset_id], *fields.pop("limitations", []), *extra], **fields)
        build.store_revision(directory, store, descriptor)
        return descriptor

    result: dict[str, dict[str, Any]] = {}
    libraries, references = {}, {}
    for asset_id, directory, module in ((MATERIAL, materials, "materials"), (SURFACES, surfaces if structures else None, "structures.textures")):
        if directory is None:
            continue
        library = libraries[asset_id] = BuiltMaterials(directory, asset_id, profile)
        seed = library.meta["seed"]
        result[asset_id] = finish(
            asset_id, library.directory, command=f"python -m af_producer.{module} --profile {profile} --seed {seed} --out OUT",
            seed=seed, configuration={"profile": profile, "materials": library.names},
            toolchain={**toolchain, "zlib": zlib.ZLIB_RUNTIME_VERSION}, file_roles=library.roles, bounds=None, geometry=None)
        references[asset_id] = build.dependency_reference(result[asset_id], "materials")

    assets = {asset_id: BuiltAsset(built, asset_id, profile) for asset_id in geometry}
    limited = placed_parts(structures) if structures else {}
    for asset_id, parts in limited.items():
        if sorted(part["part"] for part in assets[asset_id].parts) != parts:
            raise ContractError(f"{asset_id}: the layout names it in onlyPlaced, but {built} does not hold exactly the parts that it places")
    seeds = {asset.meta["seed"] for asset_id, asset in assets.items() if asset_id in (TERRAIN, GLACIER, SEAICE)}
    if len(seeds) > 1:
        raise ContractError(f"{built}: assets were built with different seeds {sorted(seeds)}")
    for asset_id, asset in assets.items():
        structure = asset_id in STRUCTURES
        missing = sorted(set(asset.materials) - set(libraries[MATERIAL].names) - ({STRUCTURE_MATERIAL} if structure else set()))
        if missing or (structure and [name for name in asset.meta["surfaces"] if name in libraries[SURFACES].order] != libraries[SURFACES].order):
            raise ContractError(f"{asset_id}: materials {missing or 'or their order'} are not in {SURFACES if structure else MATERIAL}")
        needed = ([references[MATERIAL]] if set(asset.materials) - {STRUCTURE_MATERIAL} else []) + ([references[SURFACES]] if structure else [])
        edges = None
        if asset_id == TERRAIN:
            grid = asset.meta["tileGrid"]
            edges = {"tileSizeMetres": grid["tileMetres"], "lockedAcrossLods": True,
                     "borderVertices": round(grid["tileMetres"] / asset.meta["workingGridMetres"]) + 1}
        seed = asset.meta["seed"]
        split = asset_id == TERRAIN and asset.meta.get("geometryLayout") == "tile-lod"
        result[asset_id] = finish(
            asset_id, asset.directory, seed=seed, configuration={"profile": profile, **({"geometryLayout": "tile-lod"} if split else {}),
                                                                                **({"parts": limited[asset_id]} if asset_id in limited else {})}, toolchain=toolchain, file_roles=asset.roles,
            command=f"python -m af_producer{'.structures' if asset_id in (*STRUCTURES, *GROUNDS) else ' build'} --profile {profile} --seed {seed} --out OUT{' --split-terrain-tiles' if split else ''}"
                    + "".join(f" --part {asset_id}/{part}" for part in limited.get(asset_id, [])), bounds=asset.bounds,
            geometry={"materials": asset.materials, "parts": asset.parts, "tileEdges": edges}, dependencies=needed,
            anchors=[{"id": a["id"], "position": a["position"]} for a in asset.meta.get("anchors", [])],
            limitations=[VIEW_DISTANCES, *([ONLY_PLACED] if asset_id in limited else [])])

    with tempfile.TemporaryDirectory(prefix="af-light-") as scratch:
        recipe = {"schemaVersion": 1, "assetId": LIGHT, "profiles": layout["lighting"]["profiles"]}
        (Path(scratch) / "lighting.json").write_bytes(canonical.serialize(recipe))
        result[LIGHT] = finish(
            LIGHT, Path(scratch), command=f"python -m af_scenes compose --layout {layout['sceneId']}.layout.json", seed=None,
            configuration={"profiles": [p["id"] for p in layout["lighting"]["profiles"]]}, toolchain={"python": python},
            file_roles={"lighting.json": "lighting-recipe"}, bounds=None, geometry=None)

    scene = _scene(layout, assets, result, commit, profile, receipts, extra, built)
    build.store_revision(None, store, scene)
    result[layout["sceneId"]] = scene
    return result


def _scene(layout, assets, descriptors, commit, profile, receipts, extra, built) -> dict[str, Any]:
    references = {asset_id: build.registry_entry(descriptor) for asset_id, descriptor in descriptors.items()}
    policies = {policy["id"]: policy for policy in layout["lodPolicies"]}

    def instance(name: str, asset_id: str, part: str, policy: str, matrix: list[float]) -> dict[str, Any]:
        return {"id": name, **references[asset_id], "node": f"{asset_id}/{part}", "materialVariant": None, "matrix": matrix,
                "lodPolicy": lod_policy(assets[asset_id].lod_errors(part), policies[policy])}

    instances, hints = [], []
    for tiles in layout["tileSets"]:
        for part in assets[tiles["assetId"]].parts:
            instances.append(instance(f"{tiles['idPrefix']}-{part['part']}", tiles["assetId"], part["part"], tiles["lodPolicy"], IDENTITY))
    ground = next(asset_id for asset_id in (TERRAIN, *GROUNDS) if asset_id in assets)
    terrain = assets[ground].meta
    floes = place_floes(layout, assets[SEAICE], terrain) if layout.get("floes") else []
    for floe in floes:
        instances.append(instance(floe["id"], SEAICE, floe["part"], layout["floes"]["lodPolicy"], _matrix(floe)))
        if floe["explicit"]:
            hints.append({"instanceId": floe["id"], "note": f"Floating ice, visual radius {floe['r']:.1f} m. The game decides whether it collides."})
    if layout.get("structures"):
        for item in place_structures(layout, assets, built, ground, floes):
            entry = instance(item["id"], item["assetId"], item["part"], item.get("lodPolicy", layout["structures"]["lodPolicy"]), _matrix(item))
            if "photographicLights" in item:
                entry["photographicLights"] = item["photographicLights"]
            instances.append(entry)
            hints.append({"instanceId": item["id"], "note": "Solid object. The game decides whether and how it collides."})
    points = {anchor["id"]: anchor["position"] for anchor in terrain["anchors"]}
    clearance = []
    for anchor in layout["clearanceAnchors"]:
        if anchor["terrainAnchor"] not in points:
            raise ContractError(f"clearance anchor {anchor['id']}: the terrain has no anchor {anchor['terrainAnchor']!a}")
        clearance.append({"id": anchor["id"], "position": points[anchor["terrainAnchor"]], "radiusMetres": anchor["radiusMetres"]})
    roles = {MATERIAL: "materials", SURFACES: "materials", LIGHT: "lighting"}
    names = sorted({name for asset_id in descriptors for name in SOURCES[asset_id]})
    return build.build_scene_descriptor(
        scene_id=layout["sceneId"], title=layout["title"], producer_commit=commit,
        command=f"python -m af_scenes compose --profile {profile} --layout {layout['sceneId']}.layout.json",
        sources=[build.source_reference(receipts[name]) for name in names], licence=LICENCE, origin=layout["origin"],
        extent=layout["extent"], instances=instances, lighting_profiles=layout["lighting"]["profiles"],
        dependencies=[build.dependency_reference(d, roles.get(a, "geometry")) for a, d in descriptors.items()],
        cameras=[{k: v for k, v in camera.items() if k != "purpose"} for camera in layout["cameras"]],
        adapters=layout["adapters"], clearance_anchors=clearance, visual_collision_hints=hints,
        limitations=[*layout["limitations"], *(["Fixture geometry and textures: a pipeline test, not the reference landscape."] if profile == "fixture" else []), *extra])


def registry(descriptors: dict[str, dict[str, Any]]) -> dict[str, Any]:
    """A registry of exactly these revisions, for resolving an isolated build."""
    entries = sorted((build.registry_entry(d) for d in descriptors.values()), key=lambda entry: entry["assetId"])
    return {"schemaVersion": 1, "kind": "registry", "entries": entries, "stageReceipts": [], "revocations": []}
