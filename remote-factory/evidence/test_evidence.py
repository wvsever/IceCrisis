"""REF-only negative fixtures. No generated screenshot is evidence."""
import copy
import zipfile
import json
import unittest
from threading import Barrier, Lock
from unittest.mock import patch
from pathlib import Path
from tempfile import TemporaryDirectory

import evidence as e


class DiscoveryTests(unittest.TestCase):
    def setUp(self):
        self.head = "a" * 40
        self.run = dict(id=19, run_attempt=2, path=".github/workflows/" + e.WORKFLOW,
                        event="workflow_dispatch", head_branch="main", status="completed",
                        conclusion="success", head_sha="b" * 40,
                        repository=dict(id=1, full_name=e.REPO),
                        head_repository=dict(id=1, full_name=e.REPO))
        self.response = dict(requestId="rf-test", operation="visual.capture", requestSha256="f"*64, resolved=dict(gameCommit=self.head),
                             runs=[dict(workflow=e.WORKFLOW, runId=19, attempt=2)])
        self.run["display_title"] = "REF rf-test:" + "f"*32
        self.rows = [dict(id=i, name=f"vpt-{self.head}-comprehensive-{b}-{suffix}-2",
                          size_in_bytes=10, expired=False, expires_at="2099-01-01T00:00:00Z",
                          workflow_run=dict(id=19, head_sha="b"*40, repository_id=1,
                                            head_repository_id=1))
                     for i, ((b, _), suffix) in enumerate(e.LANES.items(), 1)]

    def discover(self):
        return e.discover(self.response, self.run, dict(total_count=len(self.rows), artifacts=self.rows))

    def reject(self, code):
        with self.assertRaises(e.EvidenceError) as ctx:
            self.discover()
        self.assertEqual(ctx.exception.code, code)

    def test_exact_four_lanes(self):
        self.assertEqual(len(self.discover()), 4)

    def test_missing(self):
        self.rows.pop()
        self.reject("ARTIFACT_MISSING")

    def test_duplicate(self):
        self.rows.append({**self.rows[0], "id": 99})
        self.reject("INVENTORY_INVALID")

    def test_expired(self):
        self.rows[0]["expired"] = True
        self.reject("ARTIFACT_EXPIRED")

    def test_expiry_clock(self):
        self.rows[0]["expires_at"] = "2000-01-01T00:00:00Z"
        self.reject("ARTIFACT_EXPIRED")

    def test_wrong_attempt(self):
        self.run["run_attempt"] = 3
        self.reject("RUN_MISMATCH")

    def test_wrong_correlation(self):
        self.run["display_title"] = "manual capture"
        self.reject("RUN_MISMATCH")

    def test_wrong_run(self):
        self.rows[0]["workflow_run"]["id"] = 20
        self.reject("RUN_MISMATCH")

    def test_corrupt_archive(self):
        with TemporaryDirectory() as t:
            p = Path(t) / "1.zip"
            p.write_bytes(b"not an archive")
            with self.assertRaises(e.EvidenceError) as ctx:
                e.read_lane(p, {**self.rows[0], "size_in_bytes": p.stat().st_size},
                            self.response["resolved"], "webgpu", "engine")
            self.assertEqual(ctx.exception.code, "ARTIFACT_CORRUPT")

    def test_missing_archive(self):
        with TemporaryDirectory() as t:
            with self.assertRaises(e.EvidenceError) as ctx:
                e.read_lane(Path(t) / "1.zip", self.rows[0], self.response["resolved"], "webgpu", "engine")
            self.assertEqual(ctx.exception.code, "ARTIFACT_MISSING")

    def test_duplicate_manifest_key(self):
        with self.assertRaises(e.EvidenceError):
            e.parse(b'{"id":1,"id":2}')


    def test_bad_zip_hash(self):
        with TemporaryDirectory() as t:
            p = Path(t) / "1.zip"
            p.write_bytes(b"not evidence")
            with self.assertRaises(e.EvidenceError) as ctx:
                e.read_lane(p, {**self.rows[0], "size_in_bytes": p.stat().st_size,
                               "digest": "sha256:" + "a"*64},
                            self.response["resolved"], "webgpu", "engine")
            self.assertEqual(ctx.exception.code, "ARTIFACT_CORRUPT")

    def test_duplicate_zip_member(self):
        with TemporaryDirectory() as t:
            p = Path(t) / "1.zip"
            with zipfile.ZipFile(p, "w") as z:
                z.writestr("a.json", "{}")
                z.writestr("a.json", "{}")
            with self.assertRaises(e.EvidenceError) as ctx:
                e.read_lane(p, {**self.rows[0], "size_in_bytes": p.stat().st_size},
                            self.response["resolved"], "webgpu", "engine")
            self.assertEqual(ctx.exception.code, "ARTIFACT_CORRUPT")


class LaneBindingTests(unittest.TestCase):
    """Mock the existing VPT verifier only to isolate REF-specific guards."""
    def setUp(self):
        self.resolved = dict(gameCommit="a"*40, selectionCommit="b"*40, revision="c"*64,
                             glbSha256="d"*64, levelsSha256="e"*64)
        self.model = dict(stage="DEV", selectionCommit="b"*40)
        self.files = [dict(path=e.MODEL+ext, sha256=self.resolved[key])
                      for ext, key in ((".glb", "glbSha256"), (".levels", "levelsSha256"))]
        self.receipt = dict(settings=dict(model=self.model), assets=dict(files=self.files),
                            runtimeAssets=dict(sessions=[dict(files=copy.deepcopy(self.files))]))
        self.data = b"inert fixture, not PNG evidence"
        rows = [dict(session=s, caseId=c, original=f"{s}/{c}.png",
                     captureReceipt=f"{s}/capture-run.json", actualBackend="webgpu",
                     sha256=e.sha(self.data), bytes=len(self.data))
                for s in ("first", "second") for c in ("engine-spawn", "engine-tick-2")]
        self.manifest = dict(workflowHead="f"*40, workflowRun=42, origin=dict(stage="DEV", head="a"*40, selectionCommit="b"*40,
                                         revision="c"*64, modelSha256="d"*64),
                             transportVerification=dict(catalogueSlice="adult-dev-initial"), cases=rows)
        self.originals = {r["original"]: self.data for r in rows}

    def run_lane(self):
        with TemporaryDirectory() as t:
            p = Path(t) / "1.zip"
            with zipfile.ZipFile(p, "w") as z:
                z.writestr("ci-build.sha256", "\n".join(
                    f"{f['sha256']}  dist/{f['path']}" for f in self.files))
                for s in ("first", "second"):
                    z.writestr(f"{s}/capture-run.json", json.dumps(self.receipt))
            artifact = dict(size_in_bytes=p.stat().st_size, workflow_run=dict(head_sha="f"*40, id=42))
            with patch.object(e, "read_bundle", return_value=(self.manifest, self.originals)) as reader:
                result = e.read_lane(p, artifact, self.resolved, "webgpu", "engine")
                reader.assert_called_once_with(p, artifact, "webgpu", "comprehensive", "engine",
                                               expected_checkout=self.resolved["gameCommit"],
                                               expected_selection=self.resolved)
                return result

    def reject(self, code):
        with self.assertRaises(e.EvidenceError) as ctx:
            self.run_lane()
        self.assertEqual(ctx.exception.code, code)

    def test_valid_ref_binding(self):
        self.assertEqual(len(self.run_lane()[1]), 4)

    def test_legacy_rejected(self):
        self.manifest["origin"]["stage"] = "legacy"
        self.reject("MODEL_MISMATCH")

    def test_wrong_model_revision(self):
        self.manifest["origin"]["revision"] = "f"*64
        self.reject("MODEL_MISMATCH")

    def test_wrong_levels_hash(self):
        self.receipt["runtimeAssets"]["sessions"][0]["files"][1]["sha256"] = "f"*64
        self.reject("MODEL_MISMATCH")

    def test_wrong_selection(self):
        self.model["selectionCommit"] = "f"*40
        self.reject("MODEL_MISMATCH")

    def test_wrong_backend(self):
        self.manifest["cases"][0]["actualBackend"] = "webgl2"
        self.reject("BACKEND_MISMATCH")

    def test_wrong_original_hash(self):
        self.manifest["cases"][0]["sha256"] = "f"*64
        self.reject("ARTIFACT_CORRUPT")

    def test_missing_original(self):
        self.originals.pop(next(iter(self.originals)))
        self.reject("CAPTURE_INVALID")

    def test_duplicate_case(self):
        self.manifest["cases"][0] = self.manifest["cases"][1]
        self.reject("CAPTURE_INVALID")

    def test_wrong_slice(self):
        self.manifest["transportVerification"]["catalogueSlice"] = "engine"
        self.reject("CAPTURE_INVALID")




class ProjectionIntegrationTests(unittest.TestCase):
    def test_ref05_and_ref07_use_identical_digest(self):
        # Exercise the actual REF-05 aggregator and compare it with the
        # shared summary of already verified lanes used by REF-07.
        import visual_capture_evidence as adapter
        from test_visual_capture_evidence import RESOLVED, RUN, HEAD, fixture, reader
        with patch.object(adapter, "read_bundle", side_effect=reader):
            expected, summary = adapter.verify_capture(RESOLVED, RUN, 42, 2, HEAD, fixture())
        lanes = {}
        for backend, suite, archive, artifact in reversed(fixture()):
            manifest, _ = reader(archive, artifact, backend, "comprehensive", suite,
                                 expected_checkout=RESOLVED["gameCommit"], expected_selection=RESOLVED)
            lanes[(backend, suite)] = manifest
        aggregate, actual = e.summarize_verified_lanes(RESOLVED, 42, 2, HEAD, lanes)
        self.assertEqual((aggregate, actual), (expected, summary))
        self.assertEqual(e.sha(e.canonical(aggregate)), actual["manifestSha256"])
        self.assertEqual(actual["verifiedCaseCount"], 14)

    def test_digest_changes_for_workflow_head(self):
        from test_visual_capture_evidence import RESOLVED, HEAD, fixture, reader
        lanes = {(backend, suite): reader(archive, artifact, backend, "comprehensive", suite,
                 expected_checkout=RESOLVED["gameCommit"], expected_selection=RESOLVED)[0]
                 for backend, suite, archive, artifact in fixture()}
        _, a = e.summarize_verified_lanes(RESOLVED, 42, 2, HEAD, lanes)
        _, b = e.summarize_verified_lanes(RESOLVED, 42, 2, "f"*40, lanes)
        self.assertNotEqual(a["manifestSha256"], b["manifestSha256"])


class CollectionPerformanceTests(unittest.TestCase):
    def test_two_downloads_overlap_and_all_are_retained(self):
        barrier = Barrier(2, timeout=5)
        lock = Lock()
        active = 0
        peak = 0
        selected = {i: dict(id=i, size_in_bytes=1) for i in range(1, 5)}

        def download(artifact, target):
            nonlocal active, peak
            with lock:
                active += 1
                peak = max(peak, active)
            try:
                barrier.wait()
                target.write_bytes(bytes([artifact["id"]]))
                barrier.wait()
            finally:
                with lock:
                    active -= 1

        with TemporaryDirectory() as t:
            folder = Path(t)
            e.download_lanes(selected, folder, download)
            self.assertEqual(peak, 2)
            self.assertEqual(active, 0)
            for i in selected:
                self.assertEqual((folder / f"{i}.zip").read_bytes(), bytes([i]))

    def test_download_failure_propagates(self):
        def download(artifact, target):
            raise OSError("transfer interrupted")

        with TemporaryDirectory() as t:
            with self.assertRaisesRegex(OSError, "transfer interrupted"):
                e.download_lanes({1: dict(id=1, size_in_bytes=1)}, Path(t), download)

    def test_gateway_uses_verification_without_discarded_original_export(self):
        with TemporaryDirectory() as t:
            folder = Path(t)
            response = {"operation": "visual.capture"}
            expected = ({"verifiedCaseCount": 14}, [])
            with patch.object(e, "discover", return_value={}) as discover, \
                    patch.object(e, "verify", return_value=expected) as verify:
                result = e.verify_operation(response, b"request", {}, [], folder, None)
                self.assertEqual(result, expected)
                discover.assert_called_once()
                verify.assert_called_once_with(
                    response, b"request", {}, {"total_count": 0, "artifacts": []},
                    folder / "archives", folder / "verified", materialize_originals=False)


if __name__ == "__main__":
    unittest.main()
