"""Reading producer and material output. Counts, bounds and hashes come from the files, not from the metadata."""

from __future__ import annotations

import hashlib
import json
import math
import struct
from pathlib import Path
from typing import Any

from af_contracts import canonical, paths
from af_contracts.errors import ContractError


def read_nodes(path: Path) -> dict[str, dict[str, Any]]:
    """Node name to counts, bounds and material, from the JSON chunk of a GLB."""
    data = path.read_bytes()
    try:
        magic, version, total, length, kind = struct.unpack_from("<4sIII4s", data)
        if (magic, version, total, kind) != (b"glTF", 2, len(data), b"JSON"):
            raise ContractError(f"{path}: not a complete GLB 2.0 file")
        document = json.loads(data[20:20 + length])
        nodes = {}
        for node in document["nodes"]:
            (primitive,) = document["meshes"][node["mesh"]]["primitives"]
            position = document["accessors"][primitive["attributes"]["POSITION"]]
            nodes[node["name"]] = {
                "vertexCount": position["count"],
                "triangleCount": document["accessors"][primitive["indices"]]["count"] // 3,
                "bounds": {"min": position["min"], "max": position["max"]},
                "material": document["materials"][primitive["material"]]["name"],
            }
    except (struct.error, KeyError, IndexError, TypeError, ValueError) as error:
        raise ContractError(f"{path}: unreadable GLB structure: {error!r}") from None
    if len(nodes) != len(document["nodes"]):
        raise ContractError(f"{path}: node names are not unique")
    return nodes


def union(boxes: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "min": [min(box["min"][axis] for box in boxes) for axis in range(3)],
        "max": [max(box["max"][axis] for box in boxes) for axis in range(3)],
    }


def pixel_scale(height_pixels: float, vertical_fov_degrees: float) -> float:
    """Pixels per metre of error at 1 m distance."""
    return height_pixels / (2 * math.tan(math.radians(vertical_fov_degrees) / 2))


class BuiltAsset:
    """One asset folder of `python -m af_producer build`."""

    def __init__(self, built: Path, asset_id: str, profile: str):
        self.asset_id, self.directory = asset_id, Path(built) / asset_id
        self.stem = asset_id.split("-")[1].lower()
        self.meta = canonical.read_json(self.directory / f"{self.stem}.json")
        for field, expected in (("assetId", asset_id), ("profile", profile), ("units", "metres")):
            if self.meta.get(field) != expected:
                raise ContractError(f"{self.directory}: {field} is {self.meta.get(field)!a}, expected {expected!a}")
        self.roles = {f"{self.stem}.json": "metadata"}
        nodes: dict[int, dict[str, dict[str, Any]]] = {}
        self.glb: dict[int, dict[str, str]] = {}
        for item in self.meta["files"]:
            name = paths.check_relative_path(item["path"]).removeprefix(f"{asset_id}/")
            data = (self.directory / name).read_bytes()
            if len(data) != item["bytes"] or hashlib.sha256(data).hexdigest() != item["sha256"]:
                raise ContractError(f"{self.directory / name}: differs from {self.stem}.json; the build is incomplete or mixed")
            level = item["lod"]
            if name in self.roles:
                raise ContractError(f"{self.directory}: duplicate GLB file {name}")
            self.roles[name] = "runtime-glb"
            found = read_nodes(self.directory / name)
            level_nodes = nodes.setdefault(level, {})
            if level_nodes.keys() & found.keys():
                raise ContractError(f"{self.directory}: duplicate GLB nodes in LOD{level}")
            level_nodes.update(found)
            self.glb.setdefault(level, {}).update({node: name for node in found})
        snow = self.meta.get("snowMap")  # one field for the whole ground, so snow does not depend on the level
        for record, role in ((snow, "mask"), (snow["ground"], "heightfield")) if snow else ():
            name = paths.check_relative_path(record["path"]).removeprefix(f"{asset_id}/")
            data = (self.directory / name).read_bytes()
            if len(data) != record["bytes"] or hashlib.sha256(data).hexdigest() != record["sha256"]:
                raise ContractError(f"{self.directory / name}: differs from {self.stem}.json; the build is incomplete or mixed")
            self.roles[name] = role
        if sorted(self.glb) != list(range(len(self.glb))) or not self.glb:
            raise ContractError(f"{self.directory}: LOD files must cover levels 0 to n without gaps")
        self.materials = sorted({node["material"] for level in nodes.values() for node in level.values()})
        self.parts = self._parts(nodes)
        self.bounds = union([part["lods"][0]["bounds"] for part in self.parts])

    def _parts(self, nodes: dict[int, dict[str, dict[str, Any]]]) -> list[dict[str, Any]]:
        parts, scale = [], pixel_scale(1080, 50)
        for entry in sorted(self.meta.get("tiles") or self.meta.get("floes") or self.meta["parts"], key=lambda item: item["part"]):
            errors = [lod["geometricErrorMetres"] for lod in entry["lods"]] if "lods" in entry else entry["geometricErrorMetres"]
            lods, start = [], 0
            for level, error in enumerate(errors):
                name = f"{self.asset_id}/{entry['part']}/lod{level}"
                node = nodes.get(level, {}).pop(name, None)
                if node is None:
                    raise ContractError(f"{self.directory}: node {name} is missing from the LOD{level} file")
                # Intended range: from where this level's error is one pixel (1080 lines, 50 degrees) to where the next one's is.
                stop = max(start + 1, round(errors[level + 1] * scale)) if level + 1 < len(errors) else None
                lods.append({
                    "level": level, "node": name, "file": self.glb[level][name], "vertexCount": node["vertexCount"],
                    "triangleCount": node["triangleCount"], "geometricErrorMetres": error, "bounds": node["bounds"],
                    "viewDistanceMetres": {"min": start, "max": stop},
                })
                start = stop
            if len(lods) != len(self.glb):
                raise ContractError(f"{self.directory}: {entry['part']} has {len(lods)} of {len(self.glb)} LOD levels")
            parts.append({"part": entry["part"], "lods": lods})
        extra = sorted(name for level in nodes.values() for name in level)
        if extra:
            raise ContractError(f"{self.directory}: nodes without metadata: {extra[:5]}")
        return parts

    def lod_errors(self, part: str) -> list[float]:
        for item in self.parts:
            if item["part"] == part:
                return [lod["geometricErrorMetres"] for lod in item["lods"]]
        raise ContractError(f"{self.asset_id}: part {part!a} was not built")


class BuiltMaterials:
    """Output of `python -m af_producer.materials`."""

    def __init__(self, directory: Path, asset_id: str, profile: str):
        self.directory = Path(directory)
        self.meta = canonical.read_json(self.directory / "materials.json")
        for field, expected in (("assetId", asset_id), ("profile", profile)):
            if self.meta.get(field) != expected:
                raise ContractError(f"{self.directory}: {field} is {self.meta.get(field)!a}, expected {expected!a}")
        self.names = sorted(item["name"] for item in self.meta["materials"])
        self.order = [item["name"] for item in sorted(self.meta["materials"], key=lambda item: item.get("surfaceIndex", 0))]
        self.roles = {"materials.json": "material-table"}
        for material in self.meta["materials"]:
            for record in material["maps"].values():
                data = (self.directory / paths.check_relative_path(record["path"])).read_bytes()
                if len(data) != record["bytes"] or hashlib.sha256(data).hexdigest() != record["sha256"]:
                    raise ContractError(f"{self.directory}/{record['path']}: differs from materials.json")
                self.roles[record["path"]] = "texture"
