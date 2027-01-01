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


class SelectiveRetrievalTests(unittest.TestCase):
    def setUp(self):
        import io
        from PIL import Image
        import retrieve_original as retrieval
        self.retrieval = retrieval
        image = io.BytesIO()
        Image.new("RGB", (4, 3)).save(image, format="PNG")
        self.png = image.getvalue()
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.archive = Path(self.temp.name) / "original.zip"
        self.out = Path(self.temp.name) / "original.png"
        with zipfile.ZipFile(self.archive, "w") as z:
            z.writestr("capture/original.png", self.png)
            z.writestr("unrelated.json", "{}")
        self.response = dict(
            schemaVersion="1.0.0", requestId="rf-f207e630-2cd1-4b72-8438-03e9aeaf24b3",
            sessionId="test-session", operation="visual.capture", requestSha256="a"*64,
            actor=dict(login="test", id=1, kind="User"), parameters={},
            resolved=dict(gameCommit="b"*40), status="SUCCEEDED",
            createdAt="2026-01-01T00:00:00Z", updatedAt="2026-01-01T00:00:00Z",
            sequence=1, runs=[dict(workflow=e.WORKFLOW, runId=42, attempt=1)],
            artifacts=[dict(artifactId=9, name="archive", sizeBytes=self.archive.stat().st_size,
                            sha256=e.sha(self.archive.read_bytes()), expiresAt="2099-01-01T00:00:00Z")],
            errors=[], limitations=[], evidence=dict(manifestSha256="c"*64,
                verifiedCaseCount=1, backends=["webgpu"], pictures=[dict(artifact="archive",
                    file="capture/original.png", case="face", backend="webgpu",
                    width=4, height=3, bytes=len(self.png), sha256=e.sha(self.png))]))

    def extract(self):
        return self.retrieval.extract(self.response, "face", "webgpu", self.archive, self.out)

    def test_select_and_extract_only_requested_member(self):
        plan = self.retrieval.select(self.response, "face", "webgpu")
        self.assertEqual(plan["artifact"]["artifactId"], 9)
        read = zipfile.ZipFile.read
        members = []
        def observed(z, entry, *args, **kwargs):
            members.append(entry.filename)
            return read(z, entry, *args, **kwargs)
        with patch.object(zipfile.ZipFile, "read", observed):
            result = self.extract()
        self.assertEqual(members, ["capture/original.png"])
        self.assertEqual(self.out.read_bytes(), self.png)
        self.assertEqual(result["status"], "ORIGINAL_VERIFIED")
        self.assertEqual(result["visualInspection"], "NOT_ATTESTED")

    def test_wrong_archive_hash(self):
        self.response["artifacts"][0]["sha256"] = "0"*64
        with self.assertRaisesRegex(ValueError, "archive digest mismatch"):
            self.extract()
        self.assertFalse(self.out.exists())

    def test_wrong_original_hash(self):
        self.response["evidence"]["pictures"][0]["sha256"] = "0"*64
        with self.assertRaisesRegex(ValueError, "original digest"):
            self.extract()
        self.assertFalse(self.out.exists())

    def test_wrong_dimensions(self):
        self.response["evidence"]["pictures"][0]["width"] = 5
        with self.assertRaisesRegex(ValueError, "dimensions mismatch"):
            self.extract()
        self.assertFalse(self.out.exists())

    def test_expired(self):
        self.response["artifacts"][0]["expiresAt"] = "2000-01-01T00:00:00Z"
        with self.assertRaisesRegex(ValueError, "expired"):
            self.extract()

    def test_running_receipt(self):
        self.response["status"] = "RUNNING"
        with self.assertRaisesRegex(ValueError, "terminal successful"):
            self.extract()

    def test_duplicate_identity(self):
        self.response["evidence"]["pictures"] *= 2
        self.response["evidence"]["verifiedCaseCount"] = 2
        with self.assertRaisesRegex(ValueError, "duplicate picture"):
            self.extract()

    def test_unsafe_archive_member(self):
        with zipfile.ZipFile(self.archive, "a") as z:
            z.writestr("../escape", "bad")
        self.response["artifacts"][0].update(sizeBytes=self.archive.stat().st_size,
                                              sha256=e.sha(self.archive.read_bytes()))
        with self.assertRaisesRegex(ValueError, "unsafe archive member"):
            self.extract()
        self.assertFalse(self.out.exists())

    def test_existing_output_preserved(self):
        self.out.write_bytes(b"keep")
        with self.assertRaisesRegex(ValueError, "output already exists"):
            self.extract()
        self.assertEqual(self.out.read_bytes(), b"keep")


class ProvisionalLaneTests(unittest.TestCase):
    def setUp(self):
        import provisional_lane as p
        self.p = p
        DiscoveryTests.setUp(self)
        self.response["status"] = "QUEUED"
        self.run.update(status="in_progress", conclusion=None)
        self.backend, self.suite = "webgpu", "engine"
        self.artifact = next(a for a in self.rows if "webgpu-engine" in a["name"])
        self.artifact["digest"] = "sha256:" + "d"*64
        self.job = dict(id=10, name="Build transfer / capture (webgpu / engine / witness)",
                        run_id=19, run_attempt=2, head_sha=self.run["head_sha"],
                        status="completed", conclusion="success",
                        completed_at="2026-01-01T00:00:00Z")
        self.jobs = {"total_count": 1, "jobs": [self.job]}
        self.listing = {"total_count": 1, "artifacts": [self.artifact]}
        self.identity = patch.object(e, "identity", return_value=self.response["resolved"])
        self.identity.start()
        self.addCleanup(self.identity.stop)

    def inputs(self):
        return (self.response, b"request", self.run, self.jobs, self.listing,
                self.backend, self.suite)

    def plan(self):
        return self.p.plan(*self.inputs())

    def test_completed_lane_available_while_run_active(self):
        result = self.plan()
        self.assertEqual(result["status"], "LANE_AVAILABLE")
        self.assertFalse(result["executionComplete"])
        self.assertEqual(result["artifact"]["id"], self.artifact["id"])

    def test_final_discovery_still_rejects_active_run(self):
        with self.assertRaises(e.EvidenceError) as ctx:
            e.discover(self.response, self.run, self.listing)
        self.assertEqual(ctx.exception.code, "EXECUTION_INCOMPLETE")

    def test_running_job_not_ready(self):
        self.job.update(status="in_progress", conclusion=None)
        self.assertEqual(self.plan()["status"], "NOT_READY")

    def test_missing_archive_not_ready(self):
        self.listing = {"total_count": 0, "artifacts": []}
        self.assertEqual(self.plan()["status"], "NOT_READY")

    def test_failed_job_rejected_even_with_archive(self):
        self.job["conclusion"] = "failure"
        with self.assertRaisesRegex(e.EvidenceError, "lane job did not succeed"):
            self.plan()

    def test_wrong_job_attempt_rejected(self):
        self.job["run_attempt"] = 1
        with self.assertRaisesRegex(e.EvidenceError, "wrong lane job identity"):
            self.plan()

    def test_incomplete_listing_rejected(self):
        self.listing["total_count"] = 2
        with self.assertRaisesRegex(e.EvidenceError, "incomplete or duplicate"):
            self.plan()

    def test_failed_terminal_response_rejected(self):
        self.response["status"] = "FAILED"
        with self.assertRaisesRegex(e.EvidenceError, "active Frost response"):
            self.plan()

    def test_failed_workflow_rejected(self):
        self.run.update(status="completed", conclusion="failure")
        with self.assertRaisesRegex(e.EvidenceError, "workflow did not finish successfully"):
            self.plan()

    def test_missing_digest_rejected(self):
        del self.artifact["digest"]
        with self.assertRaisesRegex(e.EvidenceError, "missing authenticated archive digest"):
            self.plan()

    def test_provisional_original_uses_existing_lane_verifier(self):
        data = b"fixture, not screenshot evidence"
        row = dict(session="first", caseId="engine-spawn", original="image.png",
                   sha256=e.sha(data), bytes=len(data))
        with TemporaryDirectory() as t:
            archive = Path(t) / "lane.zip"
            out = Path(t) / "original.png"
            with patch.object(e, "read_lane", return_value=({"cases": [row]}, {"image.png": data})) as read:
                result = self.p.verify(*self.inputs(), archive, "first/engine-spawn", out)
            read.assert_called_once_with(archive, self.artifact, self.response["resolved"],
                                         "webgpu", "engine")
            self.assertEqual(out.read_bytes(), data)
            self.assertEqual(result["status"], "PROVISIONAL_ORIGINAL_VERIFIED")
            self.assertFalse(result["executionComplete"])


class ExactInputReuseTests(unittest.TestCase):
    def setUp(self):
        import reuse_existing as reuse
        self.reuse = reuse
        self.source = "rf-f207e630-2cd1-4b72-8438-03e9aeaf24b3"
        self.head = "a"*40
        self.resolved = dict(sceneCommit=self.head, layoutSha256="b"*64)
        self.request = dict(schemaVersion="1.0.0", requestId=self.source,
            sessionId="reuse-test", operation="landscape.capture", baseCommit=self.head,
            createdAt="2026-01-01T00:00:00Z",
            parameters=dict(factory="arctic-factory", stage="DEV", scene="AF-LANDSCAPE-001",
                            camera="fjord-glacier", lighting="golden-hour", backend="webgpu"))
        self.desired = dict(self.request, requestId="rf-12345678-1234-4321-8123-123456789abc",
                            sessionId="other-session", createdAt="2026-01-02T00:00:00Z")
        self.run = dict(id=19, run_attempt=1, path=".github/workflows/remote-factory-landscape.yml",
                        event="workflow_dispatch", head_branch="main", status="completed",
                        conclusion="success", head_sha=self.head, repository=dict(id=1, full_name=e.REPO),
                        head_repository=dict(id=1, full_name=e.REPO),
                        display_title=f"REF {self.source}:" + "f"*32)
        self.artifact = dict(id=7, name="archive", size_in_bytes=10, expired=False,
            expires_at="2099-01-01T00:00:00Z", digest="sha256:"+"d"*64,
            workflow_run=dict(id=19, head_sha=self.head, repository_id=1, head_repository_id=1))
        self.response = dict(schemaVersion="1.0.0", requestId=self.source,
            sessionId=self.request["sessionId"], operation=self.request["operation"],
            requestSha256=e.sha(e.canonical(self.request)), actor=dict(login="test", id=1, kind="User"),
            parameters=copy.deepcopy(self.request["parameters"]), resolved=copy.deepcopy(self.resolved),
            status="SUCCEEDED", createdAt=self.request["createdAt"], updatedAt="2026-01-01T01:00:00Z",
            sequence=5, runs=[dict(workflow="remote-factory-landscape.yml", runId=19, attempt=1)],
            artifacts=[e.artifact_row(self.artifact, "d"*64)], errors=[], limitations=[],
            evidence=dict(manifestSha256="c"*64, verifiedCaseCount=1, backends=["webgpu"],
                pictures=[dict(artifact="archive", file="original.png", case="fjord-glacier--golden-hour",
                    backend="webgpu", width=1920, height=1080, bytes=8, sha256="e"*64)]))
        self.ledger = {"records": {self.source: {"request": self.request, "response": self.response}}}
        self.listing = {"total_count": 1, "artifacts": [self.artifact]}

    def candidates(self):
        return self.reuse.candidates(self.ledger, e.canonical(self.desired), self.resolved, self.head)

    def confirm(self):
        return self.reuse.confirm(self.ledger, e.canonical(self.desired), self.resolved,
                                  self.head, self.source, self.run, self.listing)

    def test_existing_source_not_new_execution(self):
        before = copy.deepcopy(self.ledger)
        self.assertEqual(self.candidates()["status"], "CANDIDATES")
        result = self.confirm()
        self.assertEqual(result["sourceRequestId"], self.source)
        self.assertEqual(result["status"], "REUSABLE_EXISTING_EVIDENCE")
        self.assertFalse(result["newExecution"])
        self.assertFalse(result["originalBytesReverified"])
        self.assertEqual(self.ledger, before)

    def test_different_camera_miss(self):
        self.desired["parameters"] = dict(self.desired["parameters"], camera="fjord-bear")
        self.assertEqual(self.candidates()["status"], "MISS")

    def test_different_checkout_miss(self):
        self.desired["baseCommit"] = "9"*40
        self.resolved["sceneCommit"] = "9"*40
        self.assertEqual(self.candidates()["status"], "MISS")

    def test_different_resolved_hash_miss(self):
        self.resolved["layoutSha256"] = "9"*64
        self.assertEqual(self.candidates()["status"], "MISS")

    def test_failed_source_miss(self):
        self.response["status"] = "FAILED"
        self.assertEqual(self.candidates()["status"], "MISS")

    def test_expired_source_miss(self):
        self.response["artifacts"][0]["expiresAt"] = "2000-01-01T00:00:00Z"
        self.assertEqual(self.candidates()["status"], "MISS")

    def test_missing_live_artifact(self):
        self.listing = {"total_count": 0, "artifacts": []}
        with self.assertRaises(e.EvidenceError) as ctx:
            self.confirm()
        self.assertEqual(ctx.exception.code, "ARTIFACT_MISSING")

    def test_different_live_digest(self):
        self.artifact["digest"] = "sha256:" + "9"*64
        with self.assertRaises(e.EvidenceError) as ctx:
            self.confirm()
        self.assertEqual(ctx.exception.code, "ARTIFACT_CORRUPT")

    def test_wrong_workflow_revision(self):
        self.run["head_sha"] = "9"*40
        with self.assertRaisesRegex(e.EvidenceError, "different workflow revision"):
            self.confirm()

    def test_incomplete_listing(self):
        self.listing["total_count"] = 2
        with self.assertRaisesRegex(e.EvidenceError, "incomplete or duplicate"):
            self.confirm()


class ContentAddressedCacheTests(unittest.TestCase):
    def setUp(self):
        SelectiveRetrievalTests.setUp(self)
        self.cache = Path(self.temp.name) / "cache"

    def populate(self):
        return self.retrieval.extract(self.response, "face", "webgpu", self.archive,
                                      self.out, cache=self.cache)

    def test_miss_does_not_create_output_or_cache(self):
        result = self.retrieval.extract_cached(self.response, "face", "webgpu", self.cache, self.out)
        self.assertEqual(result["status"], "CACHE_MISS")
        self.assertFalse(self.out.exists())
        self.assertFalse(self.cache.exists())

    def test_hit_preserves_distinct_case_identity_without_archive(self):
        self.populate()
        self.archive.unlink()
        self.out.unlink()
        second = dict(self.response["evidence"]["pictures"][0], case="repeat-face",
                      file="another/original.png")
        self.response["evidence"]["pictures"].append(second)
        self.response["evidence"]["verifiedCaseCount"] = 2
        result = self.retrieval.extract_cached(self.response, "repeat-face", "webgpu",
                                               self.cache, self.out)
        self.assertEqual(result["picture"], second)
        self.assertEqual(result["status"], "CACHED_ORIGINAL_VERIFIED")
        self.assertFalse(result["archiveVerifiedThisTime"])
        self.assertEqual(self.out.read_bytes(), self.png)
        self.assertEqual(len(list(self.cache.glob("*.png"))), 1)
        # Exports are independent files, not hardlinks to the cache.
        self.out.write_bytes(b"edited")
        self.assertEqual(next(self.cache.glob("*.png")).read_bytes(), self.png)

    def test_corrupt_cache_rejected(self):
        self.populate()
        self.out.unlink()
        next(self.cache.glob("*.png")).write_bytes(b"wrong")
        with self.assertRaisesRegex(ValueError, "original digest or size mismatch"):
            self.retrieval.extract_cached(self.response, "face", "webgpu", self.cache, self.out)
        self.assertFalse(self.out.exists())

    def test_cache_hit_still_requires_unexpired_successful_receipt(self):
        self.populate()
        self.out.unlink()
        self.response["artifacts"][0]["expiresAt"] = "2000-01-01T00:00:00Z"
        with self.assertRaisesRegex(ValueError, "expired"):
            self.retrieval.extract_cached(self.response, "face", "webgpu", self.cache, self.out)
        self.assertFalse(self.out.exists())

    def test_cache_wrong_dimensions_rejected(self):
        self.populate()
        self.out.unlink()
        self.response["evidence"]["pictures"][0]["width"] = 5
        with self.assertRaisesRegex(ValueError, "dimensions mismatch"):
            self.retrieval.extract_cached(self.response, "face", "webgpu", self.cache, self.out)

    def test_symlink_cache_entry_rejected(self):
        self.populate()
        entry = next(self.cache.glob("*.png"))
        entry.unlink()
        try:
            entry.symlink_to(self.out)
        except (OSError, NotImplementedError):
            self.skipTest("symlinks unavailable")
        with self.assertRaisesRegex(ValueError, "regular file"):
            self.retrieval.extract_cached(self.response, "face", "webgpu", self.cache)

    def test_repeat_store_preserves_one_entry(self):
        self.populate()
        self.out.unlink()
        self.populate()
        self.assertEqual(len(list(self.cache.glob("*.png"))), 1)
        self.assertEqual(next(self.cache.glob("*.png")).read_bytes(), self.png)


if __name__ == "__main__":
    unittest.main()
