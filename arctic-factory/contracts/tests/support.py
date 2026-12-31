"""Shared helpers. All fixtures are synthetic and contain no real asset data."""

from __future__ import annotations

import copy
import json
import tempfile
import unittest
from pathlib import Path

from af_contracts import build, canonical
from af_contracts.receipts import stage_receipt_id
from af_contracts.stages import resolve

CONTRACTS = Path(__file__).resolve().parent.parent
FACTORY = CONTRACTS.parent
FIXTURES = Path(__file__).resolve().parent / "fixtures"


def fixture(name: str) -> dict:
    return canonical.read_json(FIXTURES / "valid" / f"{name}.json")


def apply_case(case: dict) -> dict:
    """Return the base fixture with a case's changes; identity is recomputed unless kept."""
    document = copy.deepcopy(fixture(case["base"]))
    for change in case["changes"]:
        *parents, last = change["path"]
        target = document
        for key in parents:
            target = target[key]
        if change.get("remove"):
            del target[last]
        elif isinstance(target, list) and last == len(target):
            target.append(change["value"])
        else:
            target[last] = change["value"]
    if not case.get("keepIdentity"):
        if case["base"] in ("asset", "scene", *canonical.REPOSITORY_KINDS):
            document["revision"] = canonical.revision_of(document)
        elif case["base"] == "stage-receipt":
            document["receiptId"] = stage_receipt_id(document)
    return document


def invalid_cases() -> list[dict]:
    return json.loads((FIXTURES / "invalid.json").read_text(encoding="utf-8"))["cases"]


class StoreCase(unittest.TestCase):
    """Builds a temporary store: AF-MATERIAL-001 <- AF-TERRAIN-001 <- AF-LANDSCAPE-001."""

    def setUp(self) -> None:
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.scratch = Path(scratch.name)
        self.store = self.scratch / "store"
        self.store.mkdir()
        self.source = fixture("source-receipt")
        self.catalogue = fixture("catalogue")
        self.material = self.asset("AF-MATERIAL-001", "AF-11")
        self.terrain = self.asset("AF-TERRAIN-001", "AF-01", [self.material])
        self.scene = self.make_scene()
        self.registry = {
            "schemaVersion": 1, "kind": "registry", "stageReceipts": [], "revocations": [],
            "entries": [build.registry_entry(item) for item in (self.material, self.terrain, self.scene)],
        }

    def asset(self, asset_id: str, category: str, dependencies=(), title="Fixture", store=True) -> dict:
        output = Path(tempfile.mkdtemp(dir=self.scratch))
        (output / "data").mkdir()
        (output / "data" / "model.glb").write_bytes(f"synthetic fixture {asset_id}".encode())
        template = fixture("asset")
        geometry = template["geometry"]
        for lod in geometry["parts"][0]["lods"]:
            lod["node"] = lod["node"].replace("AF-TERRAIN-001", asset_id)
            lod["file"] = "data/model.glb"
        descriptor = build.build_asset_descriptor(
            output, asset_id=asset_id, category=category, title=title, producer_commit="0" * 40,
            command="fixture", seed=1, configuration={}, toolchain={"python": "3"},
            sources=[build.source_reference(self.source)], licence=template["licence"],
            file_roles={"data/model.glb": "runtime-glb"}, bounds=template["bounds"], geometry=geometry,
            dependencies=[build.dependency_reference(item, "part") for item in dependencies],
        )
        if store:
            build.store_revision(output, self.store, descriptor)
        return descriptor

    def make_scene(self, **instance_changes) -> dict:
        template = fixture("scene")
        instance = {**template["instances"][0], **build.registry_entry(self.terrain), **instance_changes}
        scene = build.build_scene_descriptor(
            scene_id="AF-LANDSCAPE-001", title="Fixture", producer_commit="0" * 40, command="fixture",
            sources=[build.source_reference(self.source)], licence=template["licence"],
            origin=template["origin"], extent=template["extent"],
            dependencies=[build.dependency_reference(self.terrain, "terrain")],
            instances=[instance], cameras=template["cameras"], lighting_profiles=template["lightingProfiles"],
        )
        build.store_revision(None, self.store, scene)
        return scene

    def nominate(self, descriptor: dict, closure: list[dict], stage: str = "DEV") -> dict:
        receipt = build.build_test_receipt(
            descriptor=descriptor, closure=[{**build.registry_entry(item), "stage": stage} for item in closure],
            qualification_reference="fixture report", qualification_sha256="b" * 64,
            issued_by="fixture", issued_on="2026-12-30",
        )
        self.registry["stageReceipts"].append(receipt)
        return receipt

    def resolve(self, descriptor: dict, stage: str = "DEV", build_kind: str = "isolated", **changes):
        entry = build.registry_entry(descriptor)
        arguments = {
            "registry": self.registry, "catalogue": self.catalogue,
            "source_receipts": {self.source["receiptId"]: self.source}, "store": self.store,
            "asset_id": entry["assetId"], "revision": entry["revision"], "stage": stage, "build": build_kind,
        }
        return resolve(**{**arguments, **changes})

    def directory(self, descriptor: dict) -> Path:
        entry = build.registry_entry(descriptor)
        return self.store / entry["assetId"] / entry["revision"]
