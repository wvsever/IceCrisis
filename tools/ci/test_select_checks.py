"""The map on this repository, and the rules on small trees."""

import json
import tempfile
import unittest
from pathlib import Path

import select_checks as check

REPO = Path(__file__).resolve().parents[2]
PLAN = json.loads(check.MAP.read_text(encoding="utf-8"))
HEAVY = {"ice-race", "ice-race-scenery", "games-on-foot", "last-ice", "arctic-leap-quick", "arctic-leap-game", "arctic-leap-gpu-capabilities", "arctic-leap-visual-playtesting",
         "arctic-factory", "arctic-leap-producer", "arctic-leap-scene-preview", "arctic-leap-source-verification", "arctic-leap-visual"}


class Patterns(unittest.TestCase):
    def test_like_github(self):
        for path, globs, expected in (
            ("tools/a.py", ["tools/*"], True), ("tools/ci/a.py", ["tools/*"], False), ("a/b/c.md", ["**/*.md"], True), ("c.md", ["**/*.md"], True),
            ("a/x.md", ["a/**", "!**/*.md"], False), ("a/x.md", ["a/**", "!**/*.md", "a/x.md"], True), ("ab/x", ["a/**"], False), ("a.py", ["a?py"], False),
        ):
            with self.subTest(f"{path} {globs}"):
                self.assertEqual(check.matches(path, globs), expected)


class ThisRepository(unittest.TestCase):
    def needs(self, *paths):
        return set(check.select(REPO, paths, PLAN))

    def test_every_check_is_a_workflow_and_every_folder_exists(self):
        for name, entry in PLAN["checks"].items():
            self.assertTrue((REPO / f".github/workflows/{name}.yml").is_file(), name)
            for folder in entry.get("imports", ()):
                self.assertTrue((REPO / folder).is_dir(), folder)

    def test_documents_start_no_browser_and_no_blender(self):
        self.assertEqual(self.needs("docs/x.md", "README.md", "arctic-engine/AGENTS.md", "3d-factory/README.md", "games/ice-race/README.md", "games/common/docs/x.md",
                                    "games/arctic-leap/game/README.md", "arctic-factory/docs/x.md") & HEAVY, set())

    def test_code_of_one_game_reaches_the_games_that_import_it(self):
        self.assertEqual(self.needs("games/ice-race/src/sim/race.ts") & HEAVY, {"ice-race", "games-on-foot"})
        self.assertEqual(self.needs("games/last-ice/src/main.ts") & HEAVY, {"last-ice"})
        self.assertLessEqual({"games-on-foot", "arctic-leap-quick"}, self.needs("games/arctic-leap/game/src/rendering/fur-base.ts"))
        self.assertNotIn("games-on-foot", self.needs("games/arctic-leap/game/src/rendering/ocean-spectrum.ts"))
        self.assertLessEqual({"ice-race", "games-on-foot", "last-ice", "arctic-leap-quick"}, self.needs("games/arctic-leap/game/public/models/polar-bear-cub.glb"))

    def test_unknown_paths_need_everything(self):
        everything = {name for name, entry in PLAN["checks"].items() if not entry.get("daily")}
        self.assertEqual(self.needs("new-folder/x.ts"), everything)
        self.assertEqual(self.needs("docs/x.md", "x.bin"), everything)

    def test_full_suites_run_daily_and_not_on_pull_requests(self):
        daily = lambda *paths: set(check.select(REPO, paths, PLAN, daily=True))
        self.assertEqual(daily("games/ice-race/src/sim/race.ts"), {"ice-race", "ice-race-scenery", "games-on-foot"})
        self.assertEqual(daily("games/arctic-leap/game/src/main.ts"), {"arctic-leap-game", "arctic-leap-gpu-capabilities"})
        self.assertEqual(daily("docs/x.md"), set())
        suites = {name for name, entry in PLAN["checks"].items() if entry.get("daily") or entry.get("both")}
        self.assertEqual(daily("new-folder/x.ts"), suites)
        run = (REPO / ".github/workflows/daily.yml").read_text()
        for name, entry in PLAN["checks"].items():
            text = (REPO / f".github/workflows/{name}.yml").read_text()
            self.assertEqual(f"uses: ./.github/workflows/{name}.yml" in run, name in suites, name)
            self.assertEqual("\n  workflow_call:" in text, name in suites, name)
            self.assertEqual("\n  pull_request:" in text, not entry.get("daily"), name)

    def test_nothing_changed(self):
        self.assertEqual(self.needs(), set())


class Engine(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name).resolve()
        for name, text in {
            "games/a/src/main.ts": "import { x } from '../../../arctic-engine/water/waves.ts';",
            "games/b/src/main.ts": "import '../../a/src/view';\nimport.meta.glob('../levels/*.json');",
            "games/a/src/view.ts": "",
            "arctic-engine/water/waves.ts": "export * from '../tsl/noise.ts';",
            "arctic-engine/tsl/noise.ts": "", "arctic-engine/sky/sky.ts": "",
        }.items():
            (self.root / name).parent.mkdir(parents=True, exist_ok=True)
            (self.root / name).write_text(text)
        self.plan = {"known": [], "checks": {"a": {"imports": ["games/a"], "paths": ["games/a/**"]}, "b": {"imports": ["games/b"], "paths": ["games/b/**"]},
                                             "engine": {"paths": ["arctic-engine/**"]}, "all": {"paths": ["**"]}}}

    def needs(self, *paths):
        return set(check.select(self.root, paths, self.plan))

    def test_only_the_modules_that_a_game_uses(self):
        self.assertEqual(self.needs("arctic-engine/tsl/noise.ts"), {"engine", "a", "all"})
        self.assertEqual(self.needs("arctic-engine/sky/sky.ts"), {"engine", "all"})
        self.assertEqual(self.needs("games/a/src/view.ts"), {"a", "b", "all"})
        self.assertEqual(self.needs("games/b/levels/1.json"), {"b", "all"})

    def test_a_deleted_file_still_counts_for_who_imports_it(self):
        (self.root / "arctic-engine/tsl/noise.ts").unlink()
        (self.root / "games/a/src/view.ts").unlink()
        self.assertEqual(self.needs("arctic-engine/tsl/noise.ts"), {"engine", "a", "all"})
        self.assertEqual(self.needs("games/a/src/view.ts"), {"a", "b", "all"})

    def test_a_check_for_every_path_does_not_hide_an_unknown_one(self):
        self.assertEqual(self.needs("other/x"), {"a", "b", "engine", "all"})

    def test_compare_names_both_sides(self):
        text = check.compare({"a": "x.ts"}, ["b", "elsewhere"], ["a", "b"])
        self.assertIn("**a** is needed, but did not start: x.ts", text)
        self.assertIn("b started, but is not needed", text)
        self.assertNotIn("elsewhere", text)


if __name__ == "__main__":
    unittest.main()
