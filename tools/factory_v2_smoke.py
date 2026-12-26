"""Temporary integration harness: pinned real inputs, no execution of artwork PR code."""
import json
import os
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace
from PIL import Image
from artwork_factory import load_cells
from artwork_qa import loop, BACKGROUNDS
from publish_artwork import API, token, publish, scoped_files, optional_ref
from retrieve_artwork import retrieve
from transfer_binary import metadata

BASE = "32fa2c5e52e8e6de3ecae1fb395a8af7d2eef5eb"
INPUTS = {
    "17": "76ecf51833c6756433538a5d1455ec022985087f",
    "23": "cf1aeec6c20cefd15fefd133a38b73fb603c19d7",
    "26": "bd07febb0d48bcbca1c30b7d23941d533c4e89ec",
    "27": "91b9c40cdf9c5f31b1fecca2a6e527e153ff2d87",
}
OUT = Path(os.environ["RUNNER_TEMP"]) / "factory-v2"
OUT.mkdir()
MANIFEST = json.loads(Path("manifest.json").read_text())


def worktree(n):
    path = Path(os.environ["RUNNER_TEMP"]) / f"source-{n}"
    subprocess.run(["git", "worktree", "add", "--detach", str(path), INPUTS[n]], check=True)
    return path


def qa():
    results = {}
    for n in ("17", "23", "26", "27"):
        root = worktree(n)
        dest = OUT / n
        cmd = [sys.executable, "tools/artwork_factory.py", "--root", str(root),
               "--out", str(dest), "--expected-head", INPUTS[n], "--base", BASE]
        if n == "27":
            cmd += ["--sheet", "ui/achievement-badges.png"]
        p = subprocess.run(cmd, check=False)
        report = json.loads((dest / "report.json").read_text())
        assert report["commit"] == INPUTS[n]
        assert p.returncode == (1 if n in ("23", "26") else 0), report["errors"]
        assert report["coverage"]["mode"] == "targeted"
        if n == "27":
            assert set(report["sheets"]) == {"candidates/environment/floes-tall.png",
                                             "candidates/environment/berg-tall.png",
                                             "candidates/ui/achievement-badges.png"}
        records = {**report["roles"], **report["sheets"]}
        previews = 0
        gifs = 0
        for key, entry in records.items():
            for path, meta in entry["previews"].items():
                f = dest / path
                assert metadata(f.read_bytes()) == meta
                previews += 1
                if f.suffix == ".gif":
                    with Image.open(f) as im:
                        if key.startswith("candidates/environment/"):
                            expected = 4 if "floes" in key else 3
                        else:
                            expected = 16 if "complete-" in path else 6 if "walking-" in path else 2
                        assert im.n_frames == expected, (path, im.n_frames, expected)
                        gifs += 1
        results[n] = {"exit": p.returncode, "coverage": report["coverage"], "errors": report["errors"],
                      "verified_previews": previews, "verified_gifs": gifs}
    (OUT / "qa-result.json").write_text(json.dumps(results, indent=2))
    print("V2_QA_RESULT " + json.dumps(results))


class FaultAPI:
    """Inject failures only on the dedicated disposable branch."""
    def __init__(self, api, branch):
        self.api, self.repo, self.branch = api, api.repo, branch
        self.owned = set()
        self.writes = []
        self.lose_response = False
        self.race = False

    def get(self, path):
        return self.api.get(path)

    def call(self, method, path, body=None):
        assert not path.startswith("pulls"), "PR write attempted"
        self.writes.append((method, path))
        if path == "git/refs":
            assert body["ref"] == f"refs/heads/{self.branch}"
            result = self.api.call(method, path, body)
            self.owned.add(body["sha"])
            if self.lose_response:
                self.lose_response = False
                raise ValueError("Injected response loss after successful branch creation")
            return result
        if path == f"git/refs/heads/{self.branch}" and method == "PATCH":
            assert body["force"] is False
            if self.race:
                current = optional_ref(self.api, self.branch)
                tree = self.api.get(f"git/commits/{current}")["tree"]["sha"]
                competitor = self.api.call("POST", "git/commits",
                    {"message": "Disposable smoke test competing forward commit", "tree": tree, "parents": [current]})["sha"]
                self.api.call("PATCH", path, {"sha": competitor, "force": False})
                self.owned.add(competitor)
                self.race = False
            result = self.api.call(method, path, body)
            self.owned.add(body["sha"])
            return result
        assert path in {"git/blobs", "git/trees", "git/commits"}
        return self.api.call(method, path, body)


def publication():
    root = worktree("17")
    env = worktree("27")
    roles = ["lead", "project-manager"]
    sheets = ["environment/floes-tall.png", "environment/berg-tall.png", "ui/achievement-badges.png"]
    specs = []
    for role in roles:
        for s in "ab":
            p = f"candidates/characters/{role}-{s}.png"
            specs.append(f"{p}={root / p}")
    for sheet in sheets:
        p = f"candidates/{sheet}"
        specs.append(f"{p}={env / p}")
    preview = OUT / "new-binary-preview.gif"
    cell = load_cells(root / "candidates/characters/lead-a.png", MANIFEST["sheets"]["characters/lead-a.png"])
    # Unique full binary preview, generated from actual committed source artwork.
    loop([cell[f"walk{i}"] for i in range(6)], preview, 83, BACKGROUNDS["water"], 170)
    specs.append(f"validation/role-identity/smoke-preview.gif={preview}")
    files = scoped_files(roles, specs, sheets)
    api = API(os.environ["GITHUB_REPOSITORY"], token())
    branch = f"artwork/factory-smoke-25-{os.environ['GITHUB_RUN_ID']}-{os.environ['GITHUB_RUN_ATTEMPT']}"
    proxy = FaultAPI(api, branch)
    assert optional_ref(api, branch) is None
    result = {"branch": branch, "base": BASE, "source_heads": INPUTS, "cleaned": False}

    def args(head=None):
        return SimpleNamespace(role=roles, sheet=sheets, branch=branch, expected_main=BASE,
                               expected_head=head, pr=None, title="Disposable Artwork Factory integration",
                               notes="Test only; no PR", issue=16)

    try:
        # Simulate interruption after the server successfully creates the branch.
        proxy.lose_response = True
        try:
            publish(proxy, args(), files)
            raise AssertionError("Expected injected response loss")
        except ValueError as exc:
            assert "Injected response loss" in str(exc), str(exc)
        recovered = optional_ref(api, branch)
        assert recovered in proxy.owned
        result["initial_commit"] = recovered
        result["new_blob_uploads"] = sum(path == "git/blobs" for _, path in proxy.writes)
        assert result["new_blob_uploads"] >= 1
        try:
            publish(proxy, args(), files)
            raise AssertionError("Unpinned recovery accepted")
        except ValueError as exc:
            assert "not pinned" in str(exc)
        proxy.writes.clear()
        retry = publish(proxy, args(recovered), files)
        assert retry["unchanged"] and retry["commit"] == recovered
        assert proxy.writes == [("POST", "git/trees")]
        result["recovery_and_idempotency"] = True
        # Independently retrieve every actual committed binary via remote Git API.
        for path, data in files.items():
            actual, meta = retrieve(recovered, path, api)
            assert actual == data
            assert meta["sha256"] == retry["verified"][path]["sha256"]
        result["remote_readback_files"] = len(files)
        updated = {**files, "validation/role-identity/smoke-report.json": b'{"revision":2}'}
        second = publish(proxy, args(recovered), updated)
        assert not second["unchanged"] and second["commit"] != recovered
        result["update_commit"] = second["commit"]
        try:
            publish(proxy, args(recovered), updated)
            raise AssertionError("Stale head accepted")
        except ValueError as exc:
            assert "head changed" in str(exc)
        result["stale_head_rejected"] = True
        proxy.race = True
        try:
            publish(proxy, args(second["commit"]), {**updated, "validation/role-identity/smoke-report.json": b'{"revision":3}'})
            raise AssertionError("Competing branch update overwritten")
        except ValueError as exc:
            assert "HTTP 422" in str(exc) or "HTTP 409" in str(exc), str(exc)
        competitor = optional_ref(api, branch)
        assert competitor in proxy.owned and competitor != second["commit"]
        result["competing_commit_preserved"] = competitor
        result["no_pr_writes"] = True
    finally:
        current = optional_ref(api, branch)
        if current in proxy.owned:
            # Only the branch owned by this test, never a production ref.
            api.call("DELETE", f"git/refs/heads/{branch}")
            result["cleaned"] = optional_ref(api, branch) is None
        (OUT / "publication-result.json").write_text(json.dumps(result, indent=2))
        print("V2_PUBLICATION_RESULT " + json.dumps(result))
    assert result["cleaned"]


if __name__ == "__main__":
    {"qa": qa, "publish": publication}[sys.argv[1]]()
