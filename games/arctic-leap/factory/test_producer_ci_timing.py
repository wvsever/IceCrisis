"""Synthetic timing observations; no network and no hosted-run claims."""
import copy
from pathlib import Path
import re
import unittest

from producer_ci_timing import compare, observe
from scene_blend import blend_plan
from scene_effects import CONTROL_SAMPLE, EFFECTS
from scene_render_profile import profile
from scene_sequence import plan

HEAD = "a" * 40
WORKFLOW = Path(__file__).resolve().parents[3] / ".github/workflows/arctic-leap-producer.yml"


def fixture(sharded, run_id=1, name="pr-regression", both=False):
    def row(view):
        return {"file": view + ".png", "sha256": "c" * 64, "renderSeconds": 2.0}
    frames = [dict(s, **row(s["name"])) for s in plan(4, 2, 1)]
    next(f for f in frames if f["name"] == "03-catch-01")["collisionOverlay"] = row("catch-collision")
    next(f for f in frames if f["name"] == CONTROL_SAMPLE)["effectControls"] = {
        k: row(CONTROL_SAMPLE + "-without-" + k) for k in EFFECTS}
    render = {"frames": frames, "blendReviews": [dict(s, **row(s["name"])) for s in blend_plan(frames)],
              "materialSwatches": row("material-swatches"), "sceneInputSHA256": "b" * 64,
              "renderProfile": profile(name), "elapsedSeconds": 50.0 if sharded else 95.0,
              "peakProcessRSSBytes": 1000}
    if sharded:
        render["renderShardMetrics"] = []
    review = {"head": HEAD, "synthetic": False, "artisticAcceptance": False,
              "runtimeAcceptance": False, "render": render}
    scenes = ["scene", "scene-0", "scene-1"] if both else ["scene-0", "scene-1"] if sharded else ["scene"]
    # (name, created, started, completed) in seconds after the hour.
    times = [("Generate canonical assets (all)", 0, 30, 90),
             ("Assemble exact-head canonical assets", 90, 100, 110),
             ("Producer review (source)", 110, 120, 150)]
    times += [(f"Producer review ({s})", 110, 125, 245 if s == "scene" else 185) for s in scenes]
    end = max(t[3] for t in times)
    times.append(("produce", end, end + 5, end + 25))
    def stamp(value):
        return f"2026-01-01T00:{value // 60:02d}:{value % 60:02d}Z"
    jobs = [{"id": i, "run_id": run_id, "run_attempt": 1, "head_sha": HEAD, "conclusion": "success",
             "name": n, "created_at": stamp(c), "started_at": stamp(s), "completed_at": stamp(e)}
            for i, (n, c, s, e) in enumerate(times)]
    run = {"id": run_id, "head_sha": HEAD, "run_attempt": 1, "status": "completed",
           "conclusion": "success", "event": "workflow_dispatch"}
    return run, {"total_count": len(jobs), "jobs": jobs}, review


class TimingTests(unittest.TestCase):
    def test_stage_queue_runner_and_view_measurements(self):
        result = observe(*fixture(True))
        self.assertEqual(result["sceneLayout"], "sharded")
        self.assertEqual(result["stages"]["review"], {"jobs": 3, "maxQueueSeconds": 15.0,
                                                      "wallSeconds": 65.0, "runnerSeconds": 150.0})
        self.assertEqual(result["firstJobStartToLastJobEndSeconds"], 180.0)
        self.assertEqual(result["totalRunnerMinutes"], 4.0)
        self.assertEqual(len(result["scene"]["viewRenderSeconds"]), 44)
        self.assertEqual(result["scene"]["renderSecondsTotal"], 88.0)

    def test_controlled_comparison(self):
        result = compare(observe(*fixture(False, both=True)), observe(*fixture(True, both=True)))
        self.assertEqual(result["runId"], 1)
        self.assertEqual(result["measures"]["sceneStageSeconds"],
                         {"sequential": 120.0, "sharded": 60.0, "shardedMinusSequential": -60.0})
        self.assertEqual(result["measures"]["sceneRunnerSeconds"]["shardedMinusSequential"], 0.0)

    def test_uncontrolled_comparisons_refused(self):
        a, b = observe(*fixture(False, both=True)), observe(*fixture(True, both=True))
        with self.assertRaisesRegex(ValueError, "One sequential and one sharded"):
            compare(b, b)
        with self.assertRaisesRegex(ValueError, "different revisions"):
            compare(dict(a, head="d" * 40), b)
        # Every run generates its own package, so two runs never share an input.
        with self.assertRaisesRegex(ValueError, "different revisions or runs"):
            compare(observe(*fixture(False, 2)), b)
        other = copy.deepcopy(a)
        other["scene"]["sceneInputSHA256"] = "d" * 64
        with self.assertRaisesRegex(ValueError, "different assets or profiles"):
            compare(other, b)
        with self.assertRaisesRegex(ValueError, "different assets or profiles"):
            compare(observe(*fixture(False, 1, "full-review", both=True)), b)

    def test_incomplete_failed_or_mixed_evidence_refused(self):
        def change(target, **values):
            def apply(run, listing, review):
                {"run": run, "job": listing["jobs"][3], "listing": listing, "review": review}[target].update(values)
            return apply
        for apply, error in (
                (change("run", conclusion="cancelled"), "completed successful"),
                (change("run", run_attempt=2), "another run, attempt or head"),
                (change("job", head_sha="d" * 40), "another run, attempt or head"),
                (change("job", conclusion="failure"), "did not pass"),
                (change("job", started_at=None), "Missing or invalid job timestamp"),
                (change("job", completed_at="2026-01-01T00:00:00Z"), "reversed"),
                (change("job", name="Producer review (scene-7)"), "disagree on layout"),
                (change("job", name="Other"), "Unexpected producer job"),
                (change("listing", total_count=9), "Incomplete job listing"),
                (change("review", head="d" * 40), "Scene evidence head"),
                (lambda run, listing, review: review["render"].pop("renderShardMetrics"), "disagree on layout"),
                (lambda run, listing, review: review["render"]["frames"].pop(), "Incomplete or duplicate")):
            with self.subTest(error=error):
                evidence = fixture(True)
                apply(*evidence)
                with self.assertRaisesRegex(ValueError, error):
                    observe(*evidence)

    def test_dispatch_can_select_layout_without_changing_defaults(self):
        text = WORKFLOW.read_text()
        inputs = text.split("  workflow_dispatch:\n", 1)[1].split("\npermissions:", 1)[0]
        self.assertEqual(re.findall(r"^        (?:options|default): (.+)$", inputs, re.M),
                         ["[full-review, pr-regression]", "full-review", "[sequential, sharded, compare]", "sequential"])
        final = text.split("\n  produce:\n", 1)[1]
        # Scene evidence selection follows the layout, never the event name.
        steps = final.split("    steps:\n", 1)[1]
        self.assertNotIn("github.event_name", steps)
        self.assertEqual(steps.count("env.SCENE_LAYOUT == 'sharded' }}"), 4)
        self.assertEqual(steps.count("env.SCENE_LAYOUT == 'sequential' }}"), 1)


if __name__ == "__main__":
    unittest.main()
