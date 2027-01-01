"""Invented pictures of one colour. Not evidence of a game."""
import io
import json
import tempfile
import unittest
import zipfile
from pathlib import Path

from PIL import Image

import evidence as e
import games

REQUEST = json.loads((e.ROOT / "remote-factory/contracts/examples/games-capture.request.json").read_text())
COMMIT, HEAD, PART = "b" * 40, "f" * 40, REQUEST["parameters"]["part"]
REPO = dict(id=1, full_name=e.REPO)
VIEWS = json.dumps(dict(size="64x36", parts={PART: dict(pictures=2)})).encode()


def png(size=(64, 36)):
    out = io.BytesIO()
    Image.new("RGB", size).save(out, "PNG")
    return out.getvalue()


class GamesTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        self.raw = json.dumps(REQUEST).encode()
        _, digest = e.validate_request(self.raw, "remote-factory/requests/" + REQUEST["sessionId"],
                                       "factory-requests/" + REQUEST["requestId"] + ".json")
        self.response = dict(
            schemaVersion="1.0.0", requestId=REQUEST["requestId"], sessionId=REQUEST["sessionId"],
            operation=REQUEST["operation"], requestSha256=digest, actor=dict(login="a", id=1, kind="User"),
            parameters=REQUEST["parameters"], resolved=dict(gameCommit=COMMIT, viewsSha256=e.sha(VIEWS)),
            status="RUNNING", createdAt=REQUEST["createdAt"], updatedAt=REQUEST["createdAt"], sequence=1,
            runs=[dict(workflow="remote-factory-games.yml", runId=19, attempt=1)],
            artifacts=[], errors=[], limitations=[], evidence=None)
        self.run_ = dict(id=19, run_attempt=1, path=".github/workflows/remote-factory-games.yml",
                         event="workflow_dispatch", head_branch="main", status="completed", conclusion="success",
                         head_sha=HEAD, repository=REPO, head_repository=REPO,
                         display_title=f"REF {REQUEST['requestId']}:" + "0" * 32)
        self.files = {"start.png": png(), "close.png": png()}
        self.record = dict(part=PART, good=True, commit=COMMIT, changed=[])

    def verify(self, views=VIEWS):
        rows = [dict(file=n, bytes=len(d), width=64, height=36, sha256=e.sha(d)) for n, d in self.files.items()]
        source = self.folder / "source.zip"
        with zipfile.ZipFile(source, "w") as z:
            for name, data in {**self.files, "part.json": json.dumps(dict(pictures=rows) | self.record)}.items():
                z.writestr(name, data)
        artifact = dict(id=5, name=f"ref-games-{REQUEST['requestId']}", size_in_bytes=source.stat().st_size,
                        expired=False, expires_at="2099-01-01T00:00:00Z", digest="sha256:" + e.sha(source.read_bytes()),
                        workflow_run=dict(id=19, head_sha=HEAD, repository_id=1, head_repository_id=1))
        return games.verify(self.response, self.raw, self.run_, [artifact], self.folder,
                            lambda a, target: target.write_bytes(source.read_bytes()), lambda commit: views)

    def reject(self, code, **options):
        with self.assertRaises(e.EvidenceError) as caught:
            self.verify(**options)
        self.assertEqual(caught.exception.code, code)

    def test_receipt(self):
        summary, artifacts = self.verify()
        self.assertEqual([p["case"] for p in summary["pictures"]], [PART + "/start", PART + "/close"])
        e.validate_response({**self.response, "status": "SUCCEEDED", "evidence": summary, "artifacts": artifacts})

    def test_not_this_set(self):
        for change in (dict(good=False), dict(part="other"), dict(commit="d" * 40), dict(changed=[" M games/x"])):
            with self.subTest(change):
                self.setUp()
                self.record |= change
                self.reject("CAPTURE_INVALID")

    def test_a_picture_too_few(self):
        del self.files["close.png"]
        self.reject("INVENTORY_INCOMPLETE")

    def test_another_file_than_recorded(self):
        self.record["pictures"] = [dict(file=n, bytes=len(d), sha256="0" * 64) for n, d in self.files.items()]
        self.reject("ARTIFACT_CORRUPT")

    def test_another_size(self):
        self.files["close.png"] = png((32, 18))
        self.reject("CAPTURE_INVALID")

    def test_another_list_of_views(self):
        self.reject("MANIFEST_MISMATCH", views=VIEWS + b" ")


if __name__ == "__main__":
    unittest.main()
