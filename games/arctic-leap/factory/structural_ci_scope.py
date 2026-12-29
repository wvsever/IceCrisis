"""Conservative routing for expensive synthetic lifecycle tests.

The structural check, canonical validator and contract tests still run.
Only explicitly isolated game, game CI, documentation and review-only asset
paths may omit the synthetic lifecycle in both exact Git comparisons.
No successful lifecycle evidence is claimed for an omitted suite.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess

GAME = b"games/arctic-leap/game/"
DOCS = b"games/arctic-leap/docs/"
DEVELOPMENT_ASSETS = b"games/arctic-leap/development/assets/"
GAME_WORKFLOWS = frozenset({
    b".github/workflows/arctic-leap-game.yml",
    b".github/workflows/arctic-leap-gpu-capabilities.yml",
})
SHA = re.compile(r"[0-9a-f]{40}")


def git(root, *args):
    return subprocess.check_output(["git", *args], cwd=root, timeout=60)


def diff(root, *revs):
    raw = git(root, "diff", "--name-only", "--no-renames", "--no-relative", "-z", *revs, "--")
    if raw and not raw.endswith(b"\0"):
        raise ValueError("Malformed Git path inventory")
    paths = raw.split(b"\0")[:-1]
    if any(not p for p in paths):
        raise ValueError("Empty Git path")
    return paths, hashlib.sha256(raw).hexdigest()


def game_only(paths):
    return bool(paths) and all(p.startswith(GAME) and len(p) > len(GAME) for p in paths)


def isolated_development_only(paths):
    """Positive allowlist; canonical assets, tooling and unknown paths are not exempt."""
    return bool(paths) and all(
        (p.startswith(GAME) and len(p) > len(GAME))
        or p in GAME_WORKFLOWS
        or (p.startswith(DOCS) and len(p) > len(DOCS) and p.endswith(b".md"))
        or (p.startswith(DEVELOPMENT_ASSETS) and len(p) > len(DEVELOPMENT_ASSETS))
        for p in paths
    )


def classify(root, head, base, event):
    if not SHA.fullmatch(head) or git(root, "rev-parse", "HEAD").decode().strip() != head:
        raise ValueError("Exact head checkout required")
    result = {"version": 1, "head": head, "base": base or None, "event": event,
              "runLifecycle": True, "reason": "full-verification",
              "lifecycleEvidence": "required-check-workflow-step"}
    if event != "pull_request":
        return result
    if not SHA.fullmatch(base):
        raise ValueError("Exact PR base required")
    if git(root, "rev-parse", "--verify", base + "^{commit}").decode().strip() != base:
        raise ValueError("Invalid PR base commit")
    merge_base = git(root, "merge-base", base, head).decode().strip()
    if not SHA.fullmatch(merge_base):
        raise ValueError("Invalid merge base")
    changed, changed_digest = diff(root, merge_base, head)
    direct, direct_digest = diff(root, base, head)
    result.update(mergeBase=merge_base, prChangedPaths=len(changed), baseHeadChangedPaths=len(direct),
                  prPathInventorySHA256=changed_digest, baseHeadPathInventorySHA256=direct_digest)
    if isolated_development_only(changed) and isolated_development_only(direct):
        reason = ("game-only-both-comparisons"
                  if game_only(changed) and game_only(direct)
                  else "isolated-development-both-comparisons")
        result.update(runLifecycle=False, reason=reason,
                      lifecycleEvidence="not-run-unaffected")
    else:
        result["reason"] = "non-game-or-ambiguous-change"
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--head", required=True)
    parser.add_argument("--base", required=True)
    parser.add_argument("--event", required=True)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[3]
    result = classify(root, args.head, args.base, args.event)
    args.out.write_text(json.dumps(result, indent=2) + "\n")
    print("run_lifecycle=" + str(result["runLifecycle"]).lower())


if __name__ == "__main__":
    main()
