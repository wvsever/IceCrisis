"""Real Git histories in temporary folders, with small limits."""

import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import large_files as check


class LargeFiles(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        for name, value in (("FILE", 1000), ("TOGETHER", 2500)):
            patch = mock.patch.object(check, name, value)
            patch.start()
            self.addCleanup(patch.stop)
        self.git("init", "-q", "-b", "main")
        self.git("config", "user.name", "Test")
        self.git("config", "user.email", "test@example.invalid")
        self.put("models/old bear.glb", "a" * 5000)
        self.put("models/old.blend", "blend")
        self.commit()
        self.git("switch", "-q", "-c", "work")

    def git(self, *arguments):
        return subprocess.run(["git", *arguments], cwd=self.root, check=True, stdout=subprocess.PIPE).stdout

    def put(self, name, text):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)

    def commit(self):
        self.git("add", "-A")
        self.git("commit", "-q", "-m", "x")

    def found(self):
        self.commit()
        return check.problems(check.new_files(str(self.root), "main", "HEAD"))

    def test_small_files_pass(self):
        self.put("a.ts", "x" * 1000)
        self.assertEqual(self.found(), [])

    def test_moves_deletions_and_copies_of_old_files_pass(self):
        (self.root / "new").mkdir()
        self.git("mv", "models/old bear.glb", "new/bear.glb")
        self.git("mv", "models/old.blend", "new/bear.blend")
        self.put("copy.glb", "a" * 5000)
        self.assertEqual(self.found(), [])
        (self.root / "new/bear.glb").unlink()
        self.assertEqual(self.found(), [])

    def test_large_new_file(self):
        self.put("new bear.glb", "b" * 1001)
        found = self.found()
        self.assertEqual(len(found), 1)
        self.assertTrue(found[0].startswith("new bear.glb: "))

    def test_changed_large_file(self):
        self.put("models/old bear.glb", "c" * 5000)
        self.assertIn("models/old bear.glb: ", self.found()[0])

    def test_new_master_of_any_size(self):
        self.put("bear.BLEND", "small")
        self.assertEqual(self.found(), ["bear.BLEND: a new 3D master"])

    def test_many_files_together(self):
        for n in range(3):
            self.put(f"{n}.png", str(n) * 900)
        self.assertIn("together", self.found()[0])

    def test_added_and_deleted_again_stays_in_git(self):
        self.put("big.png", "d" * 1500)
        self.commit()
        (self.root / "big.png").unlink()
        self.assertIn("big.png: ", self.found()[0])

    def test_newer_main_that_was_merged_in_does_not_count(self):
        self.put("a.ts", "x")
        self.commit()
        self.git("switch", "-q", "main")
        self.put("artwork.png", "e" * 4000)
        self.commit()
        self.git("switch", "-q", "work")
        self.git("merge", "-q", "--no-edit", "main")
        self.put("b.ts", "y")
        self.assertEqual(self.found(), [])


if __name__ == "__main__":
    unittest.main()
