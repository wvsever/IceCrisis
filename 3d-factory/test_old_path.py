"""The forwarding files at games/arctic-leap/factory, for the finished bear reviews.

Delete this file together with that folder (AF-R01, step 7).
"""
import json
import os
from pathlib import Path
import subprocess
import sys
import unittest

from factory_paths import FACTORY, FACTORY_PATH, ROOT

OLD = ROOT / "games/arctic-leap/factory"
FILES = [p.relative_to(OLD).as_posix() for p in sorted(OLD.rglob("*"))
         if p.suffix in (".py", ".cjs") and not {"node_modules", "__pycache__"} & set(p.parts)]
# Stand-ins, so that this runs without Blender.
LOAD = """import sys
from unittest.mock import MagicMock
for name in ("bpy", "bmesh", "mathutils", "mathutils.kdtree", "mathutils.bvhtree", "numpy"):
    sys.modules[name] = MagicMock()
sys.path.insert(0, sys.argv[1])
import {0} as a
import {0} as b
assert a is b is sys.modules["{0}"]
print(a.__file__)
"""


class OldPathTests(unittest.TestCase):
    def test_only_forwarding_files(self):
        self.assertTrue(FILES)
        for name in FILES:
            target = "tools/blender_archive.py" if name == "blender_archive.py" else FACTORY_PATH + "/" + name
            self.assertTrue((ROOT / target).is_file(), name)
            self.assertLess((OLD / name).stat().st_size, 1500, name + " holds more than a forward")
            if name != "blender_archive.py":
                self.assertIn(target, (OLD / name).read_text(), name)

    def test_python_import_gives_one_module_from_the_new_place(self):
        for name in FILES:
            if not name.endswith(".py") or name == "blender_archive.py":
                continue
            with self.subTest(name=name):
                out = subprocess.run([sys.executable, "-B", "-c", LOAD.format(Path(name).stem),
                                      str((OLD / name).parent)], cwd="/", capture_output=True, text=True, timeout=60)
                self.assertEqual(out.returncode, 0, out.stderr)
                self.assertEqual(Path(out.stdout.strip()), FACTORY / name)

    def test_node_require_and_command(self):
        for name in (n for n in FILES if n.endswith(".cjs")):
            with self.subTest(name=name):
                code = "process.exit(require(process.argv[1])===require(process.argv[2])?0:1)"
                subprocess.run(["node", "-e", code, str(OLD / name), str(FACTORY / name)], check=True, timeout=60)
                old, new = (subprocess.run(["node", str(folder / name)], cwd=ROOT, capture_output=True, text=True,
                                           timeout=60) for folder in (OLD, FACTORY))
                self.assertNotEqual(new.returncode, 0)
                words = lambda text: [line for line in text.splitlines() if not line.startswith("    at ")]
                self.assertEqual((old.returncode, old.stdout, words(old.stderr)),
                                 (new.returncode, new.stdout, words(new.stderr)))

    def test_validator_version_is_the_same(self):
        old, new = (json.loads((folder / "package.json").read_text())["dependencies"] for folder in (OLD, FACTORY))
        self.assertEqual(old, new)


if __name__ == "__main__":
    unittest.main()
