"""An invented view, drawn in one colour. Not evidence of a landscape."""
import hashlib
import json
import struct
import tempfile
import unittest
import zipfile
import zlib
from pathlib import Path

import evidence as e
import landscape

REQUEST = json.loads((e.ROOT / "remote-factory/contracts/examples/landscape-capture.request.json").read_text())
COMMIT, HEAD, CASE = "b" * 40, "f" * 40, "fjord-overview--clear-daylight"
REPO = dict(id=1, full_name=e.REPO)


def png():
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 1920, 1080, 8, 2, 0, 0, 0)) +
            chunk(b"IDAT", zlib.compress(bytes((1920 * 3 + 1) * 1080), 1)) + chunk(b"IEND", b""))


class LandscapeTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        raw = json.dumps(REQUEST).encode()
        _, digest = e.validate_request(raw, "remote-factory/requests/" + REQUEST["sessionId"],
                                       "factory-requests/" + REQUEST["requestId"] + ".json")
        self.raw, self.backend, self.extra = raw, "webgpu", {}
        self.response = dict(
            schemaVersion="1.0.0", requestId=REQUEST["requestId"], sessionId=REQUEST["sessionId"],
            operation=REQUEST["operation"], requestSha256=digest, actor=dict(login="a", id=1, kind="User"),
            parameters=REQUEST["parameters"], resolved=dict(sceneCommit=COMMIT, layoutSha256="c" * 64),
            status="RUNNING", createdAt=REQUEST["createdAt"], updatedAt=REQUEST["createdAt"], sequence=1,
            runs=[dict(workflow="remote-factory-landscape.yml", runId=19, attempt=1)],
            artifacts=[], errors=[], limitations=[], evidence=None)
        self.run_ = dict(id=19, run_attempt=1, path=".github/workflows/remote-factory-landscape.yml",
                         event="workflow_dispatch", head_branch="main", status="completed", conclusion="success",
                         head_sha=HEAD, repository=REPO, head_repository=REPO,
                         display_title=f"REF {REQUEST['requestId']}:" + "0" * 32)

    def archive(self, target):
        image, producer = png(), dict(commits=[COMMIT], workingTreeDirty=False)
        digest, revision = hashlib.sha256(image).hexdigest(), "r-" + "1" * 32
        camera, light = CASE.split("--")
        record = json.dumps(dict(
            caseId=CASE, passed=True, problems=[], commit=COMMIT, workingTreeDirty=False, packageProducer=producer,
            image=dict(path=CASE + ".png", bytes=len(image), sha256=digest, width=1920, height=1080),
            receipt=dict(state="ready", errors=[], commit=COMMIT, backend=dict(actual=self.backend),
                         camera=dict(id=camera), lighting=dict(id=light), viewport=dict(width=1920, height=1080),
                         package=dict(scene=dict(revision=revision)))))
        summary = dict(schemaVersion=1, commit=COMMIT, backend=self.backend, missing=[], passed=True,
                       workingTreeDirty=False, packageProducer=producer, expected=[CASE], sceneRevision=revision,
                       cases=[dict(caseId=CASE, receiptSha256=hashlib.sha256(record.encode()).hexdigest(),
                                   imageSha256=digest, backend=self.backend, passed=True, problems=[])])
        with zipfile.ZipFile(target, "w") as z:
            for name, data in {CASE + ".png": image, CASE + ".json": record,
                               "captures.json": json.dumps(summary), **self.extra}.items():
                z.writestr(name, data)

    def verify(self, **changes):
        source = self.folder / "source.zip"
        self.archive(source)
        artifact = dict(id=5, name=f"ref-landscape-{REQUEST['requestId']}", size_in_bytes=source.stat().st_size,
                        expired=False, expires_at="2099-01-01T00:00:00Z", digest="sha256:" + e.sha(source.read_bytes()),
                        workflow_run=dict(id=19, head_sha=HEAD, repository_id=1, head_repository_id=1)) | changes
        return landscape.verify(self.response, self.raw, self.run_, [artifact], self.folder,
                                lambda a, target: target.write_bytes(source.read_bytes()))

    def reject(self, code, **changes):
        with self.assertRaises(e.EvidenceError) as caught:
            self.verify(**changes)
        self.assertEqual(caught.exception.code, code)

    def test_receipt(self):
        summary, artifacts = self.verify()
        self.assertEqual((summary["pictures"][0]["case"], summary["backends"]), (CASE, ["webgpu"]))
        e.validate_response({**self.response, "status": "SUCCEEDED", "evidence": summary, "artifacts": artifacts})

    def test_fallback_to_webgl(self):
        self.backend = "webgl2"
        self.reject("CAPTURE_INVALID")

    def test_another_commit(self):
        self.response["resolved"]["sceneCommit"] = "d" * 40
        self.reject("CAPTURE_INVALID")

    def test_wrong_archive(self):
        self.reject("ARTIFACT_CORRUPT", digest="sha256:" + "0" * 64)

    def test_wrong_name(self):
        self.reject("ARTIFACT_MISSING", name="other")

    def test_expired(self):
        self.reject("ARTIFACT_EXPIRED", expired=True)

    def test_path_outside(self):
        self.extra = {"../x": "bad"}
        self.reject("ARTIFACT_CORRUPT")


if __name__ == "__main__":
    unittest.main()
