"""Models of the 3D Factory and modules of the Arctic Engine: their files are in Git, each at a named commit.

    3d-factory/development/assets/<id>/<revision>/descriptor.json      a model
    arctic-engine/development/<module>/<revision>/descriptor.json      an engine module
    games/arctic-leap/development/assets/polar-bear-cub/integration/<revision>/stage.json      a record of the bear, read only

A large file outside Git is named by a manifest (docs/architecture/decisions/0006-large-files-stay-out-of-git.md). It is
compared when the shared project files are at hand, and is otherwise reported as not checked.
"""

from __future__ import annotations

import subprocess
import zipfile
from pathlib import Path, PurePosixPath
from typing import Any, Mapping

from . import canonical, paths
from .closure import Member
from .descriptor import DESCRIPTOR_FILE, check_descriptor
from .errors import ContractError
from .receipts import check_date, check_unique
from .schema import check_document

Json = Mapping[str, Any]
ENGINE, INVENTORY = "arctic-engine/", "3d-factory/manifest.json"
MODELS, RUNTIME = "3d-factory/development/assets", "games/arctic-leap/game/public/models"
BEAR, OLD_LANE = "polar-bear-cub", "games/arctic-leap/development/assets"
QUALIFICATION_FILE = "qualification.json"
SUFFIXES = {"runtime-glb": ".glb", "levels": ".levels", "editable-master": ".blend"}
_BEAR_FIELDS = frozenset({
    "schemaVersion", "id", "stage", "revision", "source", "runtime", "dependencies", "rigVersion", "animationVersion",
    "exporter", "commands", "author", "license", "provenance", "changedRegions",
})


def revision_folder(asset_id: str, revision: str) -> str:
    """Where the descriptor of a new revision is."""
    if asset_id.startswith(ENGINE):
        return f"{ENGINE}development/{asset_id.removeprefix(ENGINE)}/{revision}"
    return f"{MODELS}/{asset_id}/{revision}"


class Repository:
    """The checkout at `root`. `project_files` is the folder with the large files, if it can be reached."""

    def __init__(self, root: Path, project_files: Path | None = None) -> None:
        self.root, self.project_files = Path(root), project_files
        self._identities: dict[tuple[str, str], tuple[int, str]] = {}

    # Files at a commit

    def read(self, commit: str, path: str) -> bytes:
        """The bytes of a regular file at a commit."""
        paths.check_relative_path(path)
        entry = self._git("ls-tree", "--full-tree", commit, "--", path).decode("utf-8", "replace")
        if not entry.startswith("100644 blob ") or entry.count("\n") != 1:
            raise ContractError(f"{path}: is not a regular file at commit {commit}")
        return self._git("cat-file", "blob", entry.split()[2])

    def identity(self, commit: str, path: str) -> tuple[int, str]:
        """Size and SHA-256 of a file at a commit, which never change."""
        if (commit, path) not in self._identities:
            data = self.read(commit, path)
            self._identities[commit, path] = len(data), canonical.sha256_hex(data)
        return self._identities[commit, path]

    def listing(self, commit: str, folder: str) -> list[str]:
        """Every file below a folder at a commit."""
        paths.check_relative_path(folder)
        return self._git("ls-tree", "-r", "-z", "--name-only", "--full-tree", commit, "--", f"{folder}/").decode("utf-8", "replace").split("\0")[:-1]

    def file_reference(self, commit: str, path: str, role: str) -> dict[str, Any]:
        """An item for `files` of a descriptor."""
        size, digest = self.identity(commit, path)
        return {"path": path, "role": role, "bytes": size, "sha256": digest, "commit": commit}

    def _git(self, *arguments: str) -> bytes:
        try:
            result = subprocess.run(["git", "--literal-pathspecs", "-C", str(self.root), *arguments], capture_output=True, check=False)
        except OSError as error:
            raise ContractError(f"cannot run git: {error.strerror}") from None
        if result.returncode:
            raise ContractError(f"git {arguments[0]}: {result.stderr.decode('utf-8', 'replace').strip()}")
        return result.stdout

    # Revisions

    def load(self, asset_id: str, revision: str) -> Member:
        """Load one exact revision, from the new place or the bear's old one, and verify every file it names."""
        try:
            descriptor, folder = self._descriptor(asset_id, revision)
            unchecked = self._check(descriptor)
        except ContractError as error:
            raise ContractError(f"{asset_id} {revision}: {error}") from None
        return Member(asset_id, revision, revision, self.root / folder, descriptor, tuple(unchecked))

    def _descriptor(self, asset_id: str, revision: str) -> tuple[dict[str, Any], str]:
        new, old = revision_folder(asset_id, revision), f"{OLD_LANE}/{BEAR}/integration/{revision}"
        if asset_id == BEAR and (self.root / old / "stage.json").exists():
            if (self.root / new / DESCRIPTOR_FILE).exists():
                raise ContractError("has a record in the old and in the new place")
            record = canonical.parse(paths.read_regular_file(self.root, f"{old}/stage.json"))
            return self._from_bear_record(record, revision), old
        descriptor = canonical.parse(paths.read_regular_file(self.root, f"{new}/{DESCRIPTOR_FILE}"))
        check_descriptor(descriptor)
        if (descriptor.get("assetId"), descriptor["revision"]) != (asset_id, revision):
            raise ContractError(f"{new}: holds {descriptor.get('assetId')} {descriptor['revision']}")
        return descriptor, new

    def _from_bear_record(self, record: Any, revision: str) -> dict[str, Any]:
        """Show a frozen DEV record of the bear as a model. The record stays the identity: its revision is its own hash."""
        if not isinstance(record, dict) or record.keys() != _BEAR_FIELDS:
            raise ContractError("stage.json: is not a DEV record of the bear")
        body = {key: value for key, value in record.items() if key != "revision"}
        if not record["revision"] == revision == canonical.sha256_hex(canonical.serialize(body)):
            raise ContractError("stage.json: revision does not match the content")
        if (record["schemaVersion"], record["id"], record["stage"]) != (1, BEAR, "DEV"):
            raise ContractError("stage.json: is about something else")
        references = [(record["source"], "editable-master"), (record["runtime"], "runtime-glb")]
        if not isinstance(record["dependencies"], list):
            raise ContractError("stage.json: dependencies are not a list")
        references += [(item, "") for item in record["dependencies"]]
        files = []
        for item, role in references:
            if not isinstance(item, dict) or item.keys() != {"commit", "path", "sha256"} or not all(isinstance(v, str) for v in item.values()):
                raise ContractError("stage.json: a file reference is not valid")
            suffix = PurePosixPath(item["path"]).suffix
            role = role or {".levels": "levels", ".py": "producer", ".json": "record"}.get(suffix, "evidence")
            # The record gives no size, so that of the committed file is shown. The hash is compared like any other.
            files.append({**item, "role": role, "bytes": self.identity(item["commit"], item["path"])[0]})
        descriptor = {
            "schemaVersion": 1, "kind": "model", "assetId": BEAR, "title": "Adult polar bear", "revision": revision,
            "stage": "DEV", "stageReceipt": None, "exporter": record["exporter"], "provenance": record["provenance"],
            "licence": {"name": record["license"], "attribution": record["author"]},
            "rig": {"version": record["rigVersion"], "animations": record["animationVersion"]},
            "dependencies": [], "files": sorted(files, key=lambda item: item["path"]), "outside": [], "limitations": [],
        }
        check_document(descriptor, "model")
        return descriptor

    def _check(self, descriptor: Json) -> list[str]:
        """Compare every file with its hash. Returns the files outside Git that could not be opened here."""
        asset_id, files = descriptor["assetId"], descriptor["files"]
        names = [item["path"] for item in files]
        check_unique(names, "$.files", "path")
        if names != sorted(names):
            raise ContractError("$.files: must be sorted by path")
        if descriptor["kind"] == "model":
            self._check_model(descriptor)
        else:
            self._check_module(descriptor)
        contents = {}
        for item in files:
            if self.identity(item["commit"], item["path"]) != (item["bytes"], item["sha256"]):
                raise ContractError(f"{item['path']}: has other bytes at commit {item['commit']} than the descriptor says")
            if item["role"] == "manifest":
                contents[item["path"]] = canonical.parse(self.read(item["commit"], item["path"]))
        return [name for item in descriptor.get("outside", []) if (name := self._check_outside(item, contents, asset_id))]

    def _check_model(self, descriptor: Json) -> None:
        asset_id = descriptor["assetId"]
        inventory = canonical.read_json(self.root / INVENTORY)
        if not any(item["id"] == asset_id and item["kind"] == "model" for item in inventory["assets"]):
            raise ContractError(f"is not a model in {INVENTORY}")
        folders = (f"{MODELS}/{asset_id}/", f"{OLD_LANE}/{asset_id}/")
        shipped = {f"{RUNTIME}/{asset_id}.glb", f"{RUNTIME}/{asset_id}.levels"}
        for item in descriptor["files"]:
            paths.check_relative_path(item["path"])
            # A procedural model may name its exact, committed Python exporter as its editable source.
            procedural_source = (item["role"] == "producer" and item["path"] == descriptor["exporter"]
                                 and item["path"].startswith("3d-factory/producer/") and item["path"].endswith(".py"))
            if not item["path"].startswith(folders) and item["path"] not in shipped and not procedural_source:
                raise ContractError(f"{item['path']}: is outside the folders of this model")
            if not item["path"].endswith(SUFFIXES.get(item["role"], "")):
                raise ContractError(f"{item['path']}: is no {item['role']}")
        roles = [item["role"] for item in descriptor["files"]]
        if roles.count("runtime-glb") != 1:
            raise ContractError("$.files: needs exactly one runtime-glb")
        has_procedural_source = any(item["role"] == "producer" and item["path"] == descriptor["exporter"]
                                    and item["path"].startswith("3d-factory/producer/") and item["path"].endswith(".py")
                                    for item in descriptor["files"])
        if "editable-master" not in roles + [item["role"] for item in descriptor["outside"]] and not has_procedural_source:
            raise ContractError("names no editable master, neither in Git nor through a manifest, nor an exact procedural source")

    def _check_module(self, descriptor: Json) -> None:
        folder, files = descriptor["assetId"], descriptor["files"]
        if len({item["commit"] for item in files}) != 1:
            raise ContractError("$.files: a module is one commit")
        for item in files:
            inside = item["path"].startswith(f"{folder}/")
            if inside != (item["role"] == "module") or not inside and not item["path"].startswith(f"{ENGINE}tests/"):
                raise ContractError(f"{item['path']}: is outside the folder of this module and the tests of the engine")
        named = [item["path"] for item in files if item["role"] == "module"]
        if named != (present := sorted(self.listing(files[0]["commit"], folder))):
            raise ContractError(f"$.files: differ from the module at its commit: {sorted(set(named) ^ set(present))}")

    def _check_outside(self, item: Json, manifests: Mapping[str, Any], asset_id: str) -> str | None:
        manifest = manifests.get(item["manifest"])
        if manifest is None:
            raise ContractError(f"$.outside: {item['manifest']} is not a manifest in $.files")
        if not isinstance(manifest, dict) or manifest.get("id") != asset_id or not isinstance(manifest.get("files"), list):
            raise ContractError(f"{item['manifest']}: is not a manifest of this model")
        found = [entry for entry in manifest["files"]
                 if isinstance(entry, dict) and (entry.get("sha256"), entry.get("bytes")) == (item["sha256"], item["bytes"])]
        if not found:
            raise ContractError(f"{item['manifest']}: names no file with SHA-256 {item['sha256']}")
        path, member = found[0].get("path"), found[0].get("archiveMember")
        paths.check_relative_path(path)
        name = f"{path}: {member}" if member else path
        if self.project_files is None or not (self.project_files / path).exists():
            return name
        if member:
            try:
                with zipfile.ZipFile(self.project_files / path) as archive:
                    if archive.getinfo(member).file_size != item["bytes"]:
                        raise ContractError(f"{name}: has another size than its manifest says")
                    data = archive.read(member)
            except (KeyError, OSError, zipfile.BadZipFile) as error:
                raise ContractError(f"{name}: cannot be read: {error}") from None
        else:
            data = paths.read_regular_file(self.project_files, path)
        if (len(data), canonical.sha256_hex(data)) != (item["bytes"], item["sha256"]):
            raise ContractError(f"{name}: has other bytes than its manifest says")
        return None

    # Nomination to TST

    def check_qualification(self, member: Member, receipt: Json) -> None:
        """The receipt must name the exact qualification beside the revision, and that must speak for a nomination."""
        path = f"{revision_folder(member.asset_id, member.revision)}/{QUALIFICATION_FILE}"
        where = f"{member.asset_id} {receipt['receiptId']}"
        if receipt["technicalQualification"]["reference"] != path:
            raise ContractError(f"{where}: the qualification must be {path}")
        data = paths.read_regular_file(self.root, path)
        if canonical.sha256_hex(data) != receipt["technicalQualification"]["sha256"]:
            raise ContractError(f"{where}: {path} has other bytes than the receipt says")
        try:
            document = canonical.parse(data)
            check_qualification(document)
        except ContractError as error:
            raise ContractError(f"{path}: {error}") from None
        if document["subject"] != receipt["subject"]:
            raise ContractError(f"{path}: is about another revision")


def check_qualification(document: Any) -> None:
    """Something that failed, or that the reviewer turned down, cannot be nominated. What was not checked is only shown."""
    check_document(document, "qualification")
    check_unique([item["name"] for item in document["checks"]], "$.checks", "name")
    if failed := [item["name"] for item in document["checks"] if item["status"] == "failed"]:
        raise ContractError(f"$.checks: failed: {failed}")
    if not any(item["status"] == "passed" for item in document["checks"]):
        raise ContractError("$.checks: nothing was checked")
    check_date(document["review"]["reviewedOn"], "$.review.reviewedOn")
    if document["review"]["verdict"] != "ready-for-test":
        raise ContractError("$.review: the reviewer says that it is not ready")


def finish(content: dict[str, Any]) -> dict[str, Any]:
    """Add the revision to the fields of a model or engine module, for descriptor.json."""
    content = canonical.parse(canonical.serialize({"schemaVersion": 1, **content}))
    descriptor = {**content, "revision": canonical.revision_of(content), "stage": "DEV", "stageReceipt": None}
    check_descriptor(descriptor)
    return descriptor
