import copy
import hashlib
from io import BytesIO
from PIL import Image
from artwork_factory import load_cells
from validate import check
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

    def test_single_decode_crops_and_hashes_match_previous_pipeline(self):
        spec = {"columns": 2, "rows": 1, "frames": ["idle", "walk"]}
        manifest = {"minimum_dimensions": [16, 8], "minimum_clear_margin_px": 1}
        image = Image.new("RGBA", (16, 8), (17, 91, 23, 0))
        image.paste((50, 80, 100, 150), (2, 2, 5, 6))
        image.paste((200, 80, 100, 255), (10, 1, 14, 5))
        raw = BytesIO()
        image.save(raw, format="PNG")
        data = raw.getvalue()
        baseline = check(BytesIO(data), spec, manifest)
        cells, hashes = {}, {}
        self.assertEqual(check(BytesIO(data), spec, manifest,
                               decoded_cells=cells, frame_digests=hashes), baseline)
        self.assertEqual(baseline[0], [])
        old_cells = load_cells(BytesIO(data), spec)
        self.assertEqual(list(cells), list(old_cells))
        for key, cell in old_cells.items():
            self.assertEqual(cells[key].size, cell.size)
            self.assertEqual(cells[key].tobytes(), cell.tobytes())
            crop = cell.crop(cell.getchannel("A").getbbox())
            clean = Image.new("RGBA", crop.size)
            clean.alpha_composite(crop)
            digest = hashlib.sha256(str(clean.size).encode() + clean.tobytes()).hexdigest()
            self.assertEqual(hashes[key], digest)

    def test_corrupt_bytes_cannot_produce_a_valid_sheet(self):
        spec = {"columns": 1, "rows": 1, "frames": ["idle"]}
        manifest = {"minimum_dimensions": [8, 8], "minimum_clear_margin_px": 1}
        cells, hashes = {}, {}
        errors, frames = check(BytesIO(b"not a PNG"), spec, manifest,
                               decoded_cells=cells, frame_digests=hashes)
        self.assertTrue(errors)
        self.assertEqual((frames, cells, hashes), ([], {}, {}))

if __name__=="__main__":
    unittest.main()
