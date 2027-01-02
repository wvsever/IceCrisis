"""Cross-renderer fixture placement and intensity parity, without bpy."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

from af_producer.yard_lights import plan_yard_lights, plan_photographic_lights

ROOT = Path(__file__).resolve().parents[3]
JS = (ROOT / "runtime/src/yard-lights.js").as_uri()
ITEMS = [
    dict(id="lamp-b", node="AF-LANDMARK-001/yard_lamp",
         matrix=[1,0,0,0, 0,1,0,0, 0,0,1,0, 20,2.6,-3766.9,1]),
    dict(id="lamp-a", node="AF-LANDMARK-001/yard_lamp",
         matrix=[-1,0,0,0, 0,1,0,0, 0,0,-1,0, 50,2.6,-3766.9,1]),
    dict(id="office", node="AF-LANDMARK-001/office", matrix=[1,0,0,0, 0,1,0,0, 0,0,1,0, 35,2.6,-3710,1]),
    dict(id="other", node="AF-HOUSE-001/house", matrix=[1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]),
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
            plan_yard_lights([ITEMS[0]] * 9, "night", .01)
        with self.assertRaises(ValueError):
            plan_yard_lights([{**ITEMS[0], "matrix": []}], "night", .01)
        self.assertEqual(plan_yard_lights(ITEMS, "clear", .01), [])
