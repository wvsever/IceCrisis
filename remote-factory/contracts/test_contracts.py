"""Contract fixtures only; no GitHub calls or live execution."""
import copy
import json
import unittest

from jsonschema import ValidationError

from validate import ROOT, REGISTRY, MAX_REQUEST_BYTES, validate_request, validate_response


class Contracts(unittest.TestCase):
    def setUp(self):
        self.raw = (ROOT / "examples/visual-capture.request.json").read_bytes()
        self.req = json.loads(self.raw)
        self.branch = "remote-factory/requests/" + self.req["sessionId"]
        self.path = "factory-requests/" + self.req["requestId"] + ".json"

    def check(self, req):
        return validate_request(json.dumps(req).encode(), self.branch, self.path)

    def test_canonical_identity(self):
        request, digest = validate_request(self.raw, self.branch, self.path)
        self.assertEqual(self.check(request)[1], digest)
        self.assertEqual(len(digest), 64)

    def test_exact_selection(self):
        self.req["parameters"]["selection"] = {
            "gameCommit": "a" * 40, "selectionCommit": "b" * 40, "revision": "c" * 64
        }
        self.check(self.req)
        del self.req["parameters"]["selection"]["revision"]
        with self.assertRaises(ValidationError):
            self.check(self.req)

    def test_invalid_inputs(self):
        for key, value in (("stage", "PRD"), ("backend", "webgpu"), ("model", "legacy"),
                           ("profile", "all"), ("command", "echo bad")):
            with self.subTest(key=key):
                req = copy.deepcopy(self.req)
                req["parameters"][key] = value
                with self.assertRaises(ValidationError):
                    self.check(req)
        for key, value in (("operation", "game.build"), ("createdAt", "2026-02-30T00:00:00Z"),
                           ("baseCommit", "main"), ("schemaVersion", "2.0.0")):
            with self.subTest(key=key):
                req = dict(self.req, **{key: value})
                with self.assertRaises(ValidationError):
                    self.check(req)

    def test_transport(self):
        for raw, branch, path in (
            (self.raw, "main", self.path),
            (self.raw, self.branch, "factory-requests/other.json"),
            (b'{"a":1,"a":2}', self.branch, self.path),
            (b" " * (MAX_REQUEST_BYTES + 1), self.branch, self.path),
            (b"\xff", self.branch, self.path),
        ):
            with self.assertRaises(ValueError):
                validate_request(raw, branch, path)

    def test_registry(self):
        limits = REGISTRY["limits"]
        for name, op in REGISTRY["operations"].items():
            with self.subTest(operation=name):
                self.assertIn(op["activation"], ("enabled", "disabled"))
                self.assertEqual((op["dispatchRef"], op["authority"]), ("main", "non-release-review-only"))
                self.assertTrue((ROOT.parents[1] / ".github/workflows" / op["workflow"]).is_file())
                self.assertTrue((ROOT.parent / "adapters" / op["resolver"]).is_file())
                if "measured" in op:
                    self.assertLess(op["measured"]["minutes"], op["budget"]["minutes"])
                    self.assertLess(op["measured"]["bytes"], op["budget"]["bytes"])
                self.assertLessEqual(op["budget"]["minutes"], limits["dailyMinutes"])
        self.assertTrue(all(type(v) is int and v > 0 for v in limits.values()))
        entry = REGISTRY["operations"]["visual.capture"]
        self.assertEqual(entry["fixedInputs"]["model_stage"], "DEV")
        self.assertEqual(entry["fixedInputs"]["backend"], "both")
        self.assertEqual(entry["fixedInputs"]["catalogue_slice"], "adult-dev-initial")

    def test_registry_and_schemas_allow_the_same(self):
        request = json.loads((ROOT / "request.schema.json").read_text())
        response = json.loads((ROOT / "response.schema.json").read_text())
        operations = REGISTRY["operations"]
        self.assertEqual(request["properties"]["operation"]["enum"], list(operations))
        self.assertEqual(response["properties"]["operation"]["enum"], list(operations))
        self.assertEqual(response["properties"]["runs"]["items"]["properties"]["workflow"]["enum"],
                         [op["workflow"] for op in operations.values()])
        for branch in request["oneOf"]:
            name = branch["properties"]["operation"]["const"]
            fields = branch["properties"]["parameters"]["properties"]
            self.assertEqual({k: v.get("enum", [v.get("const")]) for k, v in fields.items() if k != "selection"},
                             operations[name]["parameters"])

    def test_landscape_request(self):
        raw = (ROOT / "examples/landscape-capture.request.json").read_bytes()
        request = json.loads(raw)
        self.branch = "remote-factory/requests/" + request["sessionId"]
        self.path = "factory-requests/" + request["requestId"] + ".json"
        self.check(request)
        for change in ({"camera": "free"}, {"stage": "PRD"}, {"profile": "adult-dev-initial"}):
            with self.subTest(change=change), self.assertRaises(ValidationError):
                self.check({**request, "parameters": {**request["parameters"], **change}})
        with self.assertRaises(ValidationError):
            self.check({**request, "operation": "visual.capture"})

    def test_offshore_landscape_request(self):
        request = json.loads((ROOT / "examples/landscape-capture.request.json").read_bytes())
        self.branch = "remote-factory/requests/" + request["sessionId"]
        self.path = "factory-requests/" + request["requestId"] + ".json"
        layout = json.loads((ROOT.parents[1] / "arctic-factory/scenes/AF-LANDSCAPE-002.layout.json").read_text())
        cameras = {c["id"] for c in layout["cameras"]}
        lights = {p["id"] for p in layout["lighting"]["profiles"]}
        for camera in ("offshore-platform", "offshore-field"):
            for light in ("clear-daylight", "neutral-overcast", "golden-hour"):
                with self.subTest(camera=camera, light=light):
                    self.assertIn(camera, cameras)
                    self.assertIn(light, lights)
                    request["parameters"].update(scene="AF-LANDSCAPE-002", camera=camera, lighting=light)
                    self.check(request)
        for change in ({"camera": "offshore-free"}, {"backend": "webgl"}, {"stage": "PRD"}):
            with self.subTest(change=change), self.assertRaises(ValidationError):
                self.check({**request, "parameters": {**request["parameters"], **change}})

    def test_industrial_estate_request(self):
        request = json.loads((ROOT / "examples/landscape-capture.request.json").read_bytes())
        self.branch = "remote-factory/requests/" + request["sessionId"]
        self.path = "factory-requests/" + request["requestId"] + ".json"
        layout = json.loads((ROOT.parents[1] / "arctic-factory/scenes/AF-LANDSCAPE-009.layout.json").read_text())
        cameras = {c["id"] for c in layout["cameras"]}
        lights = {p["id"] for p in layout["lighting"]["profiles"]}
        for camera in ("estate-overview", "estate-boat", "estate-lane", "estate-plant", "estate-halls"):
            for light in ("clear-daylight", "neutral-overcast", "golden-hour"):
                with self.subTest(camera=camera, light=light):
                    self.assertIn(camera, cameras)
                    self.assertIn(light, lights)
                    request["parameters"].update(scene="AF-LANDSCAPE-009", camera=camera, lighting=light)
                    self.check(request)
        for change in ({"camera": "estate-free"}, {"backend": "webgl"}, {"stage": "PRD"}):
            with self.subTest(change=change), self.assertRaises(ValidationError):
                self.check({**request, "parameters": {**request["parameters"], **change}})

    def test_receipt_requires_verified_success(self):
        _, digest = self.check(self.req)
        receipt = {
            "schemaVersion": "1.0.0", "requestId": self.req["requestId"],
            "sessionId": self.req["sessionId"], "operation": "visual.capture",
            "requestSha256": digest, "actor": None, "parameters": self.req["parameters"],
            "resolved": None, "status": "REQUESTED", "createdAt": self.req["createdAt"],
            "updatedAt": self.req["createdAt"], "sequence": 0, "runs": [],
            "artifacts": [], "errors": [], "limitations": [], "evidence": None
        }
        validate_response(receipt)
        receipt["status"] = "SUCCEEDED"
        with self.assertRaises(ValidationError):
            validate_response(receipt)
        receipt["status"] = "REJECTED"
        with self.assertRaises(ValidationError):
            validate_response(receipt)
        receipt["errors"] = [{"code": "INVALID_SELECTION", "message": "Selection refused"}]
        validate_response(receipt)


if __name__ == "__main__":
    unittest.main()
