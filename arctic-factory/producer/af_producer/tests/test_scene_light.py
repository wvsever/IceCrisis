"""Light for the path-traced pictures: the same recipes and sums as the WebGPU viewer. Needs node for the comparison."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

from af_producer.scene_light import HAZE_SUNWARD, HORIZON_DECAY, RECIPES, describe, stops

ROOT = Path(__file__).resolve().parents[3]
LIGHTING = (ROOT / "runtime/src/lighting.js").as_uri()
PROFILES = json.loads((ROOT / "scenes/AF-LANDSCAPE-002.layout.json").read_text("utf-8"))["lighting"]["profiles"]
SCRIPT = """
const l = await import(process.argv[1]);
console.log(JSON.stringify(JSON.parse(process.argv[2]).map(raw => {
  const p = l.normalizeLighting(raw), e = l.exposureFromEv100(p.exposureEv100);
  return { model: p.sky.model, sun: l.sunDirection(p.sun.azimuthDegrees, p.sun.elevationDegrees), exposure: e, zenith: p.sky.zenith.map(v => v * e),
    horizon: p.sky.horizon.map(v => v * e), sunward: p.sky.sunward.map(v => v * e), sky: l.skyIlluminance(p)[1] * e, cover: p.sky.cloudCover, decay: [l.HORIZON_DECAY, l.HAZE_SUNWARD] };
})));
"""


class SceneLight(unittest.TestCase):
    @unittest.skipUnless(shutil.which("node"), "needs node")
    def test_same_as_viewer(self):
        done = subprocess.run(["node", "--input-type=module", "-e", SCRIPT, LIGHTING, json.dumps(PROFILES)], check=True, capture_output=True, text=True)
        for profile, theirs in zip(PROFILES, json.loads(done.stdout), strict=True):
            with self.subTest(profile["id"]):
                ours = describe(profile)
                self.assertEqual((ours.model, ours.cloud_cover, [HORIZON_DECAY, HAZE_SUNWARD]), (theirs["model"], theirs["cover"], theirs["decay"]))
                self.assertAlmostEqual(ours.exposure, theirs["exposure"], 12)
                self.assertAlmostEqual(ours.sky_illuminance, theirs["sky"], 9)
                for name in ("sun", "zenith", "horizon", "sunward"):
                    for a, b in zip(getattr(ours, name), theirs[name], strict=True):
                        self.assertAlmostEqual(a, b, 12)

    def test_all_recipes_are_covered(self):
        self.assertEqual({describe(p).model for p in PROFILES}, set(RECIPES))

    def test_unknown_sky_is_refused(self):
        with self.assertRaises(ValueError):
            describe({**PROFILES[0], "sky": {"recipe": "aurora"}})

    def test_meter_goes_part_of_the_way_and_spares_the_snow(self):
        self.assertEqual(stops(-2.474, 0), 0)                                # middle grey stays
        self.assertTrue(0 < stops(-4.5, -2) < 2.1)                           # a shaded fjord gets brighter, but not grey
        self.assertEqual(stops(-4.5, 1.2), 0)                                # not when sunlit snow is in the picture already
        self.assertTrue(-1 <= stops(0.5, 1) < 0)


if __name__ == "__main__":
    unittest.main()
