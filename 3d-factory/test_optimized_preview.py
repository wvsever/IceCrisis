"""Actual canonical validator and isolated committed synthetic GLBs; no production artwork."""
import copy
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.append(str(Path(__file__).resolve().parent / "release"))  # dormant release code
import runtime_preview as p
import optimized_preview as o
from test_integrated_lifecycle import LocalGitAPI, fixture, HERE, SPECS


def wide_fixture(asset, deps=()):
    _, files = fixture(asset, deps)
    # Deliberately wide indices and unused padding, not representative art.
    data = subprocess.check_output(["node", "-e", """
const {fixture}=require('./synthetic_model_fixture.cjs');
const {parseGlb}=require('./validate.cjs');
const {encode}=require('./optimize_glb.cjs');
const {json,bin}=parseGlb(fixture());
const wide=Buffer.alloc(4096);
bin.copy(wide,0,0,128);
for(let i=0;i<12;i++)wide.writeUInt32LE(bin.readUInt16LE(128+i*2),128+i*4);
json.accessors[3].componentType=5125;
json.bufferViews[3].byteLength=48;
json.buffers[0].byteLength=wide.length;
process.stdout.write(encode(json,wide));
"""], cwd=HERE)
    return replace_runtime(files, data)


def replace_runtime(files, data):
    m = json.loads(files["candidate.json"])
    m["runtime"]["sha256"] = p.sha(data)
    m["revision"] = subprocess.check_output(["node", "-e",
        "const fs=require('fs');process.stdout.write(require('./validate.cjs').revision(JSON.parse(fs.readFileSync(0,'utf8'))));"],
        cwd=HERE, input=json.dumps(m).encode()).decode()
    files["candidate.json"] = json.dumps(m).encode()
    files["model.glb"] = data
    return m["revision"], files


class OptimizedPreviewTests(unittest.TestCase):
    def test_identical_timeline_profile_committed_package(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "repo"
            root.mkdir()
            api = LocalGitAPI(root)
            _, files = fixture("ice-floe-a")
            glb = subprocess.check_output(["node", "-e",
                "process.stdout.write(require('./synthetic_timeline_fixture.cjs').timelineFixture());"], cwd=HERE)
            revision, files = replace_runtime(files, glb)
            folder = root / p.PREFIX / SPECS["ice-floe-a"]["category"] / "ice-floe-a" / revision
            folder.mkdir(parents=True)
            for name, data in files.items():
                (folder / name).write_bytes(data)
            api.git("add", ".")
            api.git("commit", "-m", "Synthetic TIMELINE animation fixture")
            head = api.main()
            source = lambda: p.GitSource(head, root)
            profile = "core-glb-identical-animation-timelines-v1"
            selection = {"ice-floe-a": revision}
            path = Path(tmp) / "timeline.zip"
            metrics = o.write_comparison(path, source(), selection, profile)
            rebuilt = o.verify_rebuild(path, metrics["manifestSHA256"], source())
            self.assertEqual(rebuilt["optimizationProfile"], profile)
            self.assertGreater(metrics["canonicalRuntimeBytes"], metrics["optimizedRuntimeBytes"])
            self.assertEqual(rebuilt["assets"][0]["runtime"][0]["derivative"]["identity"]["sourceRuntimeSHA256"], p.sha(glb))
            again = Path(tmp) / "again.zip"
            o.write_comparison(again, source(), selection, profile)
            self.assertEqual(path.read_bytes(), again.read_bytes())
            self.assertEqual((folder / "model.glb").read_bytes(), glb)
            selected = Path(tmp) / "selected.zip"
            choice = o.select_smallest(selected, source(), selection, list(p.PROFILES))
            self.assertEqual(len(choice["candidates"]), len(p.PROFILES)+1)
            self.assertEqual(choice["selectedProfile"], profile)
            self.assertEqual(choice["selectedArchiveBytes"], min(x["archiveBytes"] for x in choice["candidates"]))
            o.verify_rebuild(selected, choice["manifestSHA256"], source())
            print("SYNTHETIC_TIMELINE_PACKAGE_EVIDENCE " + json.dumps(metrics, sort_keys=True))
            print("SYNTHETIC_TIMELINE_SELECTION_EVIDENCE " + json.dumps(choice, sort_keys=True))

    def test_disjoint_consolidation_profile_committed_package(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "repo"
            root.mkdir()
            api = LocalGitAPI(root)
            _, files = fixture("ice-floe-a")
            glb = subprocess.check_output(["node", "-e",
                "process.stdout.write(require('./synthetic_disjoint_fixture.cjs').disjointFixture());"], cwd=HERE)
            revision, files = replace_runtime(files, glb)
            folder = root / p.PREFIX / SPECS["ice-floe-a"]["category"] / "ice-floe-a" / revision
            folder.mkdir(parents=True)
            for name, data in files.items():
                (folder / name).write_bytes(data)
            api.git("add", ".")
            api.git("commit", "-m", "Synthetic DISJOINT animation fixture")
            head = api.main()
            source = lambda: p.GitSource(head, root)
            profile = "core-glb-disjoint-primitive-consolidation-v1"
            selection = {"ice-floe-a": revision}
            path = Path(tmp) / "disjoint.zip"
            metrics = o.write_comparison(path, source(), selection, profile)
            rebuilt = o.verify_rebuild(path, metrics["manifestSHA256"], source())
            self.assertEqual(rebuilt["optimizationProfile"], profile)
            self.assertGreater(metrics["canonicalRuntimeBytes"], metrics["optimizedRuntimeBytes"])
            self.assertEqual(rebuilt["assets"][0]["runtime"][0]["derivative"]["identity"]["sourceRuntimeSHA256"], p.sha(glb))
            again = Path(tmp) / "again.zip"
            o.write_comparison(again, source(), selection, profile)
            self.assertEqual(path.read_bytes(), again.read_bytes())
            self.assertEqual((folder / "model.glb").read_bytes(), glb)
            selected = Path(tmp) / "selected.zip"
            choice = o.select_smallest(selected, source(), selection, list(p.PROFILES))
            self.assertEqual(len(choice["candidates"]), len(p.PROFILES)+1)
            self.assertEqual(choice["selectedProfile"], profile)
            self.assertEqual(choice["selectedArchiveBytes"], min(x["archiveBytes"] for x in choice["candidates"]))
            o.verify_rebuild(selected, choice["manifestSHA256"], source())
            print("SYNTHETIC_DISJOINT_PACKAGE_EVIDENCE " + json.dumps(metrics, sort_keys=True))
            print("SYNTHETIC_DISJOINT_SELECTION_EVIDENCE " + json.dumps(choice, sort_keys=True))

    def test_primitive_consolidation_profile_committed_package(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "repo"
            root.mkdir()
            api = LocalGitAPI(root)
            _, files = fixture("ice-floe-a")
            glb = subprocess.check_output(["node", "-e",
                "process.stdout.write(require('./synthetic_primitive_fixture.cjs').primitiveFixture());"], cwd=HERE)
            revision, files = replace_runtime(files, glb)
            folder = root / p.PREFIX / SPECS["ice-floe-a"]["category"] / "ice-floe-a" / revision
            folder.mkdir(parents=True)
            for name, data in files.items():
                (folder / name).write_bytes(data)
            api.git("add", ".")
            api.git("commit", "-m", "Synthetic PRIMITIVE animation fixture")
            head = api.main()
            source = lambda: p.GitSource(head, root)
            profile = "core-glb-contiguous-shared-primitive-consolidation-v1"
            selection = {"ice-floe-a": revision}
            path = Path(tmp) / "primitive.zip"
            metrics = o.write_comparison(path, source(), selection, profile)
            rebuilt = o.verify_rebuild(path, metrics["manifestSHA256"], source())
            self.assertEqual(rebuilt["optimizationProfile"], profile)
            self.assertGreater(metrics["canonicalRuntimeBytes"], metrics["optimizedRuntimeBytes"])
            self.assertEqual(rebuilt["assets"][0]["runtime"][0]["derivative"]["identity"]["sourceRuntimeSHA256"], p.sha(glb))
            again = Path(tmp) / "again.zip"
            o.write_comparison(again, source(), selection, profile)
            self.assertEqual(path.read_bytes(), again.read_bytes())
            self.assertEqual((folder / "model.glb").read_bytes(), glb)
            selected = Path(tmp) / "selected.zip"
            choice = o.select_smallest(selected, source(), selection, list(p.PROFILES))
            self.assertEqual(len(choice["candidates"]), len(p.PROFILES)+1)
            self.assertEqual(choice["selectedProfile"], profile)
            self.assertEqual(choice["selectedArchiveBytes"], min(x["archiveBytes"] for x in choice["candidates"]))
            o.verify_rebuild(selected, choice["manifestSHA256"], source())
            print("SYNTHETIC_PRIMITIVE_PACKAGE_EVIDENCE " + json.dumps(metrics, sort_keys=True))
            print("SYNTHETIC_PRIMITIVE_SELECTION_EVIDENCE " + json.dumps(choice, sort_keys=True))

    def test_combined_lossless_profile_committed_package(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "repo"
            root.mkdir()
            api = LocalGitAPI(root)
            _, files = fixture("ice-floe-a")
            glb = subprocess.check_output(["node", "-e",
                "process.stdout.write(require('./synthetic_combined_fixture.cjs').combinedFixture());"], cwd=HERE)
            revision, files = replace_runtime(files, glb)
            folder = root / p.PREFIX / SPECS["ice-floe-a"]["category"] / "ice-floe-a" / revision
            folder.mkdir(parents=True)
            for name, data in files.items():
                (folder / name).write_bytes(data)
            api.git("add", ".")
            api.git("commit", "-m", "Synthetic COMBINED animation fixture")
            head = api.main()
            source = lambda: p.GitSource(head, root)
            profile = "core-glb-combined-lossless-v1"
            selection = {"ice-floe-a": revision}
            path = Path(tmp) / "combined.zip"
            metrics = o.write_comparison(path, source(), selection, profile)
            rebuilt = o.verify_rebuild(path, metrics["manifestSHA256"], source())
            self.assertEqual(rebuilt["optimizationProfile"], profile)
            self.assertGreater(metrics["canonicalRuntimeBytes"], metrics["optimizedRuntimeBytes"])
            self.assertEqual(rebuilt["assets"][0]["runtime"][0]["derivative"]["identity"]["sourceRuntimeSHA256"], p.sha(glb))
            again = Path(tmp) / "again.zip"
            o.write_comparison(again, source(), selection, profile)
            self.assertEqual(path.read_bytes(), again.read_bytes())
            self.assertEqual((folder / "model.glb").read_bytes(), glb)
            selected = Path(tmp) / "selected.zip"
            choice = o.select_smallest(selected, source(), selection, list(p.PROFILES))
            self.assertEqual(len(choice["candidates"]), len(p.PROFILES)+1)
            self.assertEqual(choice["selectedProfile"], profile)
            self.assertEqual(choice["selectedArchiveBytes"], min(x["archiveBytes"] for x in choice["candidates"]))
            o.verify_rebuild(selected, choice["manifestSHA256"], source())
            print("SYNTHETIC_COMBINED_PACKAGE_EVIDENCE " + json.dumps(metrics, sort_keys=True))
            print("SYNTHETIC_COMBINED_SELECTION_EVIDENCE " + json.dumps(choice, sort_keys=True))

    def test_exact_quaternion_profile_committed_package(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "repo"
            root.mkdir()
            api = LocalGitAPI(root)
            _, files = fixture("ice-floe-a")
            glb = subprocess.check_output(["node", "-e",
                "process.stdout.write(require('./synthetic_quaternion_fixture.cjs').quaternionFixture());"], cwd=HERE)
            revision, files = replace_runtime(files, glb)
            folder = root / p.PREFIX / SPECS["ice-floe-a"]["category"] / "ice-floe-a" / revision
            folder.mkdir(parents=True)
            for name, data in files.items():
                (folder / name).write_bytes(data)
            api.git("add", ".")
            api.git("commit", "-m", "Synthetic QUATERNION animation fixture")
            head = api.main()
            source = lambda: p.GitSource(head, root)
            profile = "core-glb-exact-quaternion-plateaus-v1"
            selection = {"ice-floe-a": revision}
            path = Path(tmp) / "quaternion.zip"
            metrics = o.write_comparison(path, source(), selection, profile)
            rebuilt = o.verify_rebuild(path, metrics["manifestSHA256"], source())
            self.assertEqual(rebuilt["optimizationProfile"], profile)
            self.assertGreater(metrics["canonicalRuntimeBytes"], metrics["optimizedRuntimeBytes"])
            self.assertEqual(rebuilt["assets"][0]["runtime"][0]["derivative"]["identity"]["sourceRuntimeSHA256"], p.sha(glb))
            again = Path(tmp) / "again.zip"
            o.write_comparison(again, source(), selection, profile)
            self.assertEqual(path.read_bytes(), again.read_bytes())
            self.assertEqual((folder / "model.glb").read_bytes(), glb)
            selected = Path(tmp) / "selected.zip"
            choice = o.select_smallest(selected, source(), selection, list(p.PROFILES))
            self.assertEqual(len(choice["candidates"]), len(p.PROFILES)+1)
            self.assertIn(choice["selectedProfile"], (profile, "core-glb-combined-lossless-v1"))
            self.assertEqual(choice["selectedArchiveBytes"], min(x["archiveBytes"] for x in choice["candidates"]))
            o.verify_rebuild(selected, choice["manifestSHA256"], source())
            print("SYNTHETIC_QUATERNION_PACKAGE_EVIDENCE " + json.dumps(metrics, sort_keys=True))
            print("SYNTHETIC_QUATERNION_SELECTION_EVIDENCE " + json.dumps(choice, sort_keys=True))

    def test_exact_linear_profile_committed_package(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "repo"
            root.mkdir()
            api = LocalGitAPI(root)
            _, files = fixture("ice-floe-a")
            glb = subprocess.check_output(["node", "-e",
                "process.stdout.write(require('./synthetic_linear_fixture.cjs').linearFixture());"], cwd=HERE)
            revision, files = replace_runtime(files, glb)
            folder = root / p.PREFIX / SPECS["ice-floe-a"]["category"] / "ice-floe-a" / revision
            folder.mkdir(parents=True)
            for name, data in files.items():
                (folder / name).write_bytes(data)
            api.git("add", ".")
            api.git("commit", "-m", "Synthetic LINEAR animation fixture")
            head = api.main()
            source = lambda: p.GitSource(head, root)
            profile = "core-glb-exact-linear-trs-keys-v1"
            selection = {"ice-floe-a": revision}
            path = Path(tmp) / "linear.zip"
            metrics = o.write_comparison(path, source(), selection, profile)
            rebuilt = o.verify_rebuild(path, metrics["manifestSHA256"], source())
            self.assertEqual(rebuilt["optimizationProfile"], profile)
            self.assertGreater(metrics["canonicalRuntimeBytes"], metrics["optimizedRuntimeBytes"])
            self.assertEqual(rebuilt["assets"][0]["runtime"][0]["derivative"]["identity"]["sourceRuntimeSHA256"], p.sha(glb))
            again = Path(tmp) / "again.zip"
            o.write_comparison(again, source(), selection, profile)
            self.assertEqual(path.read_bytes(), again.read_bytes())
            self.assertEqual((folder / "model.glb").read_bytes(), glb)
            selected = Path(tmp) / "selected.zip"
            choice = o.select_smallest(selected, source(), selection, list(p.PROFILES))
            self.assertEqual(len(choice["candidates"]), len(p.PROFILES)+1)
            self.assertIn(choice["selectedProfile"], (profile, "core-glb-combined-lossless-v1"))
            self.assertEqual(choice["selectedArchiveBytes"], min(x["archiveBytes"] for x in choice["candidates"]))
            o.verify_rebuild(selected, choice["manifestSHA256"], source())
            print("SYNTHETIC_LINEAR_PACKAGE_EVIDENCE " + json.dumps(metrics, sort_keys=True))
            print("SYNTHETIC_LINEAR_SELECTION_EVIDENCE " + json.dumps(choice, sort_keys=True))

    def test_exact_step_profile_committed_package(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "repo"
            root.mkdir()
            api = LocalGitAPI(root)
            _, files = fixture("ice-floe-a")
            glb = subprocess.check_output(["node", "-e",
                "process.stdout.write(require('./synthetic_step_fixture.cjs').stepFixture());"], cwd=HERE)
            revision, files = replace_runtime(files, glb)
            folder = root / p.PREFIX / SPECS["ice-floe-a"]["category"] / "ice-floe-a" / revision
            folder.mkdir(parents=True)
            for name, data in files.items():
                (folder / name).write_bytes(data)
            api.git("add", ".")
            api.git("commit", "-m", "Synthetic STEP animation fixture")
            head = api.main()
            source = lambda: p.GitSource(head, root)
            profile = "core-glb-exact-step-keys-v1"
            selection = {"ice-floe-a": revision}
            path = Path(tmp) / "step.zip"
            metrics = o.write_comparison(path, source(), selection, profile)
            rebuilt = o.verify_rebuild(path, metrics["manifestSHA256"], source())
            self.assertEqual(rebuilt["optimizationProfile"], profile)
            self.assertGreater(metrics["canonicalRuntimeBytes"], metrics["optimizedRuntimeBytes"])
            self.assertEqual(rebuilt["assets"][0]["runtime"][0]["derivative"]["identity"]["sourceRuntimeSHA256"], p.sha(glb))
            again = Path(tmp) / "again.zip"
            o.write_comparison(again, source(), selection, profile)
            self.assertEqual(path.read_bytes(), again.read_bytes())
            self.assertEqual((folder / "model.glb").read_bytes(), glb)
            selected = Path(tmp) / "selected.zip"
            choice = o.select_smallest(selected, source(), selection, list(p.PROFILES))
            self.assertEqual(len(choice["candidates"]), len(p.PROFILES)+1)
            self.assertEqual(choice["selectedArchiveBytes"], min(x["archiveBytes"] for x in choice["candidates"]))
            self.assertIn(choice["selectedProfile"], (profile, "core-glb-combined-lossless-v1"))
            o.verify_rebuild(selected, choice["manifestSHA256"], source())
            print("SYNTHETIC_STEP_PACKAGE_EVIDENCE " + json.dumps(metrics, sort_keys=True))
            print("SYNTHETIC_STEP_SELECTION_EVIDENCE " + json.dumps(choice, sort_keys=True))

    def test_exact_vertex_profile_committed_package(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "repo"
            root.mkdir()
            api = LocalGitAPI(root)
            _, files = fixture("ice-floe-a")
            glb = subprocess.check_output(["node", "-e",
                "process.stdout.write(require('./synthetic_vertex_fixture.cjs').duplicateVertexFixture());"], cwd=HERE)
            revision, files = replace_runtime(files, glb)
            folder = root / p.PREFIX / SPECS["ice-floe-a"]["category"] / "ice-floe-a" / revision
            folder.mkdir(parents=True)
            for name, data in files.items():
                (folder / name).write_bytes(data)
            api.git("add", ".")
            api.git("commit", "-m", "Synthetic duplicate vertex fixture")
            head = api.main()
            source = lambda: p.GitSource(head, root)
            profile = "core-glb-exact-vertex-tuples-v1"
            selection = {"ice-floe-a": revision}
            path = Path(tmp) / "vertices.zip"
            metrics = o.write_comparison(path, source(), selection, profile)
            rebuilt = o.verify_rebuild(path, metrics["manifestSHA256"], source())
            self.assertEqual(rebuilt["optimizationProfile"], profile)
            self.assertGreater(metrics["canonicalRuntimeBytes"], metrics["optimizedRuntimeBytes"])
            self.assertEqual(rebuilt["assets"][0]["runtime"][0]["derivative"]["identity"]["sourceRuntimeSHA256"], p.sha(glb))
            again = Path(tmp) / "again.zip"
            o.write_comparison(again, source(), selection, profile)
            self.assertEqual(path.read_bytes(), again.read_bytes())
            self.assertEqual((folder / "model.glb").read_bytes(), glb)
            selected = Path(tmp) / "selected.zip"
            choice = o.select_smallest(selected, source(), selection, list(p.PROFILES))
            self.assertEqual(len(choice["candidates"]), len(p.PROFILES) + 1)
            self.assertEqual(choice["selectedArchiveBytes"], min(x["archiveBytes"] for x in choice["candidates"]))
            if choice["selectedVersion"] == 1:
                p.verify_rebuild(selected, choice["manifestSHA256"], source())
            else:
                o.verify_rebuild(selected, choice["manifestSHA256"], source())
            print("SYNTHETIC_VERTEX_PACKAGE_EVIDENCE " + json.dumps(metrics, sort_keys=True))
            print("SYNTHETIC_VERTEX_SELECTION_EVIDENCE " + json.dumps(choice, sort_keys=True))

    def test_exact_image_profile_committed_package(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "repo"
            root.mkdir()
            api = LocalGitAPI(root)
            _, files = fixture("ice-floe-a")
            glb = subprocess.check_output(["node", "-e",
                "process.stdout.write(require('./synthetic_image_fixture.cjs').duplicateImageFixture());"], cwd=HERE)
            revision, files = replace_runtime(files, glb)
            folder = root / p.PREFIX / SPECS["ice-floe-a"]["category"] / "ice-floe-a" / revision
            folder.mkdir(parents=True)
            for name, data in files.items():
                (folder / name).write_bytes(data)
            api.git("add", ".")
            api.git("commit", "-m", "Synthetic duplicate embedded image fixture")
            head = api.main()
            source = lambda: p.GitSource(head, root)
            profile = "core-glb-identical-image-views-v1"
            selection = {"ice-floe-a": revision}
            path = Path(tmp) / "images.zip"
            metrics = o.write_comparison(path, source(), selection, profile)
            rebuilt = o.verify_rebuild(path, metrics["manifestSHA256"], source())
            self.assertEqual(rebuilt["optimizationProfile"], profile)
            self.assertGreater(metrics["canonicalRuntimeBytes"], metrics["optimizedRuntimeBytes"])
            self.assertEqual(rebuilt["assets"][0]["runtime"][0]["derivative"]["identity"]["sourceRuntimeSHA256"], p.sha(glb))
            again = Path(tmp) / "again.zip"
            o.write_comparison(again, source(), selection, profile)
            self.assertEqual(path.read_bytes(), again.read_bytes())
            self.assertEqual((folder / "model.glb").read_bytes(), glb)
            print("SYNTHETIC_IMAGE_PACKAGE_EVIDENCE " + json.dumps(metrics, sort_keys=True))
            # The derivative is smaller, but its complete archive is larger.
            # The new selector must prefer the actual smaller canonical ZIP.
            self.assertLess(metrics["archiveBytesSaved"], 0)
            smallest = Path(tmp) / "smallest.zip"
            choice = o.select_smallest(smallest, source(), selection, [profile])
            self.assertEqual(choice["selectedProfile"], "canonical")
            self.assertEqual(choice["selectedVersion"], 1)
            self.assertEqual(choice["archiveBytesSaved"], 0)
            self.assertEqual(choice["selectedArchiveBytes"], smallest.stat().st_size)
            p.verify_rebuild(smallest, choice["manifestSHA256"], source())
            self.assertEqual(choice["candidates"][1]["archiveBytes"], path.stat().st_size)
            print("SYNTHETIC_PACKAGE_SELECTION_FALLBACK " + json.dumps(choice, sort_keys=True))

    def test_exact_committed_rebuild_and_measurement(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "repo"
            root.mkdir()
            api = LocalGitAPI(root)
            # Direct commits are isolated test fixtures, not publication authority.
            dependency, depfiles = fixture("snow")
            revision, files = wide_fixture("ice-floe-a", [("snow", dependency)])
            for asset, rev, data in (("snow", dependency, depfiles), ("ice-floe-a", revision, files)):
                folder = root / p.PREFIX / SPECS[asset]["category"] / asset / rev
                folder.mkdir(parents=True)
                for name, b in data.items():
                    (folder / name).write_bytes(b)
            api.git("add", ".")
            api.git("commit", "-m", "Synthetic dependency closure")
            head = api.main()
            def source():
                return p.GitSource(head, root)
            profile = "core-glb-u16-indices-v1"
            selected = {"ice-floe-a": revision}
            # The canonical package must also bind its declared graph and
            # metadata to exact Git source, not merely a trusted archive hash.
            canonical, canonical_objects = p.build(source(), selected)
            canonical_path = Path(tmp) / "canonical.zip"
            canonical_digest = p.write_package(canonical_path, canonical, canonical_objects)
            self.assertEqual(p.verify_rebuild(canonical_path, canonical_digest, source()), canonical)
            variants = []
            changed = copy.deepcopy(canonical)
            changed["assets"][0]["descriptorSHA256"] = "a"*64
            variants.append(("descriptor", changed))
            changed = copy.deepcopy(canonical)
            changed["assets"][0]["dependencies"] = []
            variants.append(("omitted-edge", changed))
            changed = copy.deepcopy(canonical)
            changed["inventorySHA256"] = "f"*64
            variants.append(("inventory", changed))
            changed = copy.deepcopy(canonical)
            changed["runtimeBytesAfterDedup"] += 1
            variants.append(("accounting", changed))
            for name, forged_manifest in variants:
                with self.subTest(canonical_forgery=name):
                    forged_path = Path(tmp) / ("canonical-" + name + ".zip")
                    forged_digest = p.write_package(forged_path, forged_manifest, canonical_objects)
                    self.assertEqual(p.verify_package(forged_path, forged_digest, head), forged_manifest)
                    with self.assertRaisesRegex(ValueError, "Committed canonical snapshot mismatch"):
                        p.verify_rebuild(forged_path, forged_digest, source())
            path = Path(tmp) / "optimized.zip"
            metrics = o.write_comparison(path, source(), selected, profile)
            report = o.verify_rebuild(path, metrics["manifestSHA256"], source())
            with self.assertRaisesRegex(ValueError, "Expected canonical preview"):
                p.verify_rebuild(path, metrics["manifestSHA256"], source())
            self.assertEqual(len(report["assets"]), 2)
            model, snow = report["assets"]
            self.assertEqual(model["revision"], revision)
            self.assertEqual(model["runtime"][0]["sourceRuntime"]["sha256"], p.sha(files["model.glb"]))
            self.assertEqual(snow["optimization"], "not-performed")
            self.assertGreater(metrics["canonicalRuntimeBytes"], metrics["optimizedRuntimeBytes"])
            self.assertEqual(metrics["archiveBytesSaved"], metrics["canonicalArchiveBytes"]-path.stat().st_size)
            again = Path(tmp) / "again.zip"
            o.write_comparison(again, source(), selected, profile)
            self.assertEqual(path.read_bytes(), again.read_bytes())
            self.assertEqual(api.main(), head)
            self.assertEqual((root/p.PREFIX/"environment"/"ice-floe-a"/revision/"model.glb").read_bytes(),
                             files["model.glb"])
            # A syntactically valid, self-consistent identity with an invented
            # master hash cannot survive exact committed-source regeneration.
            bad = copy.deepcopy(report)
            f = bad["assets"][0]["runtime"][0]
            f["derivative"]["identity"]["sourceMasterSHA256"] = "a"*64
            f["derivative"]["derivativeId"] = p.derivative_id(f["derivative"]["identity"])
            _, _, _, objects, _ = o.build_pair(source(), selected, profile)
            forged = Path(tmp)/"forged.zip"
            digest = p.write_package(forged, bad, objects)
            with self.assertRaisesRegex(ValueError, "Committed snapshot derivative"):
                o.verify_rebuild(forged, digest, source())
            bad["assets"][0]["runtime"][0]["derivative"]["derivativeId"] = "0"*64
            with self.assertRaisesRegex(ValueError, "Derivative identity mismatch"):
                p.write_package(Path(tmp)/"invalid.zip", bad, objects)
            with self.assertRaisesRegex(ValueError, "Unsupported optimization profile"):
                o.build_pair(source(), selected, "unknown")
            profiles = ["core-glb-u16-indices-v1", "core-glb-gap-repack-v1",
                        "core-glb-identical-image-views-v1"]
            smallest = Path(tmp) / "smallest.zip"
            choice = o.select_smallest(smallest, source(), selected, profiles)
            self.assertEqual(choice["selectedVersion"], 2)
            self.assertGreater(choice["archiveBytesSaved"], 0)
            self.assertEqual(choice["selectedArchiveBytes"], smallest.stat().st_size)
            self.assertEqual(choice["selectedArchiveBytes"], min(x["archiveBytes"] for x in choice["candidates"]))
            self.assertEqual(choice["selectedProfile"], min(
                (x for x in choice["candidates"] if x["version"] == 2),
                key=lambda x: (x["archiveBytes"], x["profile"]))["profile"])
            o.verify_rebuild(smallest, choice["manifestSHA256"], source())
            reverse = Path(tmp) / "smallest-reverse.zip"
            again_choice = o.select_smallest(reverse, source(), selected, profiles[::-1])
            self.assertEqual(choice["manifestSHA256"], again_choice["manifestSHA256"])
            self.assertEqual(smallest.read_bytes(), reverse.read_bytes())
            with self.assertRaisesRegex(ValueError, "overwrite"):
                o.select_smallest(smallest, source(), selected, profiles)
            invalid = Path(tmp) / "invalid-selection.zip"
            for bad_profiles in ([], [profile, profile], ["unknown"]):
                with self.assertRaisesRegex(ValueError, "unique allowlisted"):
                    o.select_smallest(invalid, source(), selected, bad_profiles)
            self.assertFalse(invalid.exists())
            # A failure after a successful first profile must not publish
            # a misleading partial comparison or leave an archive behind.
            real_build = o.build_pair
            def interrupted(src, selection, requested):
                if requested == sorted(profiles)[1]:
                    raise ValueError("injected profile failure")
                return real_build(src, selection, requested)
            with patch.object(o, "build_pair", side_effect=interrupted):
                with self.assertRaisesRegex(ValueError, "injected profile failure"):
                    o.select_smallest(invalid, source(), selected, profiles)
            self.assertFalse(invalid.exists())
            self.assertEqual(api.main(), head)
            print("SYNTHETIC_PACKAGE_SELECTION_BENEFIT " + json.dumps(choice, sort_keys=True))
            print("SYNTHETIC_OPTIMIZED_PACKAGE_EVIDENCE "+json.dumps(metrics, sort_keys=True))
            if os.environ.get("ARCTIC_OPTIMIZED_PREVIEW_REPORT"):
                Path(os.environ["ARCTIC_OPTIMIZED_PREVIEW_REPORT"]).write_text(json.dumps(
                    dict(metrics, evidenceType="synthetic-nonproduction", workflowHead=os.environ.get("HEAD_SHA")), indent=2)+"\n")


if __name__ == "__main__":
    unittest.main()
