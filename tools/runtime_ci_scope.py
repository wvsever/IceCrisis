"""Exact-head routing for the independent 2D artwork runtime browser suite.

The canonical inventory/build and Artwork QA still run. Only changes proved
to be confined to games/last-ice/ and explicitly isolated Arctic Leap
development paths may omit browser provisioning and the 2D browser regression,
which read neither. An omission is not a browser PASS.
"""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "games/arctic-leap/factory"))
from structural_ci_scope import classify, diff, isolated_development_only  # noqa: E402

LAST_ICE = b"games/last-ice/"


def browser_unaffected(paths):
    """Positive allowlist; the Last Ice workflow and shared paths are not exempt."""
    return bool(paths) and all(
        (p.startswith(LAST_ICE) and len(p) > len(LAST_ICE)) or isolated_development_only([p])
        for p in paths
    )


def route(root, head, artwork, base, event):
    report = {"version": 1, "head": head, "artwork": artwork,
              "base": base or None, "event": event, "runBrowser": True,
              "reason": "full-verification", "browserEvidence": "required"}
    if event != "pull_request" or artwork != head:
        return report
    try:
        scope = classify(root, head, base, event)
        last_ice = scope["runLifecycle"] and all(
            browser_unaffected(diff(root, rev, head)[0]) for rev in (scope["mergeBase"], base))
    except (ValueError, OSError, subprocess.SubprocessError):
        # Unavailable ancestry, malformed paths or identity: never omit tests.
        report["reason"] = "scope-unavailable-full-verification"
        return report
    report["scope"] = scope
    if not scope["runLifecycle"]:
        report.update(runBrowser=False, reason=scope["reason"],
                      browserEvidence="not-run-unaffected")
    elif last_ice:
        # The lifecycle verdict is about another suite and does not explain this skip.
        for key in ("runLifecycle", "reason", "lifecycleEvidence"):
            del scope[key]
        report.update(runBrowser=False, reason="last-ice-or-isolated-development-both-comparisons",
                      browserEvidence="not-run-unaffected")
    else:
        report["reason"] = "non-game-or-ambiguous-change"
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--head", required=True)
    parser.add_argument("--artwork", required=True)
    parser.add_argument("--base", required=True)
    parser.add_argument("--event", required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    report = route(ROOT, args.head, args.artwork, args.base, args.event)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(report, indent=2) + "\n")
    print("run_browser=" + str(report["runBrowser"]).lower())
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as out:
            out.write("## Artwork browser scope\n\n")
            out.write("Browser verification: " + report["browserEvidence"] + "\n\n")
            out.write("Reason: " + report["reason"] + "\n")


if __name__ == "__main__":
    main()
