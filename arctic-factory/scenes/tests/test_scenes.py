"""AF-COMP tests on the fixture profile. Run from scenes/: python -m unittest discover -t . -s tests"""

import copy
import json
import math
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import af_scenes  # noqa: F401  puts contracts/ on the path
from af_contracts import canonical, closure, descriptor as contract
from af_contracts.errors import ContractError
from af_contracts.receipts import load_source_receipts
from af_contracts.stages import resolve
from af_scenes import clearance, compose as c
from af_scenes.layout import check_layout, read_layout

sys.path.insert(0, str(c.ROOT / "producer"))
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

    def test_every_tile_and_the_eight_cameras_are_present(self):
        self.assertEqual({camera["id"] for camera in self.scene["cameras"]}, contract.REFERENCE_CAMERAS[SCENE])
        nodes = {instance["node"] for instance in self.scene["instances"]}
        for asset_id in (c.TERRAIN, c.GLACIER):
            self.assertLessEqual({f"{asset_id}/{part['part']}" for part in self.result[asset_id]["geometry"]["parts"]}, nodes)
        ids = {instance["id"] for instance in self.scene["instances"]}
        self.assertLessEqual({floe["id"] for floe in self.layout["floes"]["explicit"]}, ids)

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
                              (self.materials / "af-rock" / "orm.png", "differs from materials.json")):
            original = path.read_bytes()
            path.write_bytes(original[:-1] + bytes([original[-1] ^ 1]))
            try:
                self.refused(pattern)
            finally:
                path.write_bytes(original)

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
        self.assertEqual(len(report["cameras"]), 8)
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


class Layout(unittest.TestCase):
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
            "is less than 0": edit(["lighting", "profiles", 0, "sunElevationDegrees"], -3),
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
