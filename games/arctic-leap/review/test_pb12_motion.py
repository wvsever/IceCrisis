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


class JumpTests(unittest.TestCase):
    def test_jump_has_separate_wider_fixed_camera_profile(self):
        self.assertNotEqual(motion.JUMP_PROFILE, motion.PROFILE)
        self.assertGreater(motion.JUMP_ORTHO_SCALE, motion.static.SCALE)

    def test_jump_suite_exact_inventory(self):
        doc = {"animations": [{"name": n, "samplers": [{"input": i}]}
                              for i, n in enumerate(motion.JUMP_CLIPS)],
               "accessors": [{"type":"SCALAR", "min":[0], "max":[(i+2)/24]}
                             for i in range(len(motion.JUMP_CLIPS))]}
        self.assertEqual(list(motion.clip_durations(doc, motion.JUMP_CLIPS)), list(motion.JUMP_CLIPS))
        self.assertEqual(len(motion.JUMP_TRANSITIONS), 5)

    def test_endpoint_translation_removed_but_local_change_retained(self):
        a = {"jointHeadsMetres":{"root":[0,0,0], "paw":[1,0,0]}}
        b = {"jointHeadsMetres":{"root":[3,4,0], "paw":[5,4,0]}}
        report = motion.endpoint_comparison(a, b)
        self.assertEqual(report["rootDeltaMetres"], 5)
        self.assertEqual(report["rootTranslationRelativeJointDeltaMetres"]["root"], 0)
        self.assertEqual(report["rootTranslationRelativeJointDeltaMetres"]["paw"], 1)

    def test_endpoint_mismatch_rejected(self):
        with self.assertRaises(ValueError):
            motion.endpoint_comparison({"jointHeadsMetres":{"root":[0,0,0]}},
                                       {"jointHeadsMetres":{"paw":[0,0,0]}})

    def test_vertical_geometry_reports_drop_not_force(self):
        def sample(t, lo, hi, chest, pelvis):
            return {"timeSeconds":t, "bodyBoundsMetres":[[0,0,lo],[1,1,hi]],
                    "jointHeadsMetres":{"chest":[0,0,chest],"pelvis":[0,0,pelvis]}}
        result = motion.vertical_summary([sample(0,0,2,1.5,1.25), sample(.1,0,1.5,1,.75)])
        self.assertEqual(result["chestDropFromFirstMetres"], .5)
        self.assertEqual(result["pelvisDropFromFirstMetres"], .5)
        self.assertEqual(result["minimumBodyVerticalSpanMetres"], 1.5)

    def test_invalid_vertical_geometry_rejected(self):
        sample = {"timeSeconds":0,"bodyBoundsMetres":[[0,0,2],[1,1,1]],
                  "jointHeadsMetres":{"chest":[0,0,1],"pelvis":[0,0,1]}}
        with self.assertRaises(ValueError):
            motion.vertical_summary([sample, sample])


if __name__ == "__main__":
    unittest.main()
