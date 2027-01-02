import unittest
import cv2 as cv
import numpy as np
from suggest_landmarks import suggest, mutual_matches


class Suggestions(unittest.TestCase):
    def test_blank_refuses_correspondence(self):
        image = np.zeros((400, 600, 3), np.uint8)
        result = suggest(image, image)
        self.assertEqual(result["status"], "insufficient-correspondence")
        self.assertEqual(result["suggestions"], [])
        self.assertTrue(result["manualReviewRequired"])

    def test_translated_textured_image(self):
        rng = np.random.default_rng(24)
        image = rng.integers(0, 256, (480, 640, 3), dtype=np.uint8)
        moved = cv.warpAffine(image, np.float32([[1, 0, 17], [0, 1, 11]]), (640, 480))
        result = suggest(image, moved)
        self.assertEqual(result["status"], "candidate-correspondence-review-required")
        self.assertGreaterEqual(len(result["suggestions"]), 8)
        self.assertLessEqual(len(result["suggestions"]), 40)
        self.assertNotIn("landmarks", result)
        for match in result["suggestions"]:
            x, y, u, v = match["pair"]
            self.assertLess(abs(u-x-17), 6)
            self.assertLess(abs(v-y-11), 6)

    def test_ambiguous_descriptor_ties_are_rejected(self):
        a = np.zeros((3, 32), np.uint8)
        self.assertEqual(mutual_matches(a, a), [])

    def test_invalid_exclusion(self):
        image = np.zeros((100, 100, 3), np.uint8)
        with self.assertRaisesRegex(ValueError, "outside"):
            suggest(image, image, [[90, 90, 20, 20]])


if __name__ == "__main__":
    unittest.main()
