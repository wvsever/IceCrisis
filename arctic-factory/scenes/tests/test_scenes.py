"""AF-COMP tests on the fixture profile. Run from scenes/: python -m unittest discover -t . -s tests"""

import copy
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

import numpy as np

import af_scenes  # noqa: F401  puts contracts/ on the path
from af_contracts import canonical, closure, descriptor as contract
from af_contracts.errors import ContractError
from af_contracts.receipts import load_source_receipts
from af_contracts.stages import resolve
from af_scenes import clearance, compose as c
from af_scenes.layout import check_layout, read_layout

sys.path[:0] = [str(c.ROOT / "producer"), str(c.ROOT / "scenes")]
import build_landscape  # noqa: E402
import review_landscape  # noqa: E402
from af_producer import build as producer, materials  # noqa: E402
from af_producer.terrain import build_terrain, centreline  # noqa: E402

LAYOUT = c.ROOT / "scenes" / "AF-LANDSCAPE-001.layout.json"
COMMIT = "0" * 40
SCENE = "AF-LANDSCAPE-001"


class Composition(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.scratch = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.scratch.cleanup)
        cls.root = Path(cls.scratch.name)
        cls.built, cls.materials = cls.root / "built", cls.root / "materials"
        producer.build("fixture", out=str(cls.built))
        materials.write_library(cls.materials, "fixture")
        cls.terrain = build_terrain("fixture")
        cls.layout = read_layout(LAYOUT)
        cls.store = cls.root / "store"
        cls.store.mkdir()
        cls.result = cls.compose(cls.layout, cls.store)
        cls.scene = cls.result[SCENE]

    @classmethod
    def compose(cls, layout, store, **changes):
        return c.compose(layout, **{"built": cls.built, "materials": cls.materials, "commit": COMMIT, "store": store,
                                    "profile": "fixture", **changes})

    def refused(self, pattern, layout=None, **changes):
        with tempfile.TemporaryDirectory() as store, self.assertRaisesRegex(ContractError, pattern):
            self.compose(layout or self.layout, Path(store), **changes)

    def test_same_input_gives_the_same_bytes(self):
        with tempfile.TemporaryDirectory() as other:
            again = self.compose(read_layout(LAYOUT), Path(other))
        self.assertEqual({k: canonical.serialize(v) for k, v in again.items()}, {k: canonical.serialize(v) for k, v in self.result.items()})

    def test_layout_commit_and_dirty_state_are_part_of_the_revision(self):
        moved = copy.deepcopy(self.layout)
        moved["cameras"][0]["position"][1] += 1
        with tempfile.TemporaryDirectory() as other:
            for change in ({"layout": moved}, {"commit": "1" * 40}, {"dirty": True}):
                layout = change.pop("layout", self.layout)
                self.assertNotEqual(self.compose(layout, Path(other), **change)[SCENE]["revision"], self.scene["revision"])

    def test_scene_resolves_with_the_written_registry(self):
        resolution = resolve(
            registry=c.registry(self.result), catalogue=canonical.read_json(c.ROOT / "contracts" / "catalogue.json"),
            source_receipts=load_source_receipts(c.ROOT / "sources" / "receipts"), store=self.store,
            asset_id=SCENE, revision=self.scene["revision"], stage="DEV", build="isolated")
        self.assertEqual({m.asset_id for m in resolution.members},
                         {SCENE, c.TERRAIN, c.GLACIER, c.SEAICE, c.MATERIAL, c.LIGHT})
        self.assertEqual(len(closure.load_closure(self.store, SCENE, self.scene["revision"])), 6)

    def test_every_tile_and_the_nine_cameras_are_present(self):
        self.assertEqual({camera["id"] for camera in self.scene["cameras"]}, contract.REFERENCE_CAMERAS[SCENE] | {"fjord-overhead"})
        nodes = {instance["node"] for instance in self.scene["instances"]}
        for asset_id in (c.TERRAIN, c.GLACIER):
            self.assertLessEqual({f"{asset_id}/{part['part']}" for part in self.result[asset_id]["geometry"]["parts"]}, nodes)
        ids = {instance["id"] for instance in self.scene["instances"]}
        self.assertLessEqual({floe["id"] for floe in self.layout["floes"]["explicit"]}, ids)

    def test_overhead_camera_is_near_nadir_and_legacy_layout_still_valid(self):
        camera = next(c for c in self.layout["cameras"] if c["id"] == "fjord-overhead")
        dx, dy, dz = (p - t for p, t in zip(camera["position"], camera["target"]))
        angle = math.degrees(math.atan2(math.hypot(dx, dz), dy))
        self.assertGreater(angle, 0)  # avoid a degenerate Y-up look-at
        self.assertLess(angle, 5)
        legacy = copy.deepcopy(self.layout)
        legacy["cameras"] = [c for c in legacy["cameras"] if c["id"] != "fjord-overhead"]
        check_layout(legacy)
        contract.check_reference_cameras(SCENE, legacy["cameras"])
        with self.assertRaises(ContractError):
            contract.check_reference_cameras(SCENE, legacy["cameras"] + [{"id": "unknown-camera"}])

    def test_matrix_turns_the_same_way_as_the_producer_convention(self):
        m = c._matrix({"yaw": math.pi / 2, "scale": 2, "x": 5, "z": 7})
        self.assertEqual([m[0], m[2], m[8], m[12], m[14]], [0, -2, 2, 5, 7])  # +X turns to -Z about +Y

    def test_lod_distances_follow_the_measured_error(self):
        policy = {"id": "p", "maxErrorPixels": 2, "referenceHeightPixels": 1000, "referenceVerticalFovDegrees": 90, "minSwitchDistancesMetres": [10, 20]}
        self.assertEqual(c.switch_distances([0, 1, 4], policy), [250, 1000])
        self.assertEqual(c.switch_distances([0, 0, 0], policy), [10, 20])
        self.assertEqual(c.switch_distances([0, 1, 1], policy), [250, 251])
        with self.assertRaises(ContractError):
            c.switch_distances([0, 1], policy)

    def test_inputs_that_do_not_belong_together_are_refused(self):
        self.refused("profile is 'fixture', expected 'full'", profile="full")
        path = self.built / "timings.json"
        original = path.read_bytes()
        self.addCleanup(path.write_bytes, original)
        path.write_text(json.dumps({**json.loads(original), "numpy": "0.0.1"}))
        self.refused("compose with that interpreter")

    def test_changed_files_are_refused(self):
        for path, pattern in ((self.built / c.SEAICE / "seaice-lod0.glb", "incomplete or mixed"),
                              (self.built / c.TERRAIN / "snow.png", "incomplete or mixed"),
                              (self.built / c.TERRAIN / "ground.png", "incomplete or mixed"),
                              (self.materials / "af-rock" / "orm.png", "differs from materials.json")):
            original = path.read_bytes()
            path.write_bytes(original[:-1] + bytes([original[-1] ^ 1]))
            try:
                self.refused(pattern)
            finally:
                path.write_bytes(original)

    def test_split_terrain_composes_to_individual_verified_files(self):
        from af_producer.glb import read_glb
        with tempfile.TemporaryDirectory() as scratch:
            built = Path(scratch) / "built"
            shutil.copytree(self.built, built)
            folder = built / c.TERRAIN
            meta_path = folder / "terrain.json"
            meta = canonical.read_json(meta_path)
            levels = [read_glb(str(built / record["path"])) for record in meta["files"]]
            for record in meta["files"]:
                (built / record["path"]).unlink()
            meta["files"] = producer._emit(str(built), c.TERRAIN, "terrain", levels, split_tiles=True)
            meta["geometryLayout"] = "tile-lod"
            meta_path.write_bytes(canonical.serialize(meta))
            store = Path(scratch) / "store"
            result = self.compose(self.layout, store, built=built)
            original = self.result[c.TERRAIN]
            split = result[c.TERRAIN]
            self.assertNotEqual(split["revision"], original["revision"])
            actual = {f["path"] for f in split["files"]}
            for before, after in zip(original["geometry"]["parts"], split["geometry"]["parts"], strict=True):
                self.assertEqual(before["part"], after["part"])
                for a, b in zip(before["lods"], after["lods"], strict=True):
                    self.assertEqual(b["file"], f"{after['part']}-lod{b['level']}.glb")
                    self.assertIn(b["file"], actual)
                    self.assertEqual({k: v for k, v in a.items() if k != "file"},
                                     {k: v for k, v in b.items() if k != "file"})
            self.assertEqual(clearance._triangles(built, c.TERRAIN).keys(),
                             clearance._triangles(self.built, c.TERRAIN).keys())

    def test_bad_placements_are_refused(self):
        def explicit(**changes):
            layout = copy.deepcopy(self.layout)
            layout["floes"]["explicit"][0].update(changes)
            return layout
        z, other = -624, self.layout["floes"]["explicit"][1]
        seaice, terrain = c.BuiltAsset(self.built, c.SEAICE, "fixture"), canonical.read_json(self.built / c.TERRAIN / "terrain.json")
        for pattern, layout in (("into the clear channel", explicit(x=float(centreline(z)), z=z)),
                                ("was not built", explicit(part="floe_99")),
                                ("overlap", explicit(x=other["x"], z=other["z"]))):
            with self.assertRaisesRegex(ContractError, pattern):
                c.place_floes(layout, seaice, terrain)
        layout = copy.deepcopy(self.layout)
        layout["clearanceAnchors"][0]["terrainAnchor"] = "nowhere"
        self.refused("has no anchor", layout)

    # Clearance
    def test_cameras_are_above_water_and_ground(self):
        for camera in self.scene["cameras"]:
            x, y, z = camera["position"]
            with self.subTest(camera["id"]):
                self.assertGreaterEqual(y, 1)
                self.assertGreater(y - self.terrain.heightAt(x, z), 1.5)

    def test_check_passes_on_the_built_triangles(self):
        report = clearance.check_clearance(self.scene, self.layout, self.built)
        self.assertEqual(len(report["cameras"]), 9)
        self.assertGreater(report["cameras"]["fjord-overhead"]["aboveGroundMetres"], 1000)
        self.assertGreater(report["channelMinimumDepthMetres"], 5)

    def test_check_finds_a_buried_camera_and_a_blocked_channel(self):
        scene = copy.deepcopy(self.scene)
        glacier = next(camera for camera in scene["cameras"] if camera["id"] == "fjord-glacier")
        glacier["position"] = [-600, 20, -7600]
        floe = next(i for i in scene["instances"] if i["node"].endswith("floe_09"))
        floe["matrix"] = [4, 0, 0, 0, 0, 20, 0, 0, 0, 0, 4, 0, float(centreline(-3000)), 0, -3000, 1]
        with self.assertRaises(ContractError) as caught:
            clearance.check_clearance(scene, self.layout, self.built)
        self.assertIn("fjord-glacier: is", str(caught.exception))
        self.assertIn("AF-SEAICE-001 blocks the channel", str(caught.exception))

    def test_channel_is_open_water_and_free_of_floes(self):
        half = self.layout["floes"]["clearChannelHalfWidthMetres"]
        for z in range(950, -6851, -50):
            for side in (-half, 0, half):
                self.assertLess(self.terrain.heightAt(float(centreline(z)) + side, z), -5)
        radius = {floe["part"]: floe["radiusMetres"] for floe in canonical.read_json(self.built / c.SEAICE / "seaice.json")["floes"]}
        floes = [i for i in self.scene["instances"] if i["assetId"] == c.SEAICE]
        self.assertGreater(len(floes), 50)
        for floe in floes:
            x, z, scale = floe["matrix"][12], floe["matrix"][14], floe["matrix"][5]
            self.assertGreaterEqual(abs(x - float(centreline(z))) - radius[floe["node"].split("/")[1]] * scale, half - 1, floe["id"])

    def test_drift_floes_keep_out_of_the_circles(self):
        drift = [i for i in self.scene["instances"] if i["id"].startswith("floe-")]
        for circle in self.layout["floes"]["keepOut"]:
            for floe in drift:
                self.assertGreater(math.hypot(floe["matrix"][12] - circle["x"], floe["matrix"][14] - circle["z"]), circle["radiusMetres"])


    # Packaging
    def package(self, factory, result, store, registry, name):
        """Run the packaging tool of a Factory checkout and return the finished process and the package directory."""
        path, out = self.root / f"{name}.json", self.root / name
        path.write_bytes(canonical.serialize(registry))
        return subprocess.run(
            ["node", factory / "runtime/tools/package.mjs", "--store", store, "--registry", path, "--scene", SCENE,
             "--revision", result[SCENE]["revision"], "--out", out],
            capture_output=True, text=True, env={**os.environ, "AF_PYTHON": sys.executable}), out

    def revocation(self, asset_id):
        return {"type": "revision", "assetId": asset_id, "revision": self.result[asset_id]["revision"], "reason": "test defect",
                "revokedOn": "2026-12-30"}

    def test_package_holds_the_verified_closure(self):
        registry = c.registry(self.result)
        done, out = self.package(c.ROOT, self.result, self.store, registry, "package")
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertEqual(canonical.read_json(out / "af-package.json")["scene"]["revision"], self.scene["revision"])
        for member in closure.load_closure(self.store, SCENE, self.scene["revision"]):
            closure.verify_files(out / member.asset_id / member.revision, member.descriptor)
        done, _ = self.package(c.ROOT, self.result, self.store, registry, "package")
        self.assertIn("not empty", done.stderr)

    def test_no_revoked_member_is_packaged(self):
        """Revoked in the build's registry, or only in the committed one of a changed copy of the Factory."""
        factory, registry = self.root / "factory", c.registry(self.result)
        for name in ("contracts", "sources/receipts", "runtime/src", "runtime/tools"):
            shutil.copytree(c.ROOT / name, factory / name, ignore=shutil.ignore_patterns("__pycache__", "tests"))
        done, _ = self.package(factory, self.result, self.store, registry, "unrevoked")
        self.assertEqual(done.returncode, 0, done.stderr)
        for asset_id in self.result:
            revoked = {**registry, "revocations": [self.revocation(asset_id)]}
            (factory / "contracts" / "registry.json").write_bytes(canonical.serialize(revoked))
            for place, tool, given in (("committed", factory, registry), ("generated", c.ROOT, revoked)):
                with self.subTest(f"{asset_id} {place}"):
                    done, out = self.package(tool, self.result, self.store, given, f"{asset_id}-{place}")
                    self.assertEqual(done.returncode, 1, done.stdout)
                    self.assertIn("revoked: test defect", done.stderr)
                    self.assertFalse(out.exists())

    def test_captures_recognize_a_dirty_package(self):
        tool = json.dumps((c.ROOT / "runtime" / "capture.mjs").as_uri())
        script = (f"import {{ packageProducer }} from {tool}; import {{ readFileSync }} from 'node:fs';"
                  "const [scene, ...rest] = JSON.parse(readFileSync(0)), assets = new Map(rest.map(d => [d.assetId, { descriptor: d }]));"
                  "console.log(JSON.stringify(packageProducer({ scene, assets })))")
        with tempfile.TemporaryDirectory() as other:
            for dirty, result in ((False, self.result), (True, self.compose(self.layout, Path(other), dirty=True))):
                descriptors = [result[SCENE], *(d for name, d in result.items() if name != SCENE)]
                done = subprocess.run(["node", "--input-type=module", "-e", script], input=json.dumps(descriptors), capture_output=True, text=True)
                self.assertEqual(done.returncode, 0, done.stderr)
                self.assertEqual(json.loads(done.stdout), {"commits": [COMMIT], "workingTreeDirty": dirty})


class Stages(unittest.TestCase):
    def test_a_failed_stage_stops_the_others(self):
        run, start = build_landscape.Runner(), time.perf_counter()
        wait = [sys.executable, "-c", "import subprocess, sys; subprocess.run([sys.executable, '-c', 'import time; time.sleep(60)'])"]
        fail = [sys.executable, "-c", "import sys, time; time.sleep(1); sys.exit('broken rock')"]
        with self.assertRaisesRegex(build_landscape.BuildError, "broken rock"):
            run.together([lambda: run(wait, c.ROOT), lambda: run(fail, c.ROOT)], 2)
        self.assertLess(time.perf_counter() - start, 30)
        with self.assertRaisesRegex(build_landscape.BuildError, "stopped"):
            run(fail, c.ROOT)


class Review(unittest.TestCase):
    @staticmethod
    def package(folder, commit, sha="a", eye=1):
        """A package of one scene and one asset, as far as a review reads it."""
        def write(name, revision, value):
            (folder / name / revision).mkdir(parents=True)
            (folder / name / revision / "descriptor.json").write_text(json.dumps({**value, "revision": revision, "producer": {"commit": commit}}))
        write("LAND", f"r-{commit}", {"files": [{"path": "a.png", "role": "map", "sha256": sha}, {"path": "a.json", "role": "metadata", "sha256": commit}]})
        write("SCENE", f"r-{commit}", {"sceneId": "SCENE", "dependencies": [{"assetId": "LAND", "revision": f"r-{commit}"}],
                                       "instances": [{"id": "x", "node": "n", "revision": f"r-{commit}"}],
                                       "cameras": [{"id": "near", "position": [eye, 0, 0]}], "lightingProfiles": [{"id": "day"}]})
        (folder / "af-package.json").write_text(json.dumps({"scene": {"assetId": "SCENE", "revision": f"r-{commit}"}}))
        return review_landscape.contents(folder)

    def test_only_what_shows_makes_another_landscape(self):
        with tempfile.TemporaryDirectory() as name:
            looks = [self.package(Path(name) / str(i), *a)[1] for i, a in enumerate([("1",), ("2",), ("2", "b"), ("2", "a", 5)])]
        self.assertEqual(looks[0], looks[1])                    # another commit, the same files
        self.assertNotEqual(looks[0], looks[2])
        self.assertEqual(looks[0], looks[3])                    # a camera belongs to its own picture

    def test_unknown_and_double_cases_are_refused(self):
        scene = {"cameras": [{"id": "near"}], "lightingProfiles": [{"id": "day"}]}
        self.assertEqual([c[0] for c in review_landscape.plan(scene, "near:day")], ["near:day"])
        for text in ("", "near", "near:night", "near:day,near:day"):
            with self.subTest(text), self.assertRaises(build_landscape.BuildError):
                review_landscape.plan(scene, text)

    def test_default_cases_exist(self):
        for scene, text in review_landscape.CASES.items():
            layout = json.loads((c.ROOT / "scenes" / f"{scene}.layout.json").read_text(encoding="utf-8"))
            review_landscape.plan({"cameras": layout["cameras"], "lightingProfiles": layout["lighting"]["profiles"]}, text)


class Interpreter(unittest.TestCase):
    """Only Blender 4.5.14's own files count. Matching version numbers are not enough."""

    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.python = Path(scratch.name).resolve() / "4.5" / "python"
        self.executable, self.numpy = self.python / "bin" / "python3.11", self.python / build_landscape.CANONICAL_NUMPY
        self.core = self.numpy / build_landscape.NUMPY_CORE
        for path in (self.executable, self.core):
            path.parent.mkdir(parents=True)
            path.write_bytes(b"another build of the same version")

    def differences(self, executable=None, numpy=None):
        return build_landscape.interpreter_differences(executable or self.executable, numpy or self.numpy)

    def test_other_files_at_the_right_place(self):
        self.assertEqual(len(self.differences()), 2)

    def test_other_places(self):
        plain = self.python / "bin" / "python3"
        plain.write_bytes(b"")
        self.assertIn("is not at 4.5/python/bin/python3.11", self.differences(executable=plain)[0])
        self.assertIn("NumPy is loaded from", self.differences(numpy=self.python)[0])
        self.assertIn("NumPy is loaded from None", build_landscape.interpreter_differences(self.executable, None)[0])

    def test_this_interpreter(self):
        path = Path(sys.executable).resolve()
        bundled = path.parts[-4:] == build_landscape.CANONICAL_PATH and "blender-4.5.14-linux-x64" in path.parts
        self.assertEqual(build_landscape.current_interpreter_differences() == [], bundled)


class Layout(unittest.TestCase):
    def test_photographic_lights_are_authored_and_bounded(self):
        valid = canonical.read_json(c.ROOT / "scenes" / "AF-LANDSCAPE-006.layout.json")
        check_layout(valid)
        placed = valid["structures"]["placements"]
        light = next(item for item in placed if item.get("photographicLights"))["photographicLights"][0]
        self.assertEqual(sum(len(item.get("photographicLights", [])) for item in placed), 6)
        for changes in ({"rangeMetres": 0}, {"halfAngleDegrees": 90}, {"target": light["position"]}):
            broken = copy.deepcopy(valid)
            next(item for item in broken["structures"]["placements"] if item.get("photographicLights"))["photographicLights"][0].update(changes)
            with self.assertRaises(ContractError):
                check_layout(broken)
        broken = copy.deepcopy(valid)
        entry = next(item for item in broken["structures"]["placements"] if item.get("photographicLights"))
        entry["photographicLights"].append(copy.deepcopy(entry["photographicLights"][0]))
        with self.assertRaises(ContractError):
            check_layout(broken)

    def test_invalid_layouts_are_refused(self):
        def edit(path, value):
            def change(layout):
                *parents, last = path
                for key in parents:
                    layout = layout[key]
                if value is None:
                    del layout[last]
                else:
                    layout[last] = value
            return change
        cases = {
            "unknown field 'extra'": edit(["extra"], 1),
            "unknown field 'roll'": edit(["cameras", 0, "roll"], 1),
            "unknown field 'bloom'": edit(["lighting", "profiles", 0, "sky", "parameters", "bloom"], 1),
            "unknown field 'collision'": edit(["floes", "explicit", 0, "collision"], True),
            "missing required fields": edit(["origin"], None),
            r"schemaVersion: must be 1": edit(["schemaVersion"], 2),
            "missing \\['fjord-": edit(["cameras", 0], None),
            "unexpected \\['fjord-extra'\\]": edit(["cameras", 0, "id"], "fjord-extra"),
            "at least 1 m above the water": edit(["cameras", 1, "position", 1], 0.2),
            "outside the extent": edit(["cameras", 1, "position", 0], 9000),
            "near must be less than far": edit(["cameras", 1, "near"], 20000),
            "unknown LOD policy": edit(["tileSets", 0, "lodPolicy"], "none"),
            "must increase strictly": edit(["lodPolicies", 0, "minSwitchDistancesMetres"], [500, 500]),
            "missing \\['golden-hour'\\]": edit(["lighting", "profiles", 2], None),
            "is not one of": edit(["lighting", "profiles", 0, "sky", "recipe"], "hdri"),
            "must be 'untested'": edit(["adapters", 0, "status"], "compatible"),
            "is less than -90": edit(["lighting", "profiles", 0, "sunElevationDegrees"], -91),
        }
        valid = canonical.read_json(LAYOUT)
        check_layout(valid)
        for pattern, change in cases.items():
            layout = copy.deepcopy(valid)
            change(layout)
            with self.subTest(pattern), self.assertRaisesRegex(ContractError, pattern):
                check_layout(layout)
        layout = copy.deepcopy(valid)
        layout["cameras"][1]["id"] = layout["cameras"][0]["id"]
        with self.assertRaises(ContractError):
            check_layout(layout)


class Collections(unittest.TestCase):
    """Sites of a layout that the members of a collection of YAML definitions fill."""
    def layout(self, **changes):
        layout = copy.deepcopy(canonical.read_json(c.ROOT / "scenes" / "AF-LANDSCAPE-002.layout.json"))
        del layout["structures"]["onlyPlaced"]
        layout["structures"]["collections"] = [{"id": "row", "collection": "station-row", "seed": 1, "y": "ground", "fill": "ground_house",
                                                "sites": [{"x": 10 * i, "z": 5, "yawDegrees": 90} for i in range(30)], **changes}]
        return layout

    def read(self, layout):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "x.layout.json"
            path.write_text(json.dumps(layout), encoding="utf-8")
            return read_layout(path)

    def test_members_are_dealt_out(self):
        structures = self.read(self.layout())["structures"]
        made = structures["placements"][-30:]
        self.assertNotIn("collections", structures)
        self.assertEqual(made[1] | {"part": ""}, {"id": "row-02", "assetId": "AF-STATION-002", "part": "", "x": 10, "z": 5, "yawDegrees": 90, "y": "ground", "fill": "ground_house"})
        names = [item["part"] for item in made]
        self.assertEqual(len(set(names[:11])), 11)                  # every member once before any comes back
        self.assertTrue(all(a != b for a, b in zip(names, names[1:])))
        self.assertEqual(made, self.read(self.layout())["structures"]["placements"][-30:])
        self.assertNotEqual(names, [item["part"] for item in self.read(self.layout(seed=2))["structures"]["placements"][-30:]])

    def test_refusals(self):
        for pattern, changes in (("there is no collection 'castle'", {"collection": "castle"}), ("unknown field 'part'", {"part": "x"}), ("missing required", {"sites": [{"x": 1}]})):
            with self.subTest(pattern), self.assertRaisesRegex(ContractError, pattern):
                self.read(self.layout(**changes))


class Structures(unittest.TestCase):
    """Objects on the review islet: two land parts and one that shares a level, with rock fill under one of them."""
    items = {"AF-ROCK-001": "boulder_large_a", "AF-ICEFORM-001": "ice_arch", "AF-PLANT-001": "birch_a", "AF-PROP-002": "crate_planks",
             "AF-COURSE-001": "gate_start", "AF-RUIN-001": "bridge_rope_6", "AF-STATION-001": "module_red", "AF-SEAICE-002": "pressure_ridge_a", "AF-ROAD-001": "parapet_6"}

    @classmethod
    def setUpClass(cls):
        from af_producer.structures import build as structures, textures
        scratch = tempfile.TemporaryDirectory()
        cls.addClassCleanup(scratch.cleanup)
        cls.root = Path(scratch.name)
        cls.built, cls.materials, cls.surfaces = (cls.root / name for name in ("built", "materials", "surfaces"))
        structures.build("fixture", out=str(cls.built), assets=(c.HOUSES, c.PROPS, c.SHIPS, *c.ITEMS, c.YARD),
                         parts=["hut", "container_red", "fishing_boat", "ground_yard", *cls.items.values()])
        materials.write_library(cls.materials, "fixture")
        textures.write_library(cls.surfaces, "fixture")
        base = read_layout(LAYOUT)
        cls.layout = {key: base[key] for key in ("schemaVersion", "kind", "extent", "lighting", "adapters", "limitations")} | {
            "sceneId": "AF-LANDSCAPE-003", "title": "Test", "origin": "Islet",
            "lodPolicies": [{"id": "all", "maxErrorPixels": 2, "referenceHeightPixels": 1080, "referenceVerticalFovDegrees": 50,
                             "minSwitchDistancesMetres": [60, 250]}],
            "tileSets": [{"assetId": c.YARD, "idPrefix": "ground", "lodPolicy": "all"}],
            "structures": {"lodPolicy": "all", "maxGroundRangeMetres": 1, "placements": [
                {"id": "hut", "assetId": c.HOUSES, "part": "hut", "x": 10, "y": "ground", "z": 5, "yawDegrees": 90, "fill": "ground_yard"},
                {"id": "box", "assetId": c.PROPS, "part": "container_red", "x": 20, "y": "beside", "beside": "hut", "lift": 0.02, "z": 5, "yawDegrees": 0}]},
            "cameras": [{"id": "view", "purpose": "Test", "position": [0, 8, 30], "target": [10, 3, 5], "verticalFovDegrees": 40, "near": 0.2, "far": 9000}],
            "clearanceAnchors": [{"id": "yard", "terrainAnchor": "yard", "radiusMetres": 1}],
        }

    def compose(self, layout, **changes):
        with tempfile.TemporaryDirectory() as store:
            return c.compose(layout, **{"built": self.built, "materials": self.materials, "surfaces": self.surfaces, "commit": COMMIT,
                                        "store": Path(store), "profile": "fixture", **changes})

    def changed(self, index=0, **values):
        layout = copy.deepcopy(self.layout)
        layout["structures"]["placements"][index].update(values)
        return layout

    def test_heights_fill_and_dependencies(self):
        check_layout(self.layout)
        result = self.compose(self.layout)
        scene = result["AF-LANDSCAPE-003"]
        at = {item["id"]: item["matrix"] for item in scene["instances"]}
        self.assertEqual(at["hut"], at["hut-fill"])
        self.assertAlmostEqual(at["hut"][13], 2.5, delta=0.3)  # the yard's level
        self.assertAlmostEqual(at["box"][13] - at["hut"][13], 0.02)
        self.assertEqual([round(at["hut"][i], 6) for i in (0, 2, 8, 10)], [0, -1, 1, 0])
        needs = {name: [item["assetId"] for item in result[name]["dependencies"]] for name in (c.HOUSES, c.PROPS, c.YARD)}
        self.assertEqual(needs, {c.HOUSES: [c.SURFACES], c.PROPS: [c.MATERIAL, c.SURFACES], c.YARD: [c.MATERIAL]})
        report = clearance.check_clearance(scene, self.layout, self.built)
        self.assertGreater(report["cameras"]["view"]["aboveGroundMetres"], 1.5)

    def test_ships_must_float(self):
        for z, aground in ((5, True), (2000, False)):
            layout = self.changed(1, assetId=c.SHIPS, part="fishing_boat", y=0, z=z)
            for key in ("beside", "lift"):
                del layout["structures"]["placements"][1][key]
            scene = self.compose(layout)["AF-LANDSCAPE-003"]
            if aground:
                with self.assertRaisesRegex(ContractError, "box: the ground under it reaches"):
                    clearance.check_clearance(scene, layout, self.built)
            else:
                clearance.check_clearance(scene, layout, self.built)

    def test_land_parts_need_support(self):
        def problems(layout, index=0, height=0.0):
            scene = self.compose(layout)["AF-LANDSCAPE-003"]
            item = next(i for i in scene["instances"] if i["id"] == layout["structures"]["placements"][index]["id"])
            item["matrix"][13] += height
            try:
                clearance.check_clearance(scene, layout, self.built)
            except ContractError as error:
                return str(error)
            return ""
        flush = self.changed(1, lift=0)
        self.assertEqual(problems(flush), "")
        self.assertRegex(problems(self.changed(1, lift=2)), "box: hangs")
        self.assertRegex(problems(flush, 1, -1.5), "box: the ground rises")
        self.assertRegex(problems(self.changed(1, lift=0, z=2000)), "box: hangs inf")

    def test_items_of_every_theme_stand_in_a_scene(self):
        layout = copy.deepcopy(self.layout)
        layout["structures"]["placements"] += [{"id": part.replace("_", "-"), "assetId": asset, "part": part, "x": -30 + 9 * i, "y": "ground", "z": -12, "yawDegrees": 0}
                                               for i, (asset, part) in enumerate(self.items.items())]
        check_layout(layout)
        result = self.compose(layout)
        self.assertEqual(set(self.items), set(c.ITEMS)); self.assertLessEqual(set(c.ITEMS), set(result))
        clearance.check_clearance(result["AF-LANDSCAPE-003"], layout, self.built)

    def test_a_bridge_needs_ground_at_its_ends_only(self):
        quad = lambda z0, z1, y: [[[-9, y, z0], [-9, y, z1], [9, y, z1]], [[-9, y, z0], [9, y, z1], [9, y, z0]]]
        land = clearance.Surface(np.array(quad(-9, -2, 0) + quad(-2, 2, -6) + quad(2, 9, 0), float))
        local = np.array([(x, y, z) for x in (-1, 1) for y, z in ((0, -3), (-0.4, 0), (0, 3))], float)
        item = {"id": "over", "part": "bridge_rope_6", "local": local, "world": local, "snow": np.zeros(len(local), bool), "matrix": np.eye(4)}
        self.assertEqual(clearance._unsupported(item, land, None), [])
        self.assertRegex(clearance._unsupported(item | {"part": "jetty"}, land, None)[0], "over: hangs")
        self.assertEqual(clearance._unsupported(item | {"world": local - (0, 2, 0)}, land, None, sinks=True), [])
        away = local + (0, 0, 4)
        self.assertRegex(clearance._unsupported(item | {"world": away}, land, None)[0], "over: hangs")

    def test_channel_is_kept_clear(self):
        item = {"id": "ship", "world": np.array([[40.0, 0, -500], [50.0, 0, -520]])}
        table = [[0, 0], [20, -1000]]
        self.assertRegex(clearance._in_channel(item, table, 85.0)[0], "ship: reaches 55.0 m into the clear channel")
        self.assertEqual(clearance._in_channel(item, table, 25.0), [])

    def test_a_limited_asset_holds_what_is_placed(self):
        layout = copy.deepcopy(self.layout); layout["structures"]["onlyPlaced"] = [c.PROPS]; check_layout(layout)
        result = self.compose(layout); made = result[c.PROPS]; whole = self.compose(self.layout)
        self.assertEqual(made["build"]["configuration"]["parts"], ["container_red", "ground_yard"])       # the rock fill counts
        self.assertIn(c.ONLY_PLACED, made["limitations"]); self.assertNotEqual(made["revision"], whole[c.PROPS]["revision"])
        self.assertEqual(result[c.HOUSES]["revision"], whole[c.HOUSES]["revision"])
        del layout["structures"]["placements"][0]["fill"]
        with self.assertRaisesRegex(ContractError, "does not hold exactly the parts"):
            self.compose(layout)
        layout["structures"]["onlyPlaced"] = [c.SHIPS]
        with self.assertRaisesRegex(ContractError, "places nothing of AF-SHIP-001"):
            check_layout(layout)

    def test_refusals(self):
        steep = self.changed(x=88)
        for pattern, layout, changes in (
            ("was not built", self.changed(part="church"), {}), ("ground under it varies", steep, {}),
            ("beside must name an earlier", self.changed(1, beside="later"), {}), ("lift is only for", self.changed(1, y=3), {}),
            ("needs a ground height", self.changed(y=2.5), {}), ("fill nothing needs", self.changed(fill="nothing"), {}),
            ("only parts of AF-SEAICE-002", self.changed(y="floe"), {}),
            ("there is no floe", self.changed(1, assetId=c.RIDGES, part="pressure_ridge_a", y="floe"), {}),
            ("unknown structure assets", self.changed(assetId=c.SEAICE), {}), ("structures need the output", self.layout, {"surfaces": None}),
        ):
            with self.subTest(pattern), self.assertRaisesRegex(ContractError, pattern):
                self.compose(layout, **changes)
        doubled = self.changed(1, id="hut")
        with self.assertRaises(ContractError):
            check_layout(doubled)

    def test_distance_is_that_of_the_nearest_triangle(self):
        """Only triangles that could be the nearest are worked out, and that changes nothing."""
        random = np.random.default_rng(7)
        for spread in (0.05, 1, 30):
            triangles, point = random.normal(0, 40, (200, 1, 3)) + random.normal(0, spread, (200, 3, 3)), random.normal(0, 40, 3)
            one_by_one = min(clearance.Surface(triangle[None]).distance(point, 50.0) for triangle in triangles)
            self.assertAlmostEqual(clearance.Surface(triangles).distance(point, 50.0), one_by_one, places=12)


class Commands(unittest.TestCase):
    def test_exit_codes(self):
        def run(*arguments):
            return subprocess.run([sys.executable, "-B", *arguments], cwd=c.ROOT / "scenes", capture_output=True, text=True)
        self.assertEqual(run("-m", "af_scenes", "validate", LAYOUT.name).returncode, 0)
        inside = run("-m", "af_scenes", "compose", "--layout", LAYOUT.name, "--built", "x", "--materials", "x",
                     "--commit", COMMIT, "--store", "store")
        self.assertEqual(inside.returncode, 1)
        self.assertIn("outside the repository", inside.stderr)
        self.assertEqual(run("build_landscape.py", "--out", "out").returncode, 1)
        self.assertEqual(run("-m", "af_scenes", "compose").returncode, 2)


if __name__ == "__main__":
    unittest.main()
