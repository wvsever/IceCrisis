"""Violations exist only in temporary trees."""

import tempfile
import unittest
from pathlib import Path

import engine_imports as check

REPO = Path(__file__).resolve().parents[2]
SPARSE = "sparse-checkout: |"


class EngineImports(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name).resolve()
        self.write("arctic-engine/README.md", "import '../games/x'")
        self.write("games/ice-race/src/main.ts", "import './view/ice.ts';")

    def write(self, name, text):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)

    def test_this_repository_is_clean(self):
        self.assertEqual(check.check_boundary(REPO), [])
        self.assertEqual(check.check_consumers(REPO), [])

    def test_documents_only_pass(self):
        self.assertEqual(check.check_boundary(self.root), [])

    def test_allowed_imports(self):
        self.write("arctic-engine/ice/floes.ts", "/** Seen from `eye`. */")
        self.write("arctic-engine/ice/ice.ts", "import { Mesh } from 'three';\nimport { a } from 'three/tsl';\nexport * from '../tsl/noise.ts';\nfetch('https://x.y');")
        self.write("arctic-engine/server/host.ts", "import { createServer } from 'node:http';\nimport { WebSocketServer } from 'ws';")
        self.write("arctic-engine/tests/ice.test.ts", "import { it } from 'vitest';\nimport { readFileSync } from 'node:fs';")
        self.write("arctic-engine/vitest.config.ts", "import { defineConfig } from 'vitest/config';")
        self.write("arctic-engine/node_modules/x/index.js", "require('../../../games/x')")
        self.assertEqual(check.check_boundary(self.root), [])

    def test_wrong_imports_are_refused(self):
        for name, text in {
            "ice/a.ts": "import { x } from '../../games/ice-race/src/view/ice.ts';",
            "ice/b.ts": "import '../../3d-factory/x.js';",
            "ice/c.ts": "const x = await import(\n  '../../games/last-ice/x.ts');",
            "ice/d.ts": "const all = import.meta.glob(['../../games/**/*.ts']);",
            "ice/e.ts": "const all = import.meta.glob<string>('../../games/**/*.ts');",
            "ice/f.ts": "import type {\n  X,\n} from \"../../games/last-ice/x.ts\";",
            "ice/g.ts": "new URL('../../games/x.glb', import.meta.url);",
            "ice/h.cjs": "require(`../../remote-factory/x.js`);",
            "ice/i.ts": "import fs from 'node:fs';",
            "ice/j.ts": "import _ from 'lodash';",
            "ice/k.ts": "import x from 'three-extras';",
            "tests/l.test.ts": "import '../../games/ice-race/src/main.ts';",
            "ice/m.ts": "import x from '../../arctic-engine-old/x.ts';",
        }.items():
            with self.subTest(name):
                self.write("arctic-engine/" + name, text)
                problems = check.check_boundary(self.root)
                self.assertEqual(len(problems), 1, problems)
                self.assertIn("arctic-engine/" + name, problems[0])
                (self.root / "arctic-engine" / name).unlink()

    def test_a_missing_engine_is_not_a_pass(self):
        self.assertTrue(check.check_boundary(self.root / "games"))
        self.assertTrue(check.check_consumers(self.root / "games"))

    def test_a_game_that_uses_the_engine_needs_its_workflows(self):
        self.write("games/last-ice/src/main.ts", "import { x } from '../../../arctic-engine/gpu/renderer.ts';")
        self.assertEqual(len(check.check_consumers(self.root)), 1)
        self.write(".github/workflows/last-ice.yml", "paths:\n  # - 'arctic-engine/**'\n  - 'games/last-ice/**'\n")
        self.assertEqual(len(check.check_consumers(self.root)), 1)
        self.write(".github/workflows/last-ice.yml", "paths:\n  - 'arctic-engine/**'\n  - 'games/last-ice/**'\n")
        self.assertEqual(check.check_consumers(self.root), [])
        self.write("games/arctic-rally/src/main.ts", "import '../../../arctic-engine/gpu/renderer.ts';")
        self.assertIn("arctic-rally.yml does not start", check.check_consumers(self.root)[0])

    def test_named_workflows_and_games_exist(self):
        for game, workflows in check.CONSUMERS.items():
            self.assertTrue((REPO / "games" / game).is_dir(), game)
            for workflow in workflows:
                self.assertTrue((REPO / ".github/workflows" / f"{workflow}.yml").is_file(), workflow)

    def test_partial_checkouts_of_arctic_leap_fetch_the_new_folders(self):
        """A missing folder is a build error on the runner only, so look here."""
        found = 0
        for path in sorted((REPO / ".github/workflows").glob("*.yml")):
            for block in path.read_text().split(SPARSE)[1:]:
                folders = {line.strip() for line in block.split("\n      - ")[0].splitlines()}
                if "games/arctic-leap/game" in folders:
                    found += 1
                    with self.subTest(f"{path.name} {found}"):
                        self.assertLessEqual({"arctic-engine", "3d-factory"}, folders)
        self.assertGreater(found, 0)  # the search still finds them


if __name__ == "__main__":
    unittest.main()
