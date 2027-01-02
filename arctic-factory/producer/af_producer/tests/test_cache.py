"""The cache of finished steps, on the fixture profile. Run from producer/: python -m unittest af_producer.tests.test_cache"""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from af_producer import build as b, cache as c, emit
from af_producer.structures import assets, build as sb


def tree(root):
    return {p.relative_to(root).as_posix(): c.sha256(p) for p in sorted(Path(root).rglob("*")) if p.is_file() and not p.name.startswith("timings")}


class Scratch(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.root = Path(scratch.name).resolve()


class Store(Scratch):
    def setUp(self):
        super().setUp()
        self.cache, self.given = c.Cache(self.root / "cache"), self.root / "given"
        (self.given / "a").mkdir(parents=True)
        (self.given / "a" / "x.bin").write_bytes(b"x" * 1000)
        (self.given / "y.bin").write_bytes(b"y" * 1000)

    def put(self, key):
        self.cache.put(key, self.given, ["a/x.bin", "y.bin"])

    def test_what_goes_in_comes_out(self):
        self.assertIsNone(self.cache.get("k", self.root / "out"))
        self.put("k")
        self.assertEqual(self.cache.get("k", self.root / "out"), ["a/x.bin", "y.bin"])
        self.assertEqual(tree(self.root / "out"), tree(self.given))

    def test_damage_counts_as_absent_and_heals(self):
        self.put("k")
        next(p for p in (self.cache.root / "objects").glob("*/*")).write_bytes(b"z" * 1000)
        self.assertIsNone(self.cache.get("k", self.root / "out"))
        self.put("k")
        self.assertIsNotNone(self.cache.get("k", self.root / "out"))

    def test_trim_forgets_the_oldest_use(self):
        for i, key in enumerate("abc"):
            (self.given / "y.bin").write_bytes(key.encode() * 1000)
            self.put(key)
            os.utime(self.cache._entry(key), (i, i))
        self.cache.get("a", self.root / "out")                  # used again, so b is now the oldest
        with mock.patch.object(c, "GRACE", -1):
            self.cache.trim(3000)                               # x once, and two of the y files
        self.assertEqual([self.cache.get(key, self.root / "out") is not None for key in "abc"], [True, False, True])
        self.assertEqual(len(list((self.cache.root / "objects").glob("*/*"))), 3)

    def test_trim_since_keeps_what_one_build_made_or_used(self):
        for i, key in enumerate("abc"):
            (self.given / "y.bin").write_bytes(key.encode() * 1000)
            self.put(key)
            os.utime(self.cache._entry(key), (i, i))
        self.cache.get("a", self.root / "out")                  # used again
        self.cache.trim(since=100)
        self.assertEqual([self.cache.get(key, self.root / "out") is not None for key in "abc"], [True, False, False])
        self.assertEqual(len(list((self.cache.root / "objects").glob("*/*"))), 2)

    def test_no_directory_means_no_cache(self):
        none = c.Cache(None)
        none.put("k", self.given, ["y.bin"])
        self.assertFalse(none)
        self.assertIsNone(none.get("k", self.root / "out"))
        with self.assertRaisesRegex(ValueError, "outside the repository"):
            c.Cache(c.FACTORY / "cache")


class Keys(Scratch):
    STEPS = {**{asset: [module] for asset, module in b.MODULES.items()}, "fields": ["terrain"], "materials": ["materials"], "surfaces": ["structures.textures"],
             **{asset: ["structures.parts", f"structures.{module}"] for asset, module in assets.MODULES.items()}}

    def test_every_module_a_step_loads_is_in_its_key(self):
        for name, modules in self.STEPS.items():
            with self.subTest(name):
                script = ("import importlib, json, sys\nfor m in sys.argv[1:]: importlib.import_module('af_producer.' + m)\n"
                          "print(json.dumps([m.__file__ for n, m in sys.modules.items() if n.split('.')[0] == 'af_producer']))")
                done = subprocess.run([sys.executable, "-B", "-c", script, *modules], cwd=c.PACKAGE.parent, check=True, capture_output=True, text=True)
                loaded = {Path(path).resolve() for path in json.loads(done.stdout)}
                self.assertLessEqual(loaded - {Path(c.__file__).resolve()}, set(c.sources(*modules)))

    def test_steps_do_not_depend_on_each_other(self):
        names = lambda key: {path.name for path in c.sources(*self.STEPS[key])}
        self.assertNotIn("glacier.py", names(b.SEAICE) | names("fields") | names(assets.HOUSES))
        self.assertNotIn("seaice.py", names(b.TERRAIN) | names(b.GLACIER))
        self.assertNotIn("ships.py", names(assets.HOUSES))

    def test_data_files_and_late_imports_count(self):
        factory = self.root / "repository" / "arctic-factory"
        package = factory / "producer" / "af_producer"
        package.mkdir(parents=True)
        (factory / "sources" / "scans").mkdir(parents=True)
        for name, text in {"__init__.py": "", "one.py": "def f():\n    from . import two\n", "two.py": "import json\nFILE = 'two.json'\nSCAN = 'scans'\n",
                           "other.py": "", "two.json": "1"}.items():
            (package / name).write_text(text)
        (factory / "sources" / "scans" / "rock.png").write_bytes(b"1")
        def key():
            c.forget()
            return c.Cache(self.root / "cache").key("s", ["one"], a=1)
        self.addCleanup(c.forget)
        with mock.patch.multiple(c, PACKAGE=package, FACTORY=factory):
            before = key()
            self.assertEqual({p.name for p in c.sources("one")}, {"__init__.py", "one.py", "two.py", "two.json", "rock.png"})
            (package / "other.py").write_text("x = 1")
            self.assertEqual(key(), before)
            for path in (package / "two.json", package / "two.py", factory / "sources" / "scans" / "rock.png"):
                path.write_bytes(path.read_bytes() + b" ")
                self.assertNotEqual(key(), before, path.name)
                before = key()


class Forks(unittest.TestCase):
    def test_results_keep_their_order(self):
        self.assertEqual(emit.spread(lambda x: x * x, range(7), 3), [x * x for x in range(7)])

    def test_errors_come_back(self):
        for apart in (True, False):
            with self.assertRaisesRegex((RuntimeError, ZeroDivisionError), "ZeroDivisionError|by zero"):
                emit.Fork(lambda: 1 // 0, apart).result()

    def test_a_killed_process_is_an_error(self):
        with self.assertRaisesRegex(RuntimeError, "ended with status"):
            emit.Fork(lambda: os.kill(os.getpid(), 9)).result()


class Builds(Scratch):
    def build(self, name, **more):
        out = self.root / name
        return b.build("fixture", out=str(out), **more)["timings"]["stages"], tree(out)

    def test_cached_and_parallel_builds_are_identical(self):
        with mock.patch.dict(os.environ, AF_CACHE=""):
            _, plain = self.build("plain", workers=1)
        with mock.patch.dict(os.environ, AF_CACHE=str(self.root / "cache")):
            _, cold = self.build("cold", workers=4)
            stages, warm = self.build("warm")
            self.assertEqual({s["stage"] for s in stages if s.get("cached")}, set(b.ASSETS))
            entry = next(p for p in (self.root / "cache" / "entries").glob("*.json") if json.loads(p.read_text())["note"] == b.GLACIER)
            entry.unlink()                                      # one asset changed: the terrain it stands on is still there
            stages, mixed = self.build("mixed")
            self.assertEqual({s["stage"] for s in stages if s.get("cached")}, {b.TERRAIN, b.SEAICE, "terrain.fields"})
        for other in (cold, warm, mixed):
            self.assertEqual(other, plain)

    def test_a_part_comes_back_bit_for_bit(self):
        want = dict(assets=(assets.PROPS,), parts=["buoy_navigation", "ground_small"])
        with mock.patch.dict(os.environ, AF_CACHE=""):
            sb.build("fixture", out=str(self.root / "plain"), **want)
        with mock.patch.dict(os.environ, AF_CACHE=str(self.root / "cache")):
            for run in ("cold", "warm"):
                sb.build("fixture", out=str(self.root / run), **want)
                self.assertEqual(tree(self.root / run), tree(self.root / "plain"))
        timings = json.loads((self.root / "warm" / "timings-structures.json").read_text())
        self.assertEqual(timings["stages"][0]["partsFromCache"], 2)


if __name__ == "__main__":
    unittest.main()
