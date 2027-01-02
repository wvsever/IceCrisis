"""Tests for the preview-only interior light metadata adapter."""
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace as NS

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from interior_light_plan import attach_interior_lights, fixture_lights


def design(*fixtures, shape=None):
    return NS(generator=NS(name="interior-cutaway"), shape=shape,
              part="room", components=fixtures)


def fixture(id="ceiling", lit=True, candela=180):
    return NS(type="interior-ceiling-light", id=id, lit=lit, candela=candela,
              position=(1, 2.6, -.5), light_colour=(1, .86, .73), beam=58, reach=5)


class InteriorLightPlanTest(unittest.TestCase):
    def test_exact_local_aperture_and_disabled_state(self):
        lights = fixture_lights(design(fixture(), fixture("off", False),
                                       fixture("zero", candela=0)), "room_1")
        self.assertEqual(len(lights), 1)
        light = lights[0]
        self.assertEqual(light["id"], "room-1-ceiling")
        self.assertAlmostEqual(light["position"][1], 2.525)
        self.assertEqual(light["position"][::2], [1, -.5])
        self.assertEqual(light["target"], [1, 0, -.5])
        self.assertEqual(light["intensityCandela"], 180)
        self.assertEqual(light["halfAngleDegrees"], 58)
        self.assertEqual(light["color"], [1, .86, .73])

    def test_placement_keeps_instance_local_coordinates(self):
        placement = dict(id="room", part="room", x=8, y=2, z=3, yawDegrees=180)
        scene = dict(structures=dict(placements=[placement]))
        parts = dict(room=dict(definition=dict(id="room", generator="interior-cutaway")))
        self.assertEqual(attach_interior_lights(scene, parts, lambda _: design(fixture())), 1)
        self.assertEqual(placement["photographicLights"][0]["target"], [1, 0, -.5])

    def test_budget_and_shapes_fail_without_partial_changes(self):
        placement = dict(id="room", part="room")
        scene = dict(structures=dict(placements=[placement]))
        parts = dict(room=dict(definition=dict(id="room", generator="interior-cutaway")))
        with self.assertRaisesRegex(ValueError, "eight"):
            attach_interior_lights(scene, parts, lambda _: design(*(fixture(str(i)) for i in range(9))))
        self.assertNotIn("photographicLights", placement)
        with self.assertRaisesRegex(ValueError, "shaped"):
            fixture_lights(design(fixture(), shape=object()), "room")


if __name__ == "__main__":
    unittest.main()
