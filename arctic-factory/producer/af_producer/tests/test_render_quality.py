import unittest
from af_producer.render_quality import QUALITY, review_settings, water_scattering_density


class RenderQuality(unittest.TestCase):
    def test_legacy_review_defaults(self):
        self.assertEqual(review_settings(), {"quality": "preview", "size": "640x360", "samples": 24, "seed": 1, "threads": 0})

    def test_higher_profiles(self):
        for name in ("inspection", "full"):
            with self.subTest(name=name):
                settings = review_settings(name)
                self.assertEqual(settings["samples"], QUALITY[name]["samples"])
                self.assertEqual(settings["size"], "x".join(map(str, QUALITY[name]["size"])))

    def test_overrides(self):
        self.assertEqual(review_settings("full", "800x450", 32, 7, 2),
                         {"quality": "full", "size": "800x450", "samples": 32, "seed": 7, "threads": 2})

    def test_invalid_inputs(self):
        for kwargs in ({"size": "bad"}, {"size": "0x720"}, {"size": "1x-1"}, {"samples": 0}, {"threads": -1}, {"seed": -1}):
            with self.subTest(kwargs=kwargs), self.assertRaises(ValueError):
                review_settings(**kwargs)

    def test_scattering_density(self):
        for value in (0, 0.02, 0.1, 1):
            self.assertEqual(water_scattering_density(value), value)
        for value in (-0.01, 1.01, float("nan"), float("inf"), float("-inf")):
            with self.subTest(value=value), self.assertRaises(ValueError):
                water_scattering_density(value)


if __name__ == "__main__":
    unittest.main()
