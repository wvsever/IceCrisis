"""Git-backed atomic REF ledger, projections and append-only event paths.

The owner must pre-provision/protect remote-factory/responses with an
initialized ledger. No force pushes, no checkout of request code, no retry of
uncertain writes. A competing forward commit rejects the stale parent push.
"""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import uuid

from ledger import Scheduler, Conflict, Blocked

BRANCH = "refs/heads/remote-factory/responses"
STATE = "state/ledger.json"


def encode(value):
    return (json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False) + "\n").encode()


class GitStore:
    def __init__(self, repo, remote="origin"):
        if remote != "origin":
            raise ValueError("only configured origin supported")
        self.repo = Path(repo)
        self.remote = remote
        self.ref = "refs/ref-scheduler/" + uuid.uuid4().hex
        self.tip = None

    def git(self, *args, data=None, index=None, check=True):
        env = dict(os.environ, GIT_TERMINAL_PROMPT="0", LC_ALL="C",
                   GIT_AUTHOR_NAME="REF scheduler", GIT_AUTHOR_EMAIL="ref@users.noreply.github.com",
                   GIT_COMMITTER_NAME="REF scheduler", GIT_COMMITTER_EMAIL="ref@users.noreply.github.com")
        if index:
            env["GIT_INDEX_FILE"] = str(index)
        p = subprocess.run(["git", *args], cwd=self.repo, env=env, input=data,
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=90)
        if check and p.returncode:
            raise Blocked("git operation failed: " + args[0])
        return p

    def read(self):
        self.git("fetch", "--no-tags", "--no-write-fetch-head", self.remote, "+" + BRANCH + ":" + self.ref)
        tip = self.git("rev-parse", self.ref).stdout.decode().strip()
        if self.tip and self.git("merge-base", "--is-ancestor", self.tip, tip, check=False).returncode:
            raise Blocked("response history reset")
        self.tip = tip
        entry = self.git("ls-tree", tip, "--", STATE).stdout.decode()
        if not entry.startswith("100644 blob "):
            raise Blocked("missing or nonregular initialized ledger")
        state = json.loads(self.git("show", tip + ":" + STATE).stdout)
        return tip, state

    def transact(self, now, apply, policy=None):
        """One explicit CAS attempt. On failure caller rereads and reconciles.
        A lost push response must never grant a dispatch fence."""
        parent, state = self.read()
        sched = Scheduler(state, now, policy)
        result = apply(sched)
        if not sched.events:
            return result
        entries = {STATE: encode(state)}
        for key, seq, event in sched.events:
            if seq is None:
                path = "events/" + key + "/conflict-" + str(event["ledgerRevision"]) + ".json"
            else:
                path = "events/" + key + "/" + str(seq).zfill(12) + ".json"
                entries["responses/" + key + ".json"] = encode(state["records"][key]["response"])
            if self.git("ls-tree", parent, "--", path).stdout or path in entries:
                raise Conflict("event path already exists")
            entries[path] = encode(event)
        with tempfile.TemporaryDirectory() as tmp:
            index = Path(tmp) / "index"
            self.git("read-tree", parent, index=index)
            for path, content in entries.items():
                blob = self.git("hash-object", "-w", "--stdin", data=content).stdout.decode().strip()
                self.git("update-index", "--add", "--cacheinfo", "100644," + blob + "," + path, index=index)
            tree = self.git("write-tree", index=index).stdout.decode().strip()
            commit = self.git("commit-tree", tree, "-p", parent, "-m", "REF ledger transaction").stdout.decode().strip()
        # Explicit expected parent + non-force update. Git's receive-pack CAS
        # protects the advertised old ref. Never allow a branch rewind.
        pushed = self.git("push", "--porcelain", self.remote, commit + ":" + BRANCH, check=False)
        if pushed.returncode:
            raise Conflict("push not confirmed; reread, never blindly replay dispatch")
        self.tip = commit
        return result

    def close(self):
        self.git("update-ref", "-d", self.ref, check=False)
