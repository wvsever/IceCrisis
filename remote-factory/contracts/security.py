"""Who may ask, and what a request branch may contain.

Development policy: whoever may write to this repository is a trusted colleague
(docs/intake-security-decision.md). Forks, readers, bots and the request itself
are not trusted. Call only from a checkout of main, with the push event and the
permission as GitHub reports them, never with values from a request.
"""
from __future__ import annotations

import hashlib
import re
import subprocess
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Mapping

from validate import REGISTRY, parameters_allowed, validate_request

REPOSITORY_ID = 1511689361
REPOSITORY = "wvsever/IceCrisis"
SHA = re.compile(r"[0-9a-f]{40}")
DIGEST = re.compile(r"[0-9a-f]{64}")
REF = re.compile(r"refs/heads/remote-factory/requests/([A-Za-z0-9][A-Za-z0-9_-]{3,63})")
PATH = re.compile(rb"factory-requests/rf-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.json")
MAX_HISTORY = REGISTRY["limits"]["maxBranchCommits"]
MAX_BATCH = REGISTRY["limits"]["maxRequestsPerCommit"]
MAX_BYTES = REGISTRY["limits"]["maxRequestBytes"]
ZERO = "0" * 40


class Denied(ValueError):
    """Stable diagnostic codes only; no attacker-controlled text."""


def require(condition: bool, code: str) -> None:
    if not condition:
        raise Denied(code)


def sha(value: str) -> str:
    require(isinstance(value, str) and SHA.fullmatch(value) is not None, "INVALID_COMMIT")
    return value


@dataclass(frozen=True)
class Push:
    """One push as GitHub reports it. The permission is looked up, not read from
    the event. A commit author, pusher name or session ID is no identity.
    """
    repository_id: int
    repository: str
    ref: str
    before: str
    after: str
    sender_id: int
    sender_login: str
    sender_kind: str
    actor_permission: str
    event_name: str
    forced: bool = False
    deleted: bool = False


def verify_identity(event: Push) -> None:
    require(type(event.repository_id) is int and event.repository_id == REPOSITORY_ID and event.repository == REPOSITORY,
            "WRONG_REPOSITORY")
    require(event.event_name == "push" and event.forced is False and event.deleted is False,
            "INVALID_EVENT")
    require(isinstance(event.ref, str) and REF.fullmatch(event.ref) is not None,
            "INVALID_REQUEST_REF")
    require(type(event.sender_id) is int and event.sender_id > 0 and
            event.sender_kind == "User" and
            isinstance(event.sender_login, str) and
            re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9-]{0,99}", event.sender_login)
            is not None, "UNKNOWN_ACTOR")
    require(event.actor_permission in {"write", "maintain", "admin"}, "NOT_REPOSITORY_WRITER")
    sha(event.before)
    sha(event.after)
    require(event.after != ZERO and event.before != event.after, "INVALID_PUSH_TRANSITION")


class Git:
    """Read immutable Git objects without checking out request code."""
    def __init__(self, root: Path):
        self.root = root

    def run(self, *args: str) -> bytes:
        result = subprocess.run(
            ["git", "--no-replace-objects", "-C", str(self.root), *args],
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=180,
            check=False,
        )
        require(result.returncode == 0, "GIT_OBJECT_UNAVAILABLE")
        return result.stdout

    def ancestor(self, older: str, newer: str) -> bool:
        sha(older)
        sha(newer)
        result = subprocess.run(
            ["git", "--no-replace-objects", "-C", str(self.root),
             "merge-base", "--is-ancestor", older, newer],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=30,
        )
        require(result.returncode in (0, 1), "ANCESTRY_UNAVAILABLE")
        return result.returncode == 0

    def added(self, before: str, after: str) -> dict[bytes, str]:
        # Raw diff provides both path and mode; no filesystem traversal or
        # symlink following. Inspect every commit, not just the net tip diff.
        raw = self.run("diff-tree", "--no-commit-id", "-r", "--raw",
                       "--no-renames", "--no-abbrev", "-z", sha(before), sha(after))
        items = raw.split(b"\0")
        require(items[-1] == b"" and len(items) % 2 == 1, "INVALID_TREE_DIFF")
        entries = {}
        for meta, path in zip(items[0:-1:2], items[1:-1:2]):
            fields = meta.split()
            require(len(fields) == 5 and fields[0] == b":000000" and
                    fields[1] == b"100644" and fields[4] == b"A",
                    "NOT_APPEND_ONLY_REGULAR_FILE")
            require(PATH.fullmatch(path) is not None and path not in entries,
                    "FORBIDDEN_REQUEST_PATH")
            blob = fields[3].decode("ascii")
            entries[path] = sha(blob)
        require(0 < len(entries) <= MAX_BATCH, "INVALID_BATCH_SIZE")
        return entries

    def blob(self, oid: str) -> bytes:
        oid = sha(oid)
        require(self.run("cat-file", "-t", oid).strip() == b"blob", "NOT_BLOB")
        size = int(self.run("cat-file", "-s", oid))
        require(0 < size <= MAX_BYTES, "INVALID_REQUEST_SIZE")
        data = self.run("cat-file", "blob", oid)
        require(len(data) == size, "BLOB_SIZE_MISMATCH")
        actual = hashlib.sha1(f"blob {size}\0".encode() + data).hexdigest()
        require(actual == oid, "BLOB_ID_MISMATCH")
        return data


@dataclass(frozen=True)
class Candidate:
    request_id: str
    session_id: str
    request_commit: str
    blob: str
    digest: str
    actor_id: int
    path: str


def inspect_history(git: Git, main: str, event: Push) -> list[Candidate]:
    """One push adds one commit; a push of several commits is refused.

    Strictly linear branch from a main ancestor; every historical commit must
    be an append of bounded, regular JSON files. No net-diff masking.
    Only the event's new commit contributes candidates. Old pending requests
    require their own stored authenticated event; never attribute them to
    the current pusher. REF-04 owns durable event/admission/CAS state.
    """
    main, before, after = sha(main), sha(event.before), sha(event.after)
    require(isinstance(event.ref, str) and REF.fullmatch(event.ref) is not None, "INVALID_REQUEST_REF")
    require(git.run("rev-parse", "--verify", "HEAD").strip().decode() == main,
            "NOT_PINNED_TRUSTED_CHECKOUT")
    require(git.run("rev-parse", "--verify", "refs/remotes/origin/main").strip().decode() == main,
            "NOT_PINNED_MAIN")
    require(not git.ancestor(after, main), "REQUEST_IS_MAIN_HISTORY")
    for oid in (main, after, *(() if before == ZERO else (before,))):
        require(git.run("cat-file", "-t", oid).strip() == b"commit", "NOT_COMMIT")
    bases = git.run("merge-base", "--all", main, after).decode("ascii").splitlines()
    require(len(bases) == 1, "AMBIGUOUS_MERGE_BASE")
    base = sha(bases[0])
    require(not git.run("ls-tree", base, "--", "factory-requests"), "BASE_REQUEST_NAMESPACE")
    history = git.run("rev-list", "--reverse", "--max-count=" + str(MAX_HISTORY + 1),
                      base + ".." + after).decode().splitlines()
    require(0 < len(history) <= MAX_HISTORY and history[-1] == after, "HISTORY_LIMIT")
    # A new branch pushed together with its first request has no "before".
    require(before == (history[-2] if len(history) > 1 else base) or
            (before == ZERO and len(history) == 1), "NOT_SINGLE_APPEND")
    parent = base
    candidates = []
    for commit in history:
        parents = git.run("show", "-s", "--format=%P", sha(commit)).decode().split()
        require(parents == [parent], "NONLINEAR_REQUEST_HISTORY")
        entries = git.added(parent, commit)
        for path, oid in entries.items():
            raw = git.blob(oid)
            try:
                request, digest = validate_request(raw, event.ref.removeprefix("refs/heads/"),
                                                   path.decode("ascii"))
            except Exception:
                raise Denied("INVALID_REQUEST_CONTRACT") from None
            require(git.ancestor(request["baseCommit"], main), "UNTRUSTED_BASE")
            require(git.ancestor(request["baseCommit"], base), "BASE_NOT_BRANCH_ANCESTOR")
            selection = request["parameters"].get("selection", {})
            for field in ("gameCommit", "selectionCommit"):
                if field in selection:
                    require(git.ancestor(selection[field], main), "UNTRUSTED_SELECTION")
            if commit == after:
                candidates.append(Candidate(request["requestId"], request["sessionId"],
                                            commit, oid, digest, event.sender_id,
                                            path.decode("ascii")))
        parent = commit
    return candidates


@dataclass(frozen=True)
class PreflightDecision:
    """What was decided, without any text from the requester."""
    code: str
    actor_id: int | None
    ref: str | None
    after: str | None
    trusted_main: str | None
    candidates: tuple[Candidate, ...] = ()

    @property
    def accepted(self) -> bool:
        return self.code == "ACCEPTED"

    def audit(self) -> dict:
        return asdict(self)


def preflight(git: Git, main: str, event: Push, event_sha: str) -> PreflightDecision:
    """Check sender and content of one push.

    The caller fetches the branch into its origin tracking ref first. The branch
    may have moved on since: only the commit of this event is judged, and a later
    commit is never attributed to this sender.
    """
    candidates = ()
    try:
        verify_identity(event)
        require(sha(event_sha) == event.after, "EVENT_SHA_MISMATCH")
        main = sha(main)
        tracking = "refs/remotes/origin/" + event.ref.removeprefix("refs/heads/")
        tip = sha(git.run("rev-parse", "--verify", tracking).strip().decode("ascii"))
        require(git.ancestor(event.after, tip), "REQUEST_NOT_ON_BRANCH")
        candidates = tuple(inspect_history(git, main, event))
        code = "ACCEPTED"
    except Denied as exc:
        code = str(exc)
    except (OSError, ValueError, TypeError, UnicodeError, subprocess.SubprocessError):
        code = "PREFLIGHT_EVIDENCE_UNAVAILABLE"

    def safe_sha(value):
        return value if isinstance(value, str) and SHA.fullmatch(value) else None

    return PreflightDecision(
        code, event.sender_id if type(event.sender_id) is int and event.sender_id > 0 else None,
        event.ref if isinstance(event.ref, str) and REF.fullmatch(event.ref) else None,
        safe_sha(event.after), safe_sha(main), candidates)


def check_dispatch_mapping(request: dict, resolved: Mapping[str, str]) -> dict:
    """The inputs of the workflow: fixed, chosen from the list, or resolved; all named in the registry.

    `resolved` comes from the resolver of the component, never from the request.
    """
    operation = request.get("operation")
    require(operation in REGISTRY["operations"], "OPERATION_NOT_ALLOWED")
    op = REGISTRY["operations"][operation]
    parameters = request.get("parameters") or {}
    require(parameters_allowed(operation, parameters), "PARAMETERS_NOT_ALLOWED")
    require(op["dispatchRef"] == "main" and op["authority"] == "non-release-review-only",
            "REGISTRY_AUTHORITY_MISMATCH")
    for field, value in resolved.items():
        if field.endswith("Commit"):
            sha(value)
        else:
            require(isinstance(value, str) and DIGEST.fullmatch(value) is not None,
                    "INVALID_RESOLVED_DIGEST")
    require(set(op["resolvedInputMapping"].values()) <= set(resolved), "INCOMPLETE_RESOLUTION")
    if "selection" in parameters:
        require(all(resolved.get(k) == v for k, v in parameters["selection"].items()),
                "SELECTION_SUBSTITUTION")
    return {**op["fixedInputs"], **{k: parameters[v] for k, v in op.get("parameterInputMapping", {}).items()},
            **{k: resolved[v] for k, v in op["resolvedInputMapping"].items()}}


def authorize_execution(operation: str) -> None:
    """The switch is the registry on main; changing it takes a pull request."""
    require(REGISTRY["operations"].get(operation, {}).get("activation") == "enabled",
            "EXECUTOR_DISABLED")
