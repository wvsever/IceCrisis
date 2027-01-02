"""Cross-renderer fixture placement and intensity parity, without bpy."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path
from af_producer.yard_lights import plan_photographic_lights

ROOT = Path(__file__).resolve().parents[3]
JS = (ROOT / "runtime/src/yard-lights.js").as_uri()
FIXTURE = dict(id="beam", position=[0,4,-.5], target=[0,0,-.5], color=[1,.7,.5],
               intensityCandela=100, halfAngleDegrees=45, penumbra=.3, rangeMetres=10)
ITEMS = [
    dict(id="part", node="AF-OTHER-001/part", matrix=[-1,0,0,0, 0,1,0,0, 0,0,-1,0, 20,2,-30,1],
         photographicLights=[FIXTURE]),
    dict(id="other", node="AF-OTHER-001/other", matrix=[1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]),
]
SCRIPT = """
const { planPhotographicLights } = await import(process.argv[1]);
const instances = JSON.parse(process.argv[2]);
console.log(JSON.stringify(['clear','twilight','night'].map(model => planPhotographicLights(instances, model, .01))));
"""


class YardLights(unittest.TestCase):
    @unittest.skipUnless(shutil.which("node"), "needs node")
    def test_same_as_viewer(self):
        actual = subprocess.run(["node", "--input-type=module", "-e", SCRIPT, JS, json.dumps(ITEMS)],
                                check=True, capture_output=True, text=True)
        self.assertEqual(json.loads(actual.stdout),
                         [plan_photographic_lights(ITEMS, model, .01) for model in ("clear", "twilight", "night")])

    def test_budget_and_invalid_matrix(self):
        with self.assertRaises(ValueError):
            plan_photographic_lights([ITEMS[0]] * 2, "night", .01)
        with self.assertRaises(ValueError):
            plan_photographic_lights([{**ITEMS[0], "matrix": []}], "night", .01)
        self.assertEqual(plan_photographic_lights(ITEMS, "clear", .01), [])
