import copy
import io
import unittest

from PIL import Image
from vpt_comparison import compare_verified, digest


def fixture():
    image = Image.new("RGB", (1920, 1080), "black")
    buf = io.BytesIO()
    image.save(buf, format="PNG")
    data = buf.getvalue()
    path = "first/engine-spawn.png"
    row = dict(session="first", caseId="engine-spawn", original=path,
               bytes=len(data), sha256=digest(data), actualBackend="webgpu",
               config=dict(seed=1, quality="low", light="daylight", camera="steady",
                           viewport={"width":1920,"height":1080}, dpr=1, tick=0,
                           hud=True, course="a"*64, tape="b"*64, cameraTransform={"fov":58}),
               model={"revision":"c"*64}, buildDigest="d"*64, stateSha256="e"*64,
               browser="153", provenanceFrame=dict(renderer="WebGPU",threeRevision="188",
                   adapter={"architecture":"swiftshader"}, device={}, environment="software-observed"))
    rows = []
    originals = {}
    for session in ("first", "second"):
        for case, tick in (("engine-spawn", 0), ("engine-tick-2", 2)):
            entry = copy.deepcopy(row)
            path = f"{session}/{case}.png"
            entry.update(session=session, caseId=case, original=path)
            entry["config"]["tick"] = tick
            rows.append(entry)
            originals[path] = data
    return dict(schemaVersion=1, repository="wvsever/IceCrisis", scope="targeted-engine-witness-v1",
                backend="webgpu", checkout="a"*40, workflowRun=1, runAttempt=1, artifactId=2,
                artifactUrl="https://github.com/wvsever/IceCrisis/actions/runs/1/artifacts/2",
                artifactExpiresAt="2027-01-06T00:00:00Z", cases=rows), originals


class ComparisonTests(unittest.TestCase):
    def setUp(self):
        self.before, self.data = fixture()
        self.after = copy.deepcopy(self.before)
        self.other = dict(self.data)

    def compare(self):
        return compare_verified(self.before, self.data, self.after, self.other)

    def test_identical(self):
        result = self.compare()
        self.assertEqual(result["status"], "MATCHED_CONFIGURATION_AND_STATE")
        self.assertTrue(result["cases"][0]["metrics"]["pixelsEqual"])

    def test_workflow_and_selection_reference(self):
        self.after["workflowHead"] = "f"*40
        self.after["selectionVerification"] = "EXPECTED_DEV_SELECTION_MATCHED"
        self.after["expectedSelection"] = {"gameCommit": self.after["checkout"]}
        reference = self.compare()["cases"][0]["after"]
        self.assertEqual(reference["workflowHead"], "f"*40)
        self.assertEqual(reference["checkout"], self.after["checkout"])
        self.assertEqual(reference["expectedSelection"], self.after["expectedSelection"])

    def test_course_mismatch_even_if_state_matches(self):
        self.after["cases"][0]["config"]["course"] = "f"*64
        result = self.compare()
        self.assertEqual(result["status"], "UNMATCHED_CONFIGURATION_OR_STATE")
        self.assertEqual(result["cases"][0]["mismatchFields"], ["course"])

    def test_state_mismatch_even_if_configuration_matches(self):
        self.after["cases"][0]["stateSha256"] = "f"*64
        self.assertEqual(self.compare()["cases"][0]["mismatchFields"], ["stateSha256"])

    def test_environment_missing(self):
        self.after["cases"][0]["provenanceFrame"] = None
        self.assertEqual(self.compare()["cases"][0]["mismatchFields"], ["rendererEnvironmentUnavailable"])

    def test_renderer_change(self):
        self.after["cases"][0]["provenanceFrame"]["threeRevision"] = "189"
        self.assertEqual(self.compare()["cases"][0]["mismatchFields"], ["renderer.threeRevision"])

    def test_model_change_is_separate(self):
        self.after["cases"][0]["model"]["revision"] = "f"*64
        result = self.compare()["cases"][0]
        self.assertTrue(result["matched"])
        self.assertTrue(result["modelChanged"])

    def test_original_substitution(self):
        self.other[next(iter(self.other))] = b"corrupted"
        with self.assertRaises(ValueError):
            self.compare()

    def test_empty_manifests(self):
        self.before["cases"] = self.after["cases"] = []
        self.data = self.other = {}
        with self.assertRaises(ValueError):
            self.compare()

    def test_equally_incomplete_manifests_and_originals(self):
        row = self.before["cases"].pop()
        self.after["cases"].pop()
        self.data.pop(row["original"])
        self.other.pop(row["original"])
        with self.assertRaisesRegex(ValueError, "incomplete catalogue"):
            self.compare()

    def test_unexpected_original(self):
        self.other["extra.png"] = b"extra"
        with self.assertRaises(ValueError):
            self.compare()

    def test_single_pixel_change(self):
        image = Image.new("RGB", (1920,1080), "black")
        image.putpixel((10,20),(255,0,0))
        buf = io.BytesIO()
        image.save(buf,format="PNG")
        data = buf.getvalue()
        row = self.after["cases"][0]
        self.other[row["original"]] = data
        row.update(bytes=len(data), sha256=digest(data))
        result = self.compare()["cases"][0]
        self.assertTrue(result["matched"])
        self.assertFalse(result["pngBytesEqual"])
        self.assertEqual(result["metrics"]["changedPixels"], 1)
        self.assertEqual(result["metrics"]["changedBounds"], [10,20,11,21])


if __name__ == "__main__":
    unittest.main()
