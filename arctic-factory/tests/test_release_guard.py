"""The guard passes on this repository and fails on every violation. Violations exist only in temporary copies."""

import contextlib
import hashlib
import io
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import release_guard as guard
from af_contracts.errors import ContractError
from af_contracts.package import verify_package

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

    def main(self, *arguments):
        with contextlib.redirect_stdout(io.StringIO()) as output, contextlib.redirect_stderr(output):
            status = guard.main(["--root", str(self.repo), *map(str, arguments)])
        self.output = output.getvalue()
        return status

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
        # Every game that is built, so a new one is guarded as well.
        copied = {p.name for p in (self.repo / "games").iterdir()}
        self.assertEqual(copied, {p.name for p in (REPO / "games").iterdir() if any(p.glob("vite.config.*")) or any(p.glob("*/vite.config.*"))})
        self.assertLessEqual({"arctic-leap", "arctic-rescue", "ice-race", "last-bear-standing", "last-ice"}, copied)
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

    def test_engine_and_3d_factory_are_checked_like_a_game(self):
        texture = b"\x89PNG no marker in here"
        store = self.repo.parent / "store"
        self.write(store / "AF-MATERIAL-001/r-0/af-snow/orm.png", texture)
        for folder in guard.SHARED:
            self.write(self.repo / folder / "AGENTS.md", "Never import from `arctic-factory/`.")
            self.write(self.repo / folder / "ice/ice.ts", "export * from '../../games/ice-race/src/view/ice.ts';")
            self.assertEqual(self.main("--clean-checkout", "--games-only"), 0, self.output)
            for name, content, expected in (
                ("ice/lod.ts", "import x from '../../arctic-factory/runtime/src/lod.js';", "refers to arctic-factory"),
                ("ice/all.ts", "import.meta.glob('../../**/*.glb')", "includes arctic-factory/"),
                ("ice/scene.glb", b"glTF\x02\0\0\0AF-TERRAIN-001/tile_00_00/lod0", "carries Arctic Factory marker"),
                ("land.png", (REPO / guard.BACKDROPS / "fjord-land.png").read_bytes(), "an approved picture in another place"),
                ("dist-development/content/x.bin", b"\0_AFMASK", "carries Arctic Factory marker"),
            ):
                with self.subTest(f"{folder}/{name}"):
                    self.write(self.repo / folder / name, content)
                    self.rejects(guard.check_games, f"{folder}/{name}")
                    self.assertTrue(any(expected in p for p in guard.check_games(self.repo)))
                    (self.repo / folder / name).unlink()
            with self.subTest(f"{folder} with a store"):
                self.write(self.repo / folder / "snow.png", texture)
                self.assertEqual(self.main("--store", store), 1)
                (self.repo / folder / "snow.png").unlink()
            link = self.repo / folder / "land"
            link.symlink_to(self.factory / "runtime", target_is_directory=True)
            self.rejects(guard.check_games, f"{folder}/land: symbolic link reaches arctic-factory/")
            link.unlink()
            shutil.rmtree(self.repo / folder)
            (self.repo / folder).symlink_to(self.factory / "runtime", target_is_directory=True)
            self.rejects(guard.check_games, f"{folder}: not a directory")
            (self.repo / folder).unlink()

    def test_game_links_to_the_factory(self):
        (self.game / "public").mkdir()
        for target in ("arctic-factory/development", "."):
            with self.subTest(target):
                link = self.game / "public" / "models"
                link.symlink_to(self.repo / target, target_is_directory=True)
                self.rejects(guard.check_games, "symbolic link")
                link.unlink()

    def test_link_with_the_name_of_a_skipped_directory(self):
        for name in ("node_modules", "__pycache__", "src/node_modules"):
            with self.subTest(name):
                link = self.game / name
                link.parent.mkdir(exist_ok=True)
                link.symlink_to(self.factory / "runtime", target_is_directory=True)
                self.rejects(guard.check_games, f"games/ice-race/{name}: symbolic link reaches")
                link.unlink()

    def test_links_that_cannot_be_checked(self):
        link = self.repo / "games" / "shared"
        for target, expected in ((self.factory, "reaches arctic-factory/"), (self.repo.parent, "reaches arctic-factory/"),
                                 ("/nowhere/arctic", "leaves the repository"), ("shared", None)):
            with self.subTest(str(target)):
                link.symlink_to(target)
                if expected:
                    self.rejects(guard.check_games, f"games/shared: symbolic link {expected}")
                else:
                    self.assertEqual(guard.check_games(self.repo), [])  # a loop leads nowhere
                link.unlink()

    def test_files_directly_in_games(self):
        for name, content in {"shared.js": "import '../arctic-factory/runtime/src/index.js';", "a.bin": b"\0_AFMASK",
                              "glob.ts": "import.meta.glob('../**/*.glb')"}.items():
            with self.subTest(name):
                self.write(self.repo / "games" / name, content)
                self.rejects(guard.check_games, f"games/{name}")
                (self.repo / "games" / name).unlink()

    def test_wide_text_encodings(self):
        for encoding in ("utf-16", "utf-16-le", "utf-16-be", "utf-32"):
            for text in ("import '../../arctic-factory/x.js'", "load('AF-TERRAIN-001')", "import.meta.glob('../../../**')"):
                with self.subTest(f"{encoding} {text}"):
                    self.write(self.game / "a.js", text.encode(encoding))
                    self.rejects(guard.check_games, "games/ice-race/a.js")

    def test_only_the_approved_pictures_may_be_in_a_game(self):
        self.assertEqual(len(guard.APPROVED), 5)
        for name in guard.APPROVED:
            data = (REPO / name).read_bytes()
            with self.subTest(name):
                self.write(self.repo / name, data)
                self.assertEqual(self.main(), 0, self.output)
                self.write(self.repo / name, data + b"\0")  # changed
                self.rejects(guard.check_games, f"{name}: not a file that the owner approved")
                (self.repo / name).unlink()
        for name in (guard.BACKDROPS + "other.webp", guard.BACKDROPS + "deeper/fjord-land.png"):
            with self.subTest(name):
                self.write(self.repo / name, data)
                self.rejects(guard.check_games, f"{name}: not a file that the owner approved")
                (self.repo / name).unlink()
        self.write(self.repo / "games/arctic-leap/game/dist/backdrops/fjord-land.png", (REPO / guard.BACKDROPS / "fjord-land.png").read_bytes())
        self.assertEqual(self.main(), 0, self.output)  # a local build of the game
        self.write(self.game / "public/land.png", data)
        self.rejects(guard.check_games, "games/ice-race/public/land.png: an approved picture in another place")

    def test_listed_files_keep_their_bytes_and_place(self):
        for name in guard.LISTED:
            if not (REPO / name).exists():
                continue  # listed first, the file comes with the next pull request
            data = (REPO / name).read_bytes()
            with self.subTest(name):
                self.write(self.repo / name, data)
                self.assertEqual(self.main(), 0, self.output)
                self.write(self.repo / name, data + b"\n")  # changed
                self.rejects(guard.check_games, f"{name}: not the bytes that are listed for it")
                (self.repo / name).unlink()
                other = self.game / "public" / ("copy" + Path(name).suffix)
                self.write(other, data)
                self.rejects(guard.check_games, "a listed Factory file in another place")
                other.unlink()
        front = "games/last-ice/public/ice/glacier-front.glb"
        self.write(self.repo / front.replace("public", "dist"), (REPO / front).read_bytes())
        self.assertEqual(self.main(), 0, self.output)  # a local build of the game

    def test_a_file_that_names_a_factory_tool_is_refused(self):
        for text in ("/** Made by game_ice.py */", "// python -m af_producer.game_front", "/** Towers from game_front.py */", "// game_front_race.py", "// game_harbour.py"):
            with self.subTest(text):
                self.write(self.game / "src/more-ice.ts", text)
                self.rejects(guard.check_games, "games/ice-race/src/more-ice.ts:1: names the Factory tool")
                (self.game / "src/more-ice.ts").unlink()
        self.write(self.game / "src/play.ts", "const game_iceberg = 1, game_frontier = 2, game_harbours = 3;")
        self.assertEqual(self.main(), 0, self.output)

    def test_copied_binary_is_found_with_a_store(self):
        store, texture = self.repo.parent / "store", b"\x89PNG no marker in here"
        self.write(store / "AF-MATERIAL-001/r-0/af-snow/orm.png", texture)
        for name in ("games/ice-race/public/ground.png", "games/ground.dat", "games/ice-race/notes.md"):
            with self.subTest(name):
                self.write(self.repo / name, texture)
                self.assertEqual(self.main(), 0)  # the documented limit without a store
                self.assertIn("not compared", self.output)
                self.assertEqual(self.main("--store", store), 1)
                self.assertIn(f"{name}: has the same bytes as Factory file AF-MATERIAL-001/r-0/af-snow/orm.png", self.output)
                (self.repo / name).unlink()
        self.assertEqual(self.main("--store", store), 0)
        self.assertEqual(self.main("--store", self.repo.parent / "missing"), 1)

    def test_committed_node_modules_are_checked_in_a_clean_checkout(self):
        self.write(self.game / "node_modules/x/index.js", "import '../../../../arctic-factory/x.js'")
        self.assertEqual(self.main(), 0)
        self.assertEqual(self.main("--clean-checkout"), 1)
        self.assertIn("node_modules/x/index.js", self.output)

    def test_trusted_guard_checks_an_older_branch_as_data(self):
        """As in arctic-factory-release-guard.yml: the head has no Factory, or one with its own guard."""
        def run():
            script = REPO / "arctic-factory" / "tests" / "release_guard.py"
            return subprocess.run([sys.executable, "-I", script, "--root", self.repo, "--games-only", "--clean-checkout"],
                                  capture_output=True, text=True)
        shutil.rmtree(self.factory)
        self.assertEqual(run().returncode, 0)
        for name in ("tests/release_guard.py", "contracts/af_contracts/__init__.py"):
            self.write(self.factory / name, "import sys; sys.exit(0)")
        self.write(self.game / "src/a.ts", "import '../../../arctic-factory/x.js'")
        result = run()
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn("games/ice-race/src/a.ts:1", result.stdout)

    def test_workflow_runs_the_guard_of_the_base(self):
        text = (REPO / ".github/workflows/arctic-factory-release-guard.yml").read_text()
        self.assertIn("ref: ${{ github.event.pull_request.base.ref || github.sha }}\n          path: trusted", text)
        self.assertIn("python3 -I trusted/arctic-factory/tests/release_guard.py --root head ", text)
        self.assertNotIn("head/arctic-factory", text)  # other checks may come from the head, the guard may not
        for folder in ("games", *guard.SHARED):
            self.assertIn(f"- '{folder}/**'\n", text)

    def test_relative_paths_between_games_stay_allowed(self):
        self.write(self.game / "src/a.ts", "const x = import.meta.glob('../../arctic-leap/*.glb');")
        self.assertEqual(guard.check_games(self.repo), [])

    def development_build(self, kind="development"):
        """What the build of a game writes, with a tiny package."""
        out, asset, revision = self.game / "dist-development", "AF-SEAICE-001", "r-" + "a" * 32
        package = {"af-package.json": b"{}", f"{asset}/{revision}/descriptor.json": b'{"assetId":"AF-SEAICE-001"}', f"{asset}/{revision}/ice.glb": b"glTF ice"}
        content = {"contentVersion": 1, "stage": "DEV", "revisions": [{"assetId": asset, "revision": revision, "contentSha256": "a" * 64}],
                   "files": [{"path": f"package/{path}", "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()} for path, data in package.items()]
                   + [{"path": "module/land.js", "bytes": 1, "sha256": "b" * 64}]}
        for path, data in package.items():
            self.write(out / "content" / "package" / path, data)
        listing = json.dumps(content).encode()
        self.write(out / "content" / "content.json", listing)
        self.write(out / "build.json", json.dumps({"kind": kind, "contentSha256": hashlib.sha256(listing).hexdigest()}))
        self.write(out / "assets" / "index.js", 'throw Error("_AFMASK")')
        self.write(self.game / "src" / "main.ts", "export {}")
        return out, asset, revision

    def test_marked_development_build_is_accepted(self):
        out, _, _ = self.development_build()
        self.assertEqual(guard.check_games(self.repo), [])
        self.assertEqual(self.main(), 0)
        with self.assertRaisesRegex(ContractError, "release package fails"):  # and never as a release
            verify_package(out)

    def test_unmarked_development_build_is_refused(self):
        out, _, _ = self.development_build(kind="ordinary")
        self.rejects(guard.check_games, "does not say that this is a development build")
        (out / "build.json").unlink()
        self.rejects(guard.check_games, "no build.json")

    def test_content_in_an_ordinary_build_is_refused(self):
        out, _, _ = self.development_build()
        shutil.move(out, self.game / "dist")
        self.rejects(guard.check_games, "carries Arctic Factory marker")
        shutil.move(self.game / "dist", self.game / "src" / "dist-development")
        self.rejects(guard.check_games, "carries Arctic Factory marker")

    def test_changed_content_is_refused(self):
        out, asset, revision = self.development_build()
        ice = out / "content" / "package" / asset / revision / "ice.glb"
        ice.write_bytes(b"glTF Ice")
        self.rejects(guard.check_games, "other bytes than listed")
        ice.unlink()
        self.rejects(guard.check_games, "listed but missing")
        ice.write_bytes(b"glTF ice")
        self.write(out / "models" / "ice.glb", b"glTF ice")
        self.rejects(guard.check_games, "content outside content/")
        (out / "models" / "ice.glb").unlink()
        self.write(out / "content" / "more.bin", b"x")
        self.rejects(guard.check_games, "not in the content list")
        (out / "content" / "more.bin").unlink()
        listing = out / "content" / "content.json"
        listing.write_bytes(listing.read_bytes() + b" ")
        self.rejects(guard.check_games, "names another content list")

    def test_revoked_content_is_refused(self):
        _, asset, revision = self.development_build()
        path = self.factory / "contracts" / "registry.json"
        registry = json.loads(path.read_text())
        entry = {"assetId": asset, "revision": revision, "contentSha256": "a" * 64}
        registry["entries"].append(entry)
        path.write_text(json.dumps(registry))
        self.assertEqual(guard.check_games(self.repo), [])
        registry["revocations"].append({"type": "revision", "assetId": asset, "revision": revision, "reason": "test", "revokedOn": "2026-12-31"})
        path.write_text(json.dumps(registry))
        self.rejects(guard.check_games, "revoked")

    def test_development_build_is_never_committed(self):
        self.development_build()
        self.assertEqual(self.main("--clean-checkout", "--games-only"), 1)
        self.assertIn("may not be committed", self.output)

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
