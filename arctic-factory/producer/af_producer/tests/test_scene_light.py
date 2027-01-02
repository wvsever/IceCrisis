"""Light for the path-traced pictures: the same recipes and sums as the WebGPU viewer. Needs node for the comparison."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

from af_producer.scene_light import HAZE_SUNWARD, HORIZON_DECAY, RECIPES, describe, stops

ROOT = Path(__file__).resolve().parents[3]
LIGHTING = (ROOT / "runtime/src/lighting.js").as_uri()
PROFILES = [p for scene in ("001", "002", "006") for p in json.loads((ROOT / f"scenes/AF-LANDSCAPE-{scene}.layout.json").read_text("utf-8"))["lighting"]["profiles"]]
SCRIPT = """
const l = await import(process.argv[1]);
console.log(JSON.stringify(JSON.parse(process.argv[2]).map(raw => {
  const p = l.normalizeLighting(raw), e = l.exposureFromEv100(p.exposureEv100);
  return { model: p.sky.model, sun: l.sunDirection(p.sun.azimuthDegrees, p.sun.elevationDegrees), exposure: e, lampExposure: l.exposureFromEv100(p.lampExposureEv100), zenith: p.sky.zenith.map(v => v * e),
    horizon: p.sky.horizon.map(v => v * e), sunward: p.sky.sunward.map(v => v * e), sky: l.skyIlluminance(p)[1] * e, cloud: l.cloudRadiance(p).map(v => v * e), sunLux: l.directSunLux(p), cover: p.sky.cloudCover, haze: [p.haze.extinctionPerMetre, p.haze.scaleHeightMetres], decay: [l.HORIZON_DECAY, l.HAZE_SUNWARD] };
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
                self.assertAlmostEqual(ours.lamp_exposure, theirs["lampExposure"], 12)
                self.assertAlmostEqual(ours.sky_illuminance, theirs["sky"], 9)
                self.assertEqual(ours.sun_lux, theirs["sunLux"])
                self.assertEqual([ours.haze_per_metre, ours.haze_height], theirs["haze"])
                for name in ("sun", "zenith", "horizon", "sunward", "cloud"):
                    for a, b in zip(getattr(ours, name), theirs[name], strict=True):
                        self.assertAlmostEqual(a, b, 12)

    def test_fjord_fog_profiles_isolate_height_and_extinction(self):
        profiles = json.loads((ROOT / "scenes/AF-LANDSCAPE-001.layout.json").read_text("utf-8"))["lighting"]["profiles"]
        by_id = {p["id"]: p for p in profiles}
        baseline = by_id["neutral-overcast"]
        cases = {"ground-fog": (0.006, 15), "coastal-fog": (0.003, 85), "mountain-mist": (0.0007, 650)}
        for name, (density, height) in cases.items():
            with self.subTest(name):
                raw = by_id[name]
                self.assertEqual({k: v for k, v in raw.items() if k not in ("id", "weather", "haze")},
                                 {k: v for k, v in baseline.items() if k not in ("id", "weather", "haze")})
                self.assertEqual(raw["haze"]["colour"], baseline["haze"]["colour"])
                light = describe(raw)
                self.assertEqual((light.haze_per_metre, light.haze_height), (density, height))
                self.assertEqual(light.haze, describe(baseline).haze)

    def test_snowstorm_profiles_control_diffuse_light_and_visibility(self):
        import math
        by_id = {p["id"]: p for p in PROFILES if p["id"] in ("snowstorm", "snowstorm-whiteout")}
        self.assertEqual(set(by_id), {"snowstorm", "snowstorm-whiteout"})
        light, whiteout = (describe(by_id[name]) for name in ("snowstorm", "snowstorm-whiteout"))
        self.assertEqual((light.sun_lux, whiteout.sun_lux), (0, 0))
        self.assertEqual((light.cloud_cover, whiteout.cloud_cover), (1, 1))
        self.assertEqual(light.exposure, whiteout.exposure)
        self.assertEqual(light.sky_illuminance, whiteout.sky_illuminance)
        self.assertEqual(light.haze_height, whiteout.haze_height)
        self.assertEqual((light.haze_per_metre, whiteout.haze_per_metre), (0.003, 0.01))
        self.assertGreater(-math.log(0.05) / light.haze_per_metre, 900)
        self.assertLess(-math.log(0.05) / whiteout.haze_per_metre, 300)

    def test_all_recipes_are_covered(self):
        self.assertEqual({describe(p).model for p in PROFILES}, set(RECIPES))

    def test_subhorizon_and_low_light(self):
        blue, night = (describe(next(p for p in PROFILES if p["id"] == name)) for name in ("blue-hour", "polar-night"))
        self.assertEqual((blue.sun_lux, night.sun_lux), (0, 0))
        self.assertGreater(blue.sky_illuminance, night.sky_illuminance)
        for light in (blue, night):
            self.assertGreater(light.cloud[1], 0)
            self.assertTrue(all(v > 0 for v in light.zenith))
        raw = next(p for p in PROFILES if p["id"] == "blue-hour")
        self.assertEqual(describe({**raw, "sunIlluminanceLux": 100000}).sun_lux, 0)

    def test_lamp_exposure_bracket_only_changes_proxy_emission(self):
        for profile in PROFILES:
            raw = {k: v for k, v in profile.items() if k != "lampExposureEv100"}
            old, new = describe(raw), describe(profile)
            self.assertEqual(old.lamp_exposure, old.exposure)
            self.assertEqual(old.sky_illuminance, new.sky_illuminance)
            self.assertEqual(old.sun_strength, new.sun_strength)
            self.assertEqual(old.exposure, new.exposure)
            if profile.get("lampExposureEv100") is not None:
                self.assertLess(new.lamp_exposure, old.lamp_exposure)
                self.assertAlmostEqual(new.lamp_exposure, 1 / (1.2 * 2 ** profile["lampExposureEv100"]))
        for bad in (-11, 25, float("inf"), float("nan"), "6", True):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                describe({**PROFILES[0], "lampExposureEv100": bad})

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
