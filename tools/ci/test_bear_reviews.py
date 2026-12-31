import contextlib
import io
import tempfile
import unittest
from pathlib import Path

import bear_reviews as check

HOME = str(check.EXPERIMENTS) + "/bear"


class BearReviews(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        for folder in (f"{HOME}/one", f"{HOME}/one/deeper", f"{HOME}/old", "elsewhere"):
            (self.root / folder).mkdir(parents=True, exist_ok=True)
        for folder in (f"{HOME}/one", "elsewhere"):
            (self.root / folder / "review.sh").write_text("")

    def test_changed_files_find_their_experiment(self):
        self.assertEqual(check.reviews(self.root, [f"{HOME}/one/a.py", f"{HOME}/one/deeper/b.png", f"{HOME}/old/c.py", "elsewhere/x", f"{HOME}/one/gone/y"]), [f"{HOME}/one"])

    def test_by_hand(self):
        def run(folder):
            with contextlib.redirect_stdout(io.StringIO()) as out, contextlib.redirect_stderr(io.StringIO()):
                return check.main(["--root", str(self.root), "--experiment", folder]), out.getvalue().strip()
        self.assertEqual(run(f"{HOME}/one/"), (0, f'["{HOME}/one"]'))
        for folder in (f"{HOME}/old", f"{HOME}/one/deeper", "elsewhere", f"{HOME}/../../../../../../elsewhere", "/etc"):
            self.assertEqual(run(folder), (1, ""), folder)


if __name__ == "__main__":
    unittest.main()
