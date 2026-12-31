import copy
import json
import unittest

from vpt_anatomy_slice import SLICE, anatomy_plan, verify_anatomy_case


class AnatomySliceTests(unittest.TestCase):
    def setUp(self):
        self.head = "a" * 40
        self.model = {"stage": "legacy-approved", "revision": "b" * 64, "sha256": "c" * 64}
        self.origin = {"head": self.head, "modelSha256": self.model["sha256"]}
        self.base = "visual-capture/test/anatomy/"
        self.path = self.base + "anatomy-index.json"
        self.index = dict(catalogueVersion=2, profile="slice", complete=True, backend="webgl2",
                          seed=20261227, viewport={"width":1920,"height":1080}, dpr=1,
                          light="daylight", quality="low", model=self.model, limitations=[],
                          cases=[], results=[])
        self.files = {}
        for case, (region, kind, view, hud) in SLICE.items():
            spec = dict(id=case, region=region, kind=kind, tick=0, hud=hud, profile="steady")
            if view:
                spec["view"] = view
            self.index["cases"].append(spec)
            receipt = case + "/capture-run.json"
            self.index["results"].append(dict(id=case,status="captured",checkout=self.head,
                                               receipt=receipt,png=case+"/"+case+".png",sha256="d"*64))
            self.files[self.base + receipt] = b"{}"

    def plan(self):
        self.files[self.path] = json.dumps(self.index).encode()
        return anatomy_plan(self.files, self.origin, "webgl2")

    def test_exact_slice(self):
        index, plan = self.plan()
        self.assertEqual(len(plan), 3)
        self.index["baseLight"] = self.index.pop("light")
        for version in (3, 4, 5, 6, 7, 8, 9):
            self.index["catalogueVersion"] = version
            self.assertEqual(len(self.plan()[1]), 3)
        self.index["catalogueVersion"] = 10
        with self.assertRaises(ValueError):
            self.plan()

    def test_batch_index_substitution(self):
        self.index["execution"] = {"mode": "experimental-camera-batch"}
        with self.assertRaises(ValueError):
            self.plan()

    def test_isolation_spec_substitution(self):
        self.index["cases"][0]["diagnosticEnvironment"] = "isolated"
        with self.assertRaises(ValueError):
            self.plan()

    def test_pose_spec_substitution(self):
        self.index["cases"][0]["diagnosticPose"] = "metrics"
        with self.assertRaises(ValueError):
            self.plan()

    def test_missing_case(self):
        self.index["cases"].pop()
        with self.assertRaises(ValueError):
            self.plan()

    def test_failed_case(self):
        self.index["results"][0]["status"] = "failed"
        with self.assertRaises(ValueError):
            self.plan()

    def test_extra_receipt(self):
        self.files[self.base + "other/capture-run.json"] = b"{}"
        with self.assertRaises(ValueError):
            self.plan()

    def test_unsafe_result_path(self):
        self.index["results"][0]["png"] = "../wrong.png"
        with self.assertRaises(ValueError):
            self.plan()

    def test_actual_view(self):
        index, plan = self.plan()
        spec, result = plan[self.base + "pb-preview-left/capture-run.json"]
        settings = {k:index[k] for k in ("model","backend","seed","viewport","dpr","quality","light")}
        settings.update(camera="steady",diagnosticView="left")
        capture = dict(id=spec["id"],tick=0,hud=False,sha256=result["sha256"],
                       frame={"camera":{"tick":0,"resolved":{"fov":40},
                       "diagnostic":{"view":"left","landmark":"root","targetProjection":{"inFrustum":True}}}})
        receipt = {"settings": settings}
        self.assertEqual(verify_anatomy_case(receipt,capture,spec,result,index)["diagnosticView"],"left")
        wrong_receipt = copy.deepcopy(receipt)
        wrong_receipt["settings"]["diagnosticCameraBatch"] = True
        with self.assertRaises(ValueError):
            verify_anatomy_case(wrong_receipt,capture,spec,result,index)
        wrong_receipt = copy.deepcopy(receipt)
        wrong_receipt["settings"]["diagnosticCameraSequence"] = True
        with self.assertRaises(ValueError):
            verify_anatomy_case(wrong_receipt,capture,spec,result,index)
        wrong = copy.deepcopy(capture)
        wrong["diagnosticView"] = "left"
        with self.assertRaises(ValueError):
            verify_anatomy_case(receipt,wrong,spec,result,index)
        wrong = copy.deepcopy(capture)
        wrong["frame"]["camera"]["diagnostic"]["isolation"] = {"mode": "isolated"}
        with self.assertRaises(ValueError):
            verify_anatomy_case(receipt,wrong,spec,result,index)
        wrong_receipt = copy.deepcopy(receipt)
        wrong_receipt["settings"]["diagnosticEnvironment"] = "isolated"
        with self.assertRaises(ValueError):
            verify_anatomy_case(wrong_receipt,capture,spec,result,index)
        wrong = copy.deepcopy(capture)
        wrong["frame"]["camera"]["diagnostic"]["pose"] = {"mode": "metrics"}
        with self.assertRaises(ValueError):
            verify_anatomy_case(receipt,wrong,spec,result,index)
        wrong_receipt = copy.deepcopy(receipt)
        wrong_receipt["settings"]["diagnosticPose"] = "metrics"
        with self.assertRaises(ValueError):
            verify_anatomy_case(wrong_receipt,capture,spec,result,index)
        wrong = copy.deepcopy(capture)
        wrong["frame"]["camera"]["diagnostic"]["view"] = "right"
        with self.assertRaises(ValueError):
            verify_anatomy_case(receipt,wrong,spec,result,index)

    def test_incomplete_index(self):
        self.index["complete"] = False
        with self.assertRaises(ValueError):
            self.plan()

    def test_wrong_model(self):
        self.index["model"] = {**self.model, "sha256": "e"*64}
        with self.assertRaises(ValueError):
            self.plan()


if __name__ == "__main__":
    unittest.main()
