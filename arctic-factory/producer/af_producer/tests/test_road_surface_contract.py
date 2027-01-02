"""AFR-16: invariants for the visual road surface, independent of gameplay."""
import unittest
from contextlib import contextmanager
from unittest.mock import patch

import numpy as np
from af_producer.structures import roads


class Recorder:
    """Only the kit interface used by _carriageway; capture the actual sweep inputs."""
    def __init__(self, detail):
        self.detail = detail
        self.snow = .8
        self.sweeps = []

    @contextmanager
    def using(self, *, snow):
        previous, self.snow = self.snow, snow
        try:
            yield
        finally:
            self.snow = previous

    def sweep(self, kit, line, section, surface, tint, wear=.3, closed=True):
        self.assert_kit(kit)
        self.sweeps.append((np.asarray(line).copy(), np.asarray(section).copy(), surface, tint, self.snow, closed))

    def assert_kit(self, kit):
        if kit is not self:
            raise AssertionError("unexpected kit")


class RoadSurfaceContract(unittest.TestCase):
    def generate(self, detail, **options):
        k = Recorder(detail)
        line = np.array([[0., 0., 0.], [24., 0., 0.], [48., 0., 0.]])
        with patch.object(roads, "_sweep", side_effect=k.sweep):
            roads._carriageway(k, line, 3.38, **options)
        self.assertEqual(k.snow, .8)
        return line, k.sweeps

    def test_pavement_envelope_and_dry_policy_all_lods(self):
        for detail in range(3):
            with self.subTest(detail=detail):
                line, calls = self.generate(detail)
                pavement = [c for c in calls if c[2] == "asphalt"]
                self.assertEqual(len(pavement), 1)
                stations, section, _, _, _, closed = pavement[0]
                np.testing.assert_array_equal(stations, line)
                self.assertFalse(closed)
                x, y = section.T
                np.testing.assert_allclose(x[[0, -1]], [-3.38, 3.38])
                np.testing.assert_allclose(y, .05 + .02 * (1 - (x / 3.38) ** 2))
                self.assertTrue(all(c[4] == 0 for c in calls))

    def test_nominal_marking_width_and_dash_spacing_close_lods(self):
        for detail in (0, 1):
            with self.subTest(detail=detail):
                _, calls = self.generate(detail)
                markings = [c for c in calls if c[2] == "road-paint"]
                white = [c for c in markings if c[3] == roads.WHITE]
                yellow = [c for c in markings if c[3] == roads.YELLOW]
                self.assertEqual(len(white), 2)
                np.testing.assert_allclose(sorted(float(c[1][:, 0].mean()) for c in white), [-3.10, 3.10])
                self.assertGreaterEqual(len(yellow), 3)
                for c in markings:
                    self.assertAlmostEqual(float(np.ptp(c[1][:, 0])), .11)
                for c in yellow:
                    self.assertAlmostEqual(float(c[1][:, 0].mean()), 0)
                    self.assertAlmostEqual(float(c[0][-1, 0] - c[0][0, 0]), 9)
                np.testing.assert_allclose(np.diff([c[0][0, 0] for c in yellow]), 12)

    def test_paint_follows_actual_cross_section(self):
        for detail in (0, 1):
            with self.subTest(detail=detail):
                _, calls = self.generate(detail)
                pavement = next(c[1] for c in calls if c[2] == "asphalt")
                for call in calls:
                    if call[2] == "road-paint":
                        x, y = call[1].T
                        np.testing.assert_allclose(y - np.interp(x, pavement[:, 0], pavement[:, 1]), .004)

    def test_dashes_keep_intervening_curve_and_grade_stations(self):
        line = np.array([[0., 0., 0.], [4., 1., 0.], [7., 1., 2.], [12., 3., 4.], [30., 4., 8.]])
        dashes = list(roads._dash_lines(line))
        self.assertGreaterEqual(len(dashes), 2)
        np.testing.assert_array_equal(dashes[0][1], line[1])
        np.testing.assert_array_equal(dashes[0][2], line[2])
        for dash in dashes:
            self.assertAlmostEqual(float(np.linalg.norm(np.diff(dash, axis=0), axis=1).sum()), 9.)

    def test_optional_edge_and_centre_markings_are_independent(self):
        for yellow, edges in ((False, False), (False, True), (True, False)):
            with self.subTest(yellow=yellow, edges=edges):
                _, calls = self.generate(0, yellow=yellow, edges=edges)
                markings = [c for c in calls if c[2] == "road-paint"]
                self.assertEqual(any(c[3] == roads.WHITE for c in markings), edges)
                self.assertEqual(any(c[3] == roads.YELLOW for c in markings), yellow)


if __name__ == "__main__":
    unittest.main()
