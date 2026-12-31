import copy
import io
import unittest
from datetime import datetime, timezone

from PIL import Image
from vpt_defect import record_defect, sha, verify_record


class DefectRecordTests(unittest.TestCase):
    def setUp(self):
        buf = io.BytesIO()
        Image.new('RGB', (1920, 1080), 'white').save(buf, format='PNG')
        self.data = buf.getvalue()
        self.path = 'first/engine-spawn.png'
        self.originals = {self.path: self.data}
        self.now = datetime(2026, 12, 30, tzinfo=timezone.utc)
        self.manifest = dict(schemaVersion=1, repository='wvsever/IceCrisis', checkout='a'*40,
                             scope='targeted-engine-witness-v1', backend='webgpu', workflowRun=1,
                             runAttempt=1, artifactId=2, artifactExpiresAt='2027-01-06T00:00:00Z',
                             artifactUrl='https://github.com/wvsever/IceCrisis/actions/runs/1/artifacts/2',
                             artifactDigest='sha256:'+'b'*64, cases=[dict(session='first',
                                 caseId='engine-spawn', original=self.path, sha256=sha(self.data),
                                 bytes=len(self.data), stateSha256='c'*64, buildDigest='d'*64,
                                 actualBackend='webgpu', model={'revision':'e'*64}, config={})])
        self.observation = dict(reviewer='reviewer', region='ice', severity='minor', observed='edge',
                                expected='smooth', owner='environment', correction='inspect')

    def record(self):
        return record_defect(self.manifest, self.originals, 'first', 'engine-spawn', 646,
                             self.observation, self.now)

    def test_roundtrip(self):
        record, data = self.record()
        self.assertEqual(data, self.data)
        self.assertEqual(verify_record(record, data, self.now)['localOriginal'], 'VERIFIED_BYTES')
        self.assertEqual(record['acceptance'], 'NOT_ASSESSED')

    def test_distinct_workflow_and_game_commits(self):
        self.manifest["workflowHead"] = "f"*40
        self.manifest["selectionVerification"] = "EXPECTED_DEV_SELECTION_MATCHED"
        self.manifest["expectedSelection"] = {"gameCommit": self.manifest["checkout"]}
        record, data = self.record()
        self.assertEqual(record["workflowHead"], "f"*40)
        self.assertEqual(record["checkout"], "a"*40)
        self.assertEqual(record["expectedSelection"], self.manifest["expectedSelection"])
        self.assertEqual(verify_record(record, data, self.now)["localOriginal"], "VERIFIED_BYTES")

    def test_retained_original_after_expiry(self):
        record, data = self.record()
        result = verify_record(record, data, datetime(2027, 1, 7, tzinfo=timezone.utc))
        self.assertEqual(result['artifactAvailability'], 'EXPIRED')
        self.assertEqual(result['localOriginal'], 'VERIFIED_BYTES')

    def test_expired_creation(self):
        self.manifest['artifactExpiresAt'] = '2026-12-29T00:00:00Z'
        with self.assertRaises(ValueError):
            self.record()

    def test_missing_digest(self):
        self.manifest['artifactDigest'] = None
        with self.assertRaises(ValueError):
            self.record()

    def test_duplicate_case(self):
        self.manifest['cases'] *= 2
        with self.assertRaises(ValueError):
            self.record()

    def test_missing_observation(self):
        self.observation['expected'] = ' '
        with self.assertRaises(ValueError):
            self.record()

    def test_modified_record(self):
        record, data = self.record()
        record['observation']['observed'] = 'different'
        with self.assertRaises(ValueError):
            verify_record(record, data, self.now)

    def test_substituted_png(self):
        record, data = self.record()
        altered = data[:-1] + bytes([data[-1] ^ 1])
        with self.assertRaises(ValueError):
            verify_record(record, altered, self.now)

    def test_wrong_artifact_url(self):
        self.manifest['artifactUrl'] += '3'
        with self.assertRaises(ValueError):
            self.record()


if __name__ == '__main__':
    unittest.main()
