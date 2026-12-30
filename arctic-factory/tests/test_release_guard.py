"""The guard passes on this repository and fails on every violation. Violations exist only in temporary copies."""

import contextlib
import io
import json
import shutil
import tempfile
import unittest
from pathlib import Path

import release_guard as guard

REPO = Path(__file__).resolve().parents[2]
CONFIGS = ("vite.config.ts", "package.json", "index.html")


class ReleaseGuard(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        temporary = tempfile.TemporaryDirectory()
        cls.addClassCleanup(temporary.cleanup)
        cls.pristine = Path(temporary.name).resolve() / "pristine"
        ignore = shutil.ignore_patterns("node_modules", "dist", "__pycache__")
        for name in ("contracts", "runtime", "development", "assets"):
            shutil.copytree(REPO / "arctic-factory" / name, cls.pristine / "arctic-factory" / name, ignore=ignore)
        for package in (REPO / "games").glob("*/"):  # the real build configurations, without the large binaries
            for config in package.rglob("vite.config.*"):
                if "node_modules" in config.parts:
                    continue
                target = cls.pristine / config.parent.relative_to(REPO)
                target.mkdir(parents=True)
                for name in CONFIGS:
                    if (config.parent / name).is_file():
                        shutil.copy(config.parent / name, target / name)

    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.repo = Path(temporary.name).resolve() / "repo"
        shutil.copytree(self.pristine, self.repo)
        self.game = self.repo / "games" / "ice-race"
        self.factory = self.repo / "arctic-factory"

    def main(self):
        with contextlib.redirect_stdout(io.StringIO()):
            return guard.main(["--repo", str(self.repo)])

    def write(self, path, content):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content if isinstance(content, bytes) else content.encode())

    def rejects(self, check, expected):
        problems = check(self.repo)
        self.assertTrue(any(expected in p for p in problems), problems)
        self.assertEqual(self.main(), 1)

    def test_this_repository_is_clean(self):
        for check in guard.CHECKS.values():
            self.assertEqual(check(REPO), [])

    def test_unmodified_copy_is_clean(self):
        self.assertEqual(len(list((self.repo / "games").iterdir())), 3)
        self.assertEqual(self.main(), 0)

    def test_game_references_to_the_factory(self):
        for name, content in {
            "src/a.ts": "import x from '../../../arctic-factory/development/x.js';",
            "src/b.ts": "const x = import.meta.glob('../../../**/*.glb');",
            "vite.config.mjs": "export default { publicDir: '../..' };",
            "tsconfig.extra.json": '{"include": ["../../arctic-factory/runtime"]}',
            "package.json": '{"dependencies": {"arctic-factory-runtime": "file:../x"}}',
        }.items():
            with self.subTest(name):
                self.write(self.game / name, content)
                self.rejects(guard.check_games, f"games/ice-race/{name}")
                (self.game / name).unlink()

    def test_game_carries_development_content(self):
        for name, content in {
            "public/scene.glb": b"glTF\x02\0\0\0AF-TERRAIN-001/tile_00_00/lod0",
            "public/mesh.bin": b"\0\0_AFMASK\0",
            "public/scene.json": json.dumps({"revision": "r-" + "0a" * 16}),
            "public/AF-GLACIER-001/x.png": b"\x89PNG",
        }.items():
            with self.subTest(name):
                self.write(self.game / name, content)
                self.rejects(guard.check_games, f"games/ice-race/{name}")
                (self.game / name).unlink()

    def test_game_links_to_the_factory(self):
        (self.game / "public").mkdir()
        for target in ("arctic-factory/development", "."):
            with self.subTest(target):
                link = self.game / "public" / "models"
                link.symlink_to(self.repo / target, target_is_directory=True)
                self.rejects(guard.check_games, "symbolic link")
                link.unlink()

    def test_relative_paths_between_games_stay_allowed(self):
        self.write(self.game / "src/a.ts", "const x = import.meta.glob('../../arctic-leap/*.glb');")
        self.assertEqual(guard.check_games(self.repo), [])

    def test_no_games_is_not_a_pass(self):
        shutil.rmtree(self.repo / "games")
        self.rejects(guard.check_games, "nothing was checked")

    def test_lanes_hold_only_the_readme(self):
        for name in ("development/assets/AF-TERRAIN-001/x.glb", "assets/x.png", "assets/.keep"):
            with self.subTest(name):
                self.write(self.factory / name, b"x")
                self.rejects(guard.check_lanes, name)
                (self.factory / name).unlink()
        (self.factory / "assets/README.md").unlink()
        self.rejects(guard.check_lanes, "missing")

    def test_registry_holds_no_production(self):
        path = self.factory / "contracts/registry.json"
        registry = json.loads(path.read_text())
        self.write(path, json.dumps(registry | {"stageReceipts": [{"stage": "PRD"}]}))
        self.rejects(guard.check_no_production, "$.stageReceipts[0].stage is PRD")
        self.write(path, json.dumps(registry | {"entries": [{"assetId": "AF-TERRAIN-001"}]}))
        self.rejects(guard.check_no_production, "registry.json")
        path.unlink()
        self.rejects(guard.check_no_production, "registry.json")

    def test_runtime_uses_no_legacy_webgl(self):
        for code in ("new WebGLRenderer({ canvas })", "new RawShaderMaterial({})", "new ShaderMaterial({})",
                     "material.onBeforeCompile = f", "canvas.getContext('webgl2')", "import * as T from 'three'"):
            with self.subTest(code):
                self.write(self.factory / "runtime/src/extra.js", f"\n{code};\n")
                self.rejects(guard.check_runtime, "runtime/src/extra.js:2")
        shutil.rmtree(self.factory / "runtime")
        self.rejects(guard.check_runtime, "nothing was checked")


if __name__ == "__main__":
    unittest.main()
