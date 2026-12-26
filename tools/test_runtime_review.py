import copy
import json
import unittest
from runtime_review import ROOT, validate_contract, disposition, sequences

class RuntimeReviewTests(unittest.TestCase):
    def setUp(self):
        self.manifest=json.loads((ROOT/"manifest.json").read_text())
    def test_manifest(self):
        validate_contract(self.manifest)
    def test_reordered_character_frames(self):
        m=copy.deepcopy(self.manifest)
        f=m["sheets"]["characters/lead-a.png"]["frames"]
        f[1],f[2]=f[2],f[1]
        with self.assertRaises(ValueError):
            validate_contract(m)
    def test_missing_sheet(self):
        del self.manifest["sheets"]["characters/cub-b.png"]
        with self.assertRaises(ValueError):
            validate_contract(self.manifest)
    def test_acceptance_is_hash_bound(self):
        name="candidates/environment/floes-tall.png"
        self.assertEqual(disposition(name,{"git_blob_sha":"cabbd0f671eb0019a3f7e76b5c381292e3c080e4"})["status"],"ACCEPTED")
        self.assertEqual(disposition(name,{"git_blob_sha":"0"*40})["status"],"UNVERIFIED")
    def test_rejected_role_mapping(self):
        self.assertEqual(disposition("assets/characters/project-manager-a.png",{"git_blob_sha":"0f9abed3e0b0406886c1e352680cec49e97c6436"})["status"],"REJECTED")
        self.assertEqual(disposition("assets/characters/lead-a.png",{"git_blob_sha":"c3987a0ecba52c6ea90f22dc54ddd992efa6e2c0"})["status"],"REJECTED")
    def test_corrected_role_mapping(self):
        self.assertEqual(disposition("assets/characters/auditor-a.png",{"git_blob_sha":"0f9abed3e0b0406886c1e352680cec49e97c6436"})["status"],"UNVERIFIED")
        self.assertEqual(disposition("assets/characters/project-manager-a.png",{"git_blob_sha":"c3987a0ecba52c6ea90f22dc54ddd992efa6e2c0"})["status"],"UNVERIFIED")
    def test_ice_sequences(self):
        f=self.manifest["sheets"]["environment/floes-tall.png"]["frames"]
        self.assertEqual(sequences("environment/floes-tall.png",f)["B"],f[4:])

if __name__=="__main__":
    unittest.main()
