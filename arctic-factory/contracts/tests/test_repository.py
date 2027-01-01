"""Models and engine modules, in a small Git repository that is made for each test."""

import copy
import os
import subprocess
import unittest
import zipfile

from af_contracts import build, canonical, repository
from af_contracts.errors import ContractError
from af_contracts.repository import Repository, finish, revision_folder

from .support import StoreCase

FISH, CORE, BEAR = "arctic-fish", "arctic-engine/core", "polar-bear-cub"
LICENCE = {"name": "Fixture", "attribution": "Fixture"}


class RepositoryCase(StoreCase):
    def setUp(self):
        super().setUp()
        self.root, self.large = self.scratch / "repository", self.scratch / "project-files"
        self.large.mkdir()
        self.git("init", "-q", str(self.root), cwd=self.scratch)
        self.put(repository.INVENTORY, canonical.serialize({"assets": [{"id": i, "kind": "model"} for i in (FISH, BEAR)] + [{"id": "ice", "kind": "material"}]}))
        with zipfile.ZipFile(self.large / "masters.zip", "w") as archive:
            archive.writestr("fish/master.blend", b"fish master")
        self.manifest = f"{repository.MODELS}/{FISH}/first/manifest.json"
        self.put(self.manifest, canonical.serialize({"id": FISH, "files": [
            {"path": "masters.zip", "archiveMember": "fish/master.blend", "bytes": 11, "sha256": canonical.sha256_hex(b"fish master")}]}))
        self.put(f"{repository.RUNTIME}/{FISH}.glb", b"fish model")
        self.put(f"{CORE}/random.ts", b"export {}")
        self.put(f"{CORE}/README.md", b"core")
        self.commit = self.save()
        self.repository = Repository(self.root)
        self.fish = self.register(self.model())
        self.core = self.register(self.module())

    def git(self, *arguments, cwd=None):
        return subprocess.run(["git", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", *arguments],
                              cwd=cwd or self.root, check=True, capture_output=True, text=True).stdout.strip()

    def put(self, path, data):
        target = self.root / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)

    def save(self):
        self.git("add", "-A")
        self.git("commit", "-q", "-m", "fixture")
        return self.git("rev-parse", "HEAD")

    def model(self, **changes):
        files = [self.repository.file_reference(self.commit, self.manifest, "manifest"),
                 self.repository.file_reference(self.commit, f"{repository.RUNTIME}/{FISH}.glb", "runtime-glb")]
        return {"kind": "model", "assetId": FISH, "title": "Fish", "exporter": "Fixture", "provenance": "Fixture", "licence": LICENCE,
                "rig": None, "dependencies": [], "files": files, "limitations": [], "outside": [
                    {"role": "editable-master", "bytes": 11, "sha256": canonical.sha256_hex(b"fish master"), "manifest": self.manifest}], **changes}

    def module(self, **changes):
        files = [self.repository.file_reference(self.commit, path, "module") for path in (f"{CORE}/README.md", f"{CORE}/random.ts")]
        return {"kind": "engine-module", "assetId": CORE, "title": "Core", "consumers": ["games/common"], "dependencies": [],
                "files": files, "limitations": [], **changes}

    def register(self, content):
        descriptor = finish(content)
        self.put(f"{revision_folder(descriptor['assetId'], descriptor['revision'])}/descriptor.json", canonical.serialize(descriptor))
        self.registry["entries"].append(build.registry_entry(descriptor))
        return descriptor

    def resolve(self, descriptor, stage="DEV", build_kind="isolated", **changes):
        return super().resolve(descriptor, stage, build_kind, **{"repository": self.repository, **changes})

    def refuse(self, pattern, descriptor, stage="DEV", **changes):
        with self.assertRaisesRegex(ContractError, pattern):
            self.resolve(descriptor, stage, **changes)

    def qualify(self, descriptor, closure=(), stage="DEV", **changes):
        entry = build.registry_entry(descriptor)
        document = {"schemaVersion": 1, "kind": "qualification", "subject": entry,
                    "checks": [{"name": "structure", "status": "passed", "method": "fixture", "result": "fixture"},
                               {"name": "master", "status": "not-checked", "method": "fixture", "result": "not at hand"}],
                    "review": {"reviewer": "fixture", "sameAccount": True, "reviewedOn": "2026-12-31", "verdict": "ready-for-test", "findings": ["fixture"]}}
        document = {**document, **changes}
        path, data = f"{revision_folder(entry['assetId'], entry['revision'])}/qualification.json", canonical.serialize(document)
        self.put(path, data)
        self.registry["stageReceipts"] = [r for r in self.registry["stageReceipts"] if r["subject"] != entry]
        receipt = build.build_test_receipt(
            descriptor=descriptor, closure=[{**build.registry_entry(item), "stage": stage} for item in closure], qualification_reference=path,
            qualification_sha256=canonical.sha256_hex(data), issued_by="fixture", issued_on="2026-12-31")
        self.registry["stageReceipts"].append(receipt)
        return path


class Development(RepositoryCase):
    def test_model_whose_master_is_not_at_hand(self):
        member = self.resolve(self.fish).members[-1]
        self.assertEqual(member.unchecked, ("masters.zip: fish/master.blend",))
        self.assertEqual(member.revision, member.content_sha256)

    def test_master_is_compared_when_it_is_at_hand(self):
        self.repository = Repository(self.root, self.large)
        self.assertEqual(self.resolve(self.fish).members[-1].unchecked, ())
        with zipfile.ZipFile(self.large / "masters.zip", "w") as archive:
            archive.writestr("fish/master.blend", b"FISH MASTER")
        self.refuse("other bytes than its manifest says", self.fish)

    def test_engine_module(self):
        self.assertEqual(self.resolve(self.core).members[-1].unchecked, ())

    def test_later_commits_change_nothing(self):
        self.put(f"{CORE}/random.ts", b"export const later = 1")
        self.save()
        self.resolve(self.core)

    def test_wrong_hash_or_size(self):
        for field, value in (("sha256", "0" * 64), ("bytes", 5)):
            content = self.model()
            content["files"][1][field] = value
            self.refuse("has other bytes at commit", self.register(content))

    def test_wrong_hash_of_the_master(self):
        content = self.model()
        content["outside"][0]["sha256"] = "0" * 64
        self.refuse("names no file with SHA-256", self.register(content))

    def test_changed_descriptor(self):
        path = self.root / revision_folder(FISH, self.fish["revision"]) / "descriptor.json"
        path.write_bytes(canonical.serialize({**self.fish, "title": "Other"}))
        self.refuse("does not match the content", self.fish)

    def test_paths_outside_the_allowed_folders(self):
        for path, reason in ((f"{CORE}/random.ts", "outside the folders of this model"), (f"{repository.MODELS}/{FISH}/../x.glb", "segment"),
                             (f"{repository.MODELS}/{BEAR}/x.glb", "outside the folders of this model")):
            content = self.model()
            content["files"][1]["path"] = path
            content["files"].sort(key=lambda item: item["path"])
            self.refuse(reason, self.register(content))
        content = self.module()
        content["files"][1]["path"] = f"{repository.RUNTIME}/{FISH}.glb"
        self.refuse("outside the folder of this module", self.register(content))

    def test_manifest_that_points_outside(self):
        self.put(self.manifest, canonical.serialize({"id": FISH, "files": [{"path": "../secret", "bytes": 11, "sha256": canonical.sha256_hex(b"fish master")}]}))
        self.commit = self.save()
        self.refuse("segment", self.register(self.model()))

    def test_symbolic_link(self):
        link = self.root / repository.MODELS / FISH / "link.glb"
        os.symlink("/etc/hostname", link)
        commit, content = self.save(), self.model()
        content["files"][1].update(path=f"{repository.MODELS}/{FISH}/link.glb", commit=commit)
        content["files"].sort(key=lambda item: item["path"])
        self.refuse("not a regular file", self.register(content))

    def test_model_without_a_master_or_with_an_unknown_id(self):
        self.refuse("names no editable master", self.register(self.model(outside=[])))
        for asset_id in ("whale", "ice"):
            self.refuse("is not a model in", self.register(self.model(assetId=asset_id)))

    def test_procedural_pickup_requires_its_pinned_source(self):
        pickup = "arctic-pickup"
        source = "3d-factory/producer/vehicle.py"
        model = f"{repository.MODELS}/{pickup}/first/model.glb"
        self.put(repository.INVENTORY, canonical.serialize({"assets": [{"id": pickup, "kind": "model"}]}))
        self.put(source, b"procedural source")
        self.put(model, b"pickup model")
        commit = self.save()
        files = [self.repository.file_reference(commit, path, role) for path, role in [(model, "runtime-glb"), (source, "producer")]]
        content = self.model(assetId=pickup, exporter=source, outside=[], files=files)
        self.resolve(self.register(content))
        self.refuse("names no editable master", self.register({**content, "files": files[:1]}))
        self.refuse("outside the folders", self.register({**content, "exporter": "other.py"}))
        bad = copy.deepcopy(content)
        bad["files"][1]["sha256"] = "0" * 64
        self.refuse("has other bytes at commit", self.register(bad))

    def test_module_must_be_complete(self):
        content = self.module()
        self.refuse("differ from the module", self.register({**content, "files": content["files"][:1]}))

    def test_dependencies(self):
        content = self.module(assetId="arctic-engine/net", dependencies=[build.dependency_reference(self.core, "rules")])
        self.put("arctic-engine/net/a.ts", b"net")
        commit = self.save()
        content["files"] = [self.repository.file_reference(commit, "arctic-engine/net/a.ts", "module")]
        net = self.register(content)
        self.assertEqual([m.asset_id for m in self.resolve(net).members], [CORE, "arctic-engine/net"])
        self.registry["revocations"] = [{"type": "revision", "assetId": CORE, "revision": self.core["revision"], "reason": "fixture defect", "revokedOn": "2026-12-31"}]
        self.refuse("revoked: fixture defect", net)
        self.registry["revocations"] = []
        self.registry["entries"].remove(build.registry_entry(self.core))
        self.refuse("not a registered revision", net)
        (self.root / revision_folder(CORE, self.core["revision"]) / "descriptor.json").unlink()
        self.refuse("file is missing", net)

    def test_repository_or_store_not_given(self):
        self.refuse("none was given", self.fish, repository=None)
        self.refuse("none was given", self.terrain, store=None)

    def test_release_build_refuses_every_stage(self):
        self.qualify(self.fish)
        for stage in ("DEV", "TST"):
            self.refuse("accepts PRD only", self.fish, stage, build_kind="release")
        for kind in ("isolated", "release"):
            self.refuse("no production authority", self.fish, "PRD", build_kind=kind)


class Nomination(RepositoryCase):
    def test_nominated(self):
        self.refuse("needs exactly one unrevoked TST receipt", self.fish, "TST")
        self.qualify(self.fish)
        self.assertEqual(self.resolve(self.fish, "TST").stage, "TST")

    def test_what_stops_a_nomination(self):
        good = {"name": "structure", "status": "passed", "method": "m", "result": "r"}
        review = {"reviewer": "x", "sameAccount": True, "reviewedOn": "2026-12-31", "verdict": "ready-for-test", "findings": ["x"]}
        for changes, reason in (
            ({"checks": [{**good, "status": "failed"}]}, "failed: "),
            ({"checks": [{**good, "status": "not-checked"}]}, "nothing was checked"),
            ({"review": {**review, "verdict": "not-ready"}}, "not ready"),
            ({"subject": build.registry_entry(self.core)}, "another revision"),
        ):
            with self.subTest(reason):
                self.qualify(self.fish, **changes)
                self.refuse(reason, self.fish, "TST")

    def test_qualification_with_other_bytes(self):
        path = self.qualify(self.fish)
        with (self.root / path).open("ab") as stream:
            stream.write(b"\n")
        self.refuse("other bytes than the receipt says", self.fish, "TST")

    def test_mixed_stages(self):
        content = self.model(dependencies=[build.dependency_reference(self.core, "fixture")])
        fish = self.register(content)
        self.qualify(fish)
        self.refuse("closure is not exact; missing", fish, "TST")
        self.qualify(fish, [self.core], "TST")
        self.refuse("arctic-engine/core .*needs exactly one unrevoked TST receipt", fish, "TST")
        self.qualify(self.core)
        self.resolve(fish, "TST")
        path = self.root / revision_folder(FISH, fish["revision"]) / "descriptor.json"
        path.write_bytes(canonical.serialize({**fish, "stage": "TST"}))
        self.refuse("without a matching stage receipt", fish, "TST")


class BearRecords(RepositoryCase):
    """The records keep their form, path and identity, and are only shown in the common one."""

    def setUp(self):
        super().setUp()
        lane = f"{repository.OLD_LANE}/{BEAR}/integration/first"
        for name in ("master.blend", "model.glb", "model.levels"):
            self.put(f"{lane}/{name}", f"bear {name}".encode())
        commit = self.save()
        reference = {name: {"commit": commit, "path": f"{lane}/{name}", "sha256": canonical.sha256_hex(f"bear {name}".encode())}
                     for name in ("master.blend", "model.glb", "model.levels")}
        self.record = {"schemaVersion": 1, "id": BEAR, "stage": "DEV", "source": reference["master.blend"], "runtime": reference["model.glb"],
                       "dependencies": [reference["model.levels"]], "rigVersion": "1", "animationVersion": "1", "exporter": "x", "commands": ["x"],
                       "author": "x", "license": "x", "provenance": "x", "changedRegions": ["x"]}

    def bear(self, **changes):
        record = {**self.record, **changes}
        revision = canonical.sha256_hex(canonical.serialize(record))
        self.put(f"{repository.OLD_LANE}/{BEAR}/integration/{revision}/stage.json", canonical.serialize({**record, "revision": revision}))
        self.registry["entries"].append({"assetId": BEAR, "revision": revision, "contentSha256": revision})
        return revision

    def open(self, revision):
        return super(RepositoryCase, self).resolve(self.fish, repository=self.repository, asset_id=BEAR, revision=revision).members[-1]

    def test_shown_as_a_model(self):
        member = self.open(self.bear())
        self.assertEqual([item["role"] for item in member.descriptor["files"]], ["editable-master", "runtime-glb", "levels"])

    def test_what_is_refused(self):
        wrong = copy.deepcopy(self.record["runtime"])
        wrong["sha256"] = "0" * 64
        for changes, reason in (({"runtime": wrong}, "has other bytes"), ({"stage": "TST"}, "something else"), ({"extra": 1}, "is not a DEV record"),
                                ({"runtime": {**wrong, "path": f"{CORE}/random.ts"}}, "outside the folders")):
            with self.subTest(reason), self.assertRaisesRegex(ContractError, reason):
                self.open(self.bear(**changes))
        revision = self.bear()
        self.put(f"{repository.MODELS}/{BEAR}/{revision}/descriptor.json", b"{}")
        with self.assertRaisesRegex(ContractError, "old and in the new place"):
            self.open(revision)


if __name__ == "__main__":
    unittest.main()
