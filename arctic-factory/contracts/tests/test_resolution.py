import copy
import os
import unittest
from pathlib import Path

from af_contracts import build, canonical
from af_contracts.closure import load_closure
from af_contracts.errors import ContractError
from af_contracts.stages import merge_registries, resolve

from .support import StoreCase


class Closure(StoreCase):
    def test_order_and_content(self):
        members = self.resolve(self.scene).members
        self.assertEqual([m.asset_id for m in members], ["AF-MATERIAL-001", "AF-TERRAIN-001", "AF-LANDSCAPE-001"])

    def test_stored_revision_is_reused_not_overwritten(self):
        descriptor_file = self.directory(self.scene) / "descriptor.json"
        before = descriptor_file.stat().st_mtime_ns
        build.store_revision(None, self.store, self.scene)
        self.assertEqual(descriptor_file.stat().st_mtime_ns, before)
        self.assertEqual([p.name for p in self.store.iterdir() if p.name.startswith(".")], [])

    def refuse(self, pattern, descriptor=None):
        with self.assertRaisesRegex(ContractError, pattern):
            self.resolve(descriptor or self.scene)

    def test_changed_bytes_same_size(self):
        path = self.directory(self.material) / "data/model.glb"
        path.write_bytes(b"X" * path.stat().st_size)
        self.refuse("SHA-256 is")

    def test_changed_size(self):
        (self.directory(self.material) / "data/model.glb").write_bytes(b"X")
        self.refuse("has 1 bytes")

    def test_missing_file(self):
        (self.directory(self.material) / "data/model.glb").unlink()
        self.refuse("inventoried files are missing")

    def test_undeclared_file(self):
        (self.directory(self.material) / "extra.txt").write_text("x")
        self.refuse("not in the inventory")

    def test_missing_dependency(self):
        os.rename(self.directory(self.material), self.scratch / "gone")
        self.refuse("AF-MATERIAL-001 .*file is missing")

    def test_revision_directory_with_other_content(self):
        other = self.asset("AF-MATERIAL-001", "AF-11", title="Other")
        os.rename(self.directory(self.material), self.scratch / "gone")
        os.rename(self.directory(other), self.directory(self.material))
        self.refuse("holds AF-MATERIAL-001")

    def test_symbolic_links(self):
        directory = self.directory(self.material)
        targets = {
            "file": directory / "data/model.glb", "directory": directory / "data",
            "descriptor": directory / "descriptor.json", "revision": directory, "asset": directory.parent,
        }
        for name, target in targets.items():
            with self.subTest(name):
                moved = self.scratch / f"moved-{name}"
                os.rename(target, moved)
                target.symlink_to(moved)
                self.refuse("symbolic link")
                target.unlink()
                os.rename(moved, target)
        self.resolve(self.scene)

    def test_special_file(self):
        os.mkfifo(self.directory(self.material) / "pipe")
        self.refuse("not a regular file")

    def test_hash_that_differs_only_beyond_the_revision_prefix(self):
        # revision holds the first 32 characters, so only the full hash can tell these apart.
        entry = build.registry_entry(self.material)
        false_hash = entry["contentSha256"][:32] + "0" * 32
        registry = copy.deepcopy(self.registry)
        registry["entries"][0]["contentSha256"] = false_hash
        with self.assertRaisesRegex(ContractError, "content differs from the registry"):
            self.resolve(self.scene, registry=registry)
        output = Path(self.directory(self.terrain))
        root = copy.deepcopy(self.terrain)
        root["dependencies"][0]["contentSha256"] = false_hash
        root["revision"] = canonical.revision_of(root)
        build.store_revision(output, self.store, root)
        with self.assertRaisesRegex(ContractError, "dependency AF-MATERIAL-001 does not match"):
            load_closure(self.store, "AF-TERRAIN-001", root["revision"])

    def test_cycle(self):
        # Content hashes make a consistent cycle impossible, so its closing edge carries a false hash.
        rock = self.asset("AF-ROCK-001", "AF-01", store=False)
        rock["dependencies"] = [{**build.registry_entry(self.terrain), "assetId": "AF-SNOW-001", "role": "x"}]
        rock["revision"] = canonical.revision_of(rock)
        snow = self.asset("AF-SNOW-001", "AF-01", [rock], store=False)
        for item in (rock, snow):
            directory = self.directory(item)
            (directory / "data").mkdir(parents=True)
            (directory / "data/model.glb").write_bytes(f"synthetic fixture {item['assetId']}".encode())
            (directory / "descriptor.json").write_bytes(canonical.serialize(item))
        with self.assertRaisesRegex(ContractError, "cyclic dependency: AF-SNOW-001 -> AF-ROCK-001 -> AF-SNOW-001"):
            load_closure(self.store, "AF-SNOW-001", snow["revision"])

    def test_two_revisions_of_one_asset(self):
        other = self.asset("AF-MATERIAL-001", "AF-11", title="Other")
        root = self.asset("AF-SNOW-001", "AF-01", [other, self.terrain])
        with self.assertRaisesRegex(ContractError, "two revisions of AF-MATERIAL-001"):
            load_closure(self.store, "AF-SNOW-001", root["revision"])

    def test_scene_instances_must_exist(self):
        for changes, reason in (
            ({"node": "AF-TERRAIN-001/none"}, "does not exist"),
            ({"lodPolicy": {"type": "fixed", "level": 2}}, "LOD level 2 does not exist"),
            ({"lodPolicy": {"type": "distance", "switchDistancesMetres": [1, 2]}}, "need 1 switch distances"),
        ):
            with self.subTest(reason):
                scene = self.make_scene(**changes)
                self.registry["entries"].append(build.registry_entry(scene))
                self.refuse(reason, scene)

    def test_stored_descriptor_claiming_a_stage(self):
        path = self.directory(self.material) / "descriptor.json"
        for stage, reason in (("TST", "without a matching stage receipt"), ("PRD", "no production authority")):
            path.write_bytes(canonical.serialize({**self.material, "stage": stage}))
            self.refuse(reason)


class Guard(StoreCase):
    def refuse(self, pattern, **arguments):
        descriptor = arguments.pop("descriptor", self.scene)
        with self.assertRaisesRegex(ContractError, pattern):
            self.resolve(descriptor, **arguments)

    def revoke(self, descriptor):
        entry = build.registry_entry(descriptor)
        self.registry["revocations"].append({
            "type": "revision", "assetId": entry["assetId"], "revision": entry["revision"],
            "reason": "fixture defect", "revokedOn": "2026-12-30",
        })

    def test_release_builds_accept_nothing_yet(self):
        self.nominate(self.scene, [self.material, self.terrain])
        for stage in ("DEV", "TST"):
            self.refuse("release build accepts PRD only", stage=stage, build_kind="release")
        for build_kind in ("release", "isolated"):
            self.refuse("no production authority", stage="PRD", build_kind=build_kind)

    def test_unknown_stage_and_build(self):
        for stage in ("dev", "latest", "", "DEV\n", None):
            self.refuse("unknown stage", stage=stage)
        for build_kind in ("Release", "", None):
            self.refuse("unknown build kind", build_kind=build_kind)

    def test_no_latest_or_unregistered_revision(self):
        self.refuse("not a registered revision", revision="latest")
        self.refuse("not a registered revision", asset_id="../store")
        self.registry["entries"].pop(0)
        self.refuse("AF-MATERIAL-001.*not a registered revision")

    def test_repository_registry_resolves_nothing(self):
        registry = {**self.registry, "entries": []}
        self.refuse("not a registered revision", registry=registry)

    def test_revoked_dependency(self):
        self.revoke(self.material)
        self.refuse("AF-MATERIAL-001 .*revoked: fixture defect")

    def test_nomination(self):
        self.refuse("needs exactly one unrevoked TST receipt, found 0", stage="TST")
        receipt = self.nominate(self.scene, [self.material, self.terrain])
        self.assertEqual(self.resolve(self.scene, stage="TST").stage, "TST")
        self.refuse("found 0", stage="TST", descriptor=self.terrain)  # does not extend to dependencies
        self.registry["revocations"].append({
            "type": "stage-receipt", "receiptId": receipt["receiptId"], "reason": "fixture", "revokedOn": "2026-12-30",
        })
        self.refuse("found 0", stage="TST")
        self.resolve(self.scene)

    def test_two_active_nominations(self):
        self.nominate(self.scene, [self.material, self.terrain])
        self.nominate(self.scene, [self.terrain])
        self.refuse("found 2", stage="TST")

    def test_incomplete_nomination(self):
        self.nominate(self.scene, [self.terrain])
        self.refuse(r"closure is not exact; missing \['AF-MATERIAL-001'\]", stage="TST")

    def test_nomination_with_extra_member(self):
        self.nominate(self.terrain, [self.material, self.scene])
        self.refuse(r"unexpected \['AF-LANDSCAPE-001'\]", stage="TST", descriptor=self.terrain)

    def test_member_claimed_as_tst_needs_its_own_receipt(self):
        self.nominate(self.terrain, [self.material], stage="TST")
        self.refuse("AF-MATERIAL-001 .*found 0", stage="TST", descriptor=self.terrain)
        self.nominate(self.material, [])
        self.resolve(self.terrain, stage="TST")

    def nested(self, terrain_closure, terrain_stage="DEV"):
        """A scene nomination that lists the terrain as TST, on a terrain receipt with the given closure."""
        self.nominate(self.terrain, terrain_closure, terrain_stage)
        self.registry["stageReceipts"].append(build.build_test_receipt(
            descriptor=self.scene, qualification_reference="fixture report", qualification_sha256="b" * 64,
            issued_by="fixture", issued_on="2026-12-30",
            closure=[{**build.registry_entry(self.material), "stage": "DEV"}, {**build.registry_entry(self.terrain), "stage": "TST"}]))

    def test_nested_nomination_with_a_wrong_closure(self):
        self.nested([])
        self.refuse(r"AF-TERRAIN-001 .*closure is not exact; missing \['AF-MATERIAL-001'\]", stage="TST")

    def test_nested_nomination_is_checked_at_every_depth(self):
        self.nested([self.material], "TST")  # only the terrain receipt says that the material is TST
        self.refuse("AF-MATERIAL-001 .*found 0", stage="TST")
        self.nominate(self.material, [])
        self.assertEqual(self.resolve(self.scene, stage="TST").stage, "TST")

    def test_nominations_that_name_each_other_do_not_loop(self):
        self.nominate(self.material, [self.terrain], "TST")
        self.nested([self.material], "TST")
        self.refuse(r"AF-MATERIAL-001 .*unexpected \['AF-TERRAIN-001'\]", stage="TST")

    def test_committed_revocations_apply_to_a_generated_registry(self):
        committed = {**self.registry, "entries": [build.registry_entry(self.material)], "revocations": [{
            "type": "revision", "assetId": "AF-MATERIAL-001", "revision": self.material["revision"],
            "reason": "fixture defect", "revokedOn": "2026-12-30"}]}
        self.resolve(self.scene)
        merged = merge_registries(committed, self.registry)
        self.assertEqual(len(merged["entries"]), 3)
        self.refuse("AF-MATERIAL-001 .*revoked: fixture defect", registry=merged)
        self.refuse("AF-MATERIAL-001 .*revoked: fixture defect", registry=merge_registries(self.registry, committed))
        empty = {**self.registry, "entries": []}
        self.assertEqual(merge_registries(empty, self.registry), self.registry)
        with self.assertRaisesRegex(ContractError, "names an unknown revision"):
            merge_registries({**committed, "entries": []}, empty)

    def test_tampered_receipt(self):
        self.nominate(self.scene, [self.material, self.terrain])
        self.registry["stageReceipts"][0]["stage"] = "PRD"
        self.refuse("no production authority", stage="TST")

    def test_source_receipts(self):
        self.refuse("does not exist", source_receipts={})
        changed = {**self.source, "title": "Changed"}
        self.refuse("hash does not match", source_receipts={self.source["receiptId"]: changed})

    def test_unapproved_source(self):
        self.source = copy.deepcopy(self.source)
        self.source["decision"].update(status="pending", scope="none")
        asset = self.asset("AF-MATERIAL-001", "AF-11")
        self.registry["entries"].append(build.registry_entry(asset))
        self.refuse("is pending, not approved", descriptor=asset)

    def test_catalogue(self):
        catalogue = copy.deepcopy(self.catalogue)
        catalogue["entries"][0]["category"] = "AF-12"
        self.refuse("catalogued as AF-12", catalogue=catalogue)
        del catalogue["entries"][0]
        self.refuse("AF-MATERIAL-001 is not in the catalogue", catalogue=catalogue)


class Builder(StoreCase):
    def test_same_input_same_revision(self):
        self.assertEqual(self.asset("AF-TERRAIN-001", "AF-01", [self.material]), self.terrain)

    def test_roles_must_match_the_files(self):
        output = self.scratch / "output"
        output.mkdir()
        (output / "a.png").write_bytes(b"x")
        for roles in ({}, {"a.png": "mask", "b.png": "mask"}):
            with self.assertRaisesRegex(ContractError, "without a"):
                build.file_inventory(output, roles)
        (output / "a.exe").write_bytes(b"x")
        with self.assertRaisesRegex(ContractError, "no media type"):
            build.file_inventory(output, {"a.png": "mask", "a.exe": "metadata"})

    def test_output_changed_before_storing(self):
        output = self.scratch / "output"
        output.mkdir()
        (output / "model.glb").write_bytes(b"changed")
        descriptor = self.asset("AF-SNOW-001", "AF-01", store=False)
        with self.assertRaisesRegex(ContractError, "inventoried files are missing"):
            build.store_revision(output, self.store, descriptor)
        self.assertFalse(self.directory(descriptor).exists())


if __name__ == "__main__":
    unittest.main()
