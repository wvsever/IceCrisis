"""Temporary read-only integration probes. Never execute scripts from artwork PRs."""
import json
import os
import subprocess
import sys
from pathlib import Path
from PIL import Image
from publish_artwork import API, token, scoped_files, digest
from retrieve_artwork import retrieve
from validate import check
from transfer_binary import metadata

root = Path(os.environ["RUNNER_TEMP"]) / "input"
out = Path(os.environ["RUNNER_TEMP"]) / "integration-results"
out.mkdir()
head, base = os.environ["PINNED_HEAD"], os.environ["PINNED_MAIN"]
expected = os.environ["EXPECTATION"]
pr = os.environ["TEST_PR"]
p = subprocess.run([sys.executable, "tools/artwork_factory.py", "--root", str(root),
                    "--out", str(out), "--expected-head", head, "--base", base], check=False)
report = json.loads((out / "report.json").read_text())
assert report["commit"] == head
assert p.returncode in (0, 1)
result = {"pr": pr, "input_head": head, "factory_exit": p.returncode, "expectation": expected,
          "roles": list(report["roles"]), "errors": report["errors"], "verified_gifs": 0,
          "verified_previews": 0, "retrieval": [], "publisher_preflight": [], "environment": {}}
problems = []
for role, entry in report["roles"].items():
    for path, meta in entry["sheets"].items():
        assert metadata((root / path).read_bytes()) == {k: meta[k] for k in ("bytes", "sha256", "git_blob_sha")}
    for path, meta in entry["previews"].items():
        file = out / path
        assert metadata(file.read_bytes()) == meta
        result["verified_previews"] += 1
        if path.endswith(".gif"):
            with Image.open(file) as im:
                expected_frames = 16 if "complete-" in path else 6 if "walking-" in path else 2
                if im.n_frames != expected_frames:
                    problems.append(f"{path}: {im.n_frames} instead of {expected_frames} GIF frames")
                result["verified_gifs"] += 1
    if len(entry["sheets"]) == 2 and not entry["errors"]:
        specs = [f"{path}={root / path}" for path in entry["sheets"]]
        files = scoped_files(role, specs)
        assert all(digest(data)["sha"] == entry["sheets"][path]["git_blob_sha"] for path, data in files.items())
        result["publisher_preflight"].append(role)
for path, meta in report["comparison_previews"].items():
    assert metadata((out / path).read_bytes()) == meta
    result["verified_previews"] += 1
if expected == "complete" and (p.returncode != 0 or not report["roles"]):
    problems.append("Expected structurally complete character PR")
if expected == "reject" and (p.returncode != 1 or not any("Evidence-only submission" in e for e in report["errors"])):
    problems.append("Expected documentation-only gate rejection")
if expected == "environment":
    manifest = json.loads((root / "manifest.json").read_text())
    for name in ("environment/floes-tall.png", "environment/berg-tall.png"):
        errors, frames = check(root / "candidates" / name, manifest["sheets"][name], manifest)
        result["environment"][name] = {"errors": errors, "frames": len(frames)}
    if not report["roles"]:
        result["environment_scope_gap"] = True
# Check actual remote bytes via authenticated read-only REST, and local Git object retrieval.
paths = [p for entry in report["roles"].values() for p in entry["sheets"]]
if expected == "environment":
    paths = ["candidates/environment/floes-tall.png", "candidates/environment/berg-tall.png"]
if paths:
    path = paths[0]
    api = API(os.environ["GITHUB_REPOSITORY"], token())
    remote, rm = retrieve(head, path, api)
    cwd = Path.cwd()
    try:
        os.chdir(root)
        local, lm = retrieve(head, path)
    finally:
        os.chdir(cwd)
    assert remote == local == (root / path).read_bytes()
    assert rm == lm
    result["retrieval"].append(rm)
result["problems"] = problems
(out / "integration.json").write_text(json.dumps(result, indent=2) + "\n")
print("INTEGRATION_RESULT " + json.dumps(result))
if problems:
    raise SystemExit(1)
