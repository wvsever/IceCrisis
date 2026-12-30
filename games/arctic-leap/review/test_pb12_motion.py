"""Pure tests for the bounded locomotion review helpers."""
import math
import unittest

import pb12_motion as motion


class MotionTests(unittest.TestCase):
    def test_native_walk_and_run_endpoint_sampling(self):
        for frames in (26, 13):
            duration = frames / 24
            samples = motion.sample_times(duration)
            self.assertEqual(len(samples), frames + 1)
            self.assertEqual(samples[0], 0)
            self.assertEqual(samples[-1], duration)
            self.assertTrue(all(a < b for a, b in zip(samples, samples[1:])))

    def test_nonintegral_duration_includes_end(self):
        samples = motion.sample_times(.1)
        self.assertEqual(len(samples), 4)
        self.assertAlmostEqual(samples[-1], .1)

    def test_invalid_or_unbounded_duration(self):
        for duration in (0, -1, math.nan, math.inf, 100):
            with self.subTest(duration=duration), self.assertRaises(ValueError):
                motion.sample_times(duration)

    def test_trajectory_loop_and_excursion(self):
        result = motion.trajectory([(0,0,0), (3,4,0), (0,0,0)])
        self.assertEqual(result["pathLengthMetres"], 10)
        self.assertEqual(result["maxSampleStepMetres"], 5)
        self.assertEqual(result["loopEndpointDeltaMetres"], 0)
        self.assertEqual(result["maximumMetres"], [3,4,0])

    def test_trajectory_rejects_missing_or_nonfinite_points(self):
        for points in ([], [(1,2,3)], [(0,0,0), (math.nan,0,0)]):
            with self.subTest(points=points), self.assertRaises(ValueError):
                motion.trajectory(points)

    def test_source_clip_durations(self):
        doc = {"animations":[{"name":"walk","samplers":[{"input":0}]},
                             {"name":"run","samplers":[{"input":1}]}],
               "accessors":[{"type":"SCALAR","min":[0],"max":[26/24]},
                            {"type":"SCALAR","min":[0],"max":[13/24]}]}
        self.assertEqual(motion.clip_durations(doc), {"walk":26/24,"run":13/24})
        doc["animations"].append(doc["animations"][0])
        with self.assertRaises(ValueError):
            motion.clip_durations(doc)

    def test_missing_clip_rejected(self):
        with self.assertRaises(ValueError):
            motion.clip_durations({"animations":[]})


if __name__ == "__main__":
    unittest.main()
