"""REF-03 read-only security preflight. Never grants execution authority.

Only call from trusted main, with GitHub-service metadata acquired independently
of request files. This module does not authenticate its own caller or perform
network calls, ledger writes, cancellation, dispatch or activation.
"""
from __future__ import annotations

import hashlib
import re
import subprocess
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Mapping

from validate import REGISTRY, validate_request

REPOSITORY_ID = 1511689361
REPOSITORY = "wvsever/IceCrisis"
SHA = re.compile(r"[0-9a-f]{40}")
DIGEST = re.compile(r"[0-9a-f]{64}")
REF = re.compile(r"refs/heads/remote-factory/requests/([A-Za-z0-9][A-Za-z0-9_-]{3,63})")
PATH = re.compile(rb"factory-requests/rf-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.json")
MAX_HISTORY = 128
MAX_BATCH = 4
MAX_BYTES = 8192
# Intentionally empty. Owner-qualified identity/installation and runtime evidence
# must be introduced by reviewed changes, not by a requester or a workflow variable.
APPROVED_IDENTITIES: frozenset[tuple[int, str, int]] = frozenset()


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
    """Normalized, independently retrieved GitHub-service event metadata.

    An installation ID must be observed and verified by trusted ingestion.
    A commit author, JSON actor, pusher name, guessed bot login or session ID
    is not a substitute. Missing fields are rejection, not anonymous fallback.
    """
    repository_id: int
    repository: str
    ref: str
    before: str
    after: str
    sender_id: int
    sender_login: str
    sender_kind: str
    installation_id: int
    actor_permission: str
    installation_verified: bool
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
            event.sender_kind in {"User", "Bot"} and
            isinstance(event.sender_login, str) and
            re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9-]{0,99}(?:\[bot\])?", event.sender_login)
            is not None, "UNKNOWN_ACTOR")
    require(type(event.installation_id) is int and event.installation_id > 0 and
            event.installation_verified is True, "UNVERIFIED_INSTALLATION")
    require(event.actor_permission in {"write", "maintain", "admin"}, "NOT_REPOSITORY_WRITER")
    require((event.sender_id, event.sender_login, event.installation_id)
            in APPROVED_IDENTITIES, "IDENTITY_NOT_ALLOWLISTED")
    sha(event.before)
    sha(event.after)
    require(event.before != "0" * 40 and event.after != "0" * 40 and
            event.before != event.after, "INVALID_PUSH_TRANSITION")


class Git:
    """Read immutable Git objects without checking out request code."""
    def __init__(self, root: Path):
        self.root = root

    def run(self, *args: str) -> bytes:
        result = subprocess.run(
            ["git", "--no-replace-objects", "-C", str(self.root), *args],
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=30,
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
    installation_id: int


def inspect_history(git: Git, main: str, event: Push) -> list[Candidate]:
    """Preflight single-commit append. Multi-commit pushes/refresh are not admitted.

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
    for oid in (main, before, after):
        require(git.run("cat-file", "-t", oid).strip() == b"commit", "NOT_COMMIT")
    bases = git.run("merge-base", "--all", main, after).decode("ascii").splitlines()
    require(len(bases) == 1, "AMBIGUOUS_MERGE_BASE")
    base = sha(bases[0])
    require(not git.run("ls-tree", base, "--", "factory-requests"), "BASE_REQUEST_NAMESPACE")
    history = git.run("rev-list", "--reverse", "--max-count=" + str(MAX_HISTORY + 1),
                      base + ".." + after).decode().splitlines()
    require(0 < len(history) <= MAX_HISTORY and history[-1] == after, "HISTORY_LIMIT")
    require(before == (history[-2] if len(history) > 1 else base), "NOT_SINGLE_APPEND")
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
                                            event.installation_id))
        parent = commit
    return candidates


@dataclass(frozen=True)
class PreflightDecision:
    """Redacted, non-authorizing result; persist only through trusted REF-04."""
    code: str
    repository_id: int
    actor_id: int | None
    installation_id: int | None
    ref: str | None
    before: str | None
    after: str | None
    trusted_main: str | None
    observed_tip: str | None
    candidates: tuple[Candidate, ...] = ()
    dispatch_enabled: bool = False

    def audit(self) -> dict:
        return asdict(self)


def preflight(git: Git, main: str, event: Push, event_sha: str) -> PreflightDecision:
    """One read-only entry point for REF-02/04, never an admission capability.

    Caller must independently acquire GitHub service identity and permission
    evidence, event SHA, and fetch the exact branch into origin tracking ref.
    For the first slice a moved branch fails closed; recovery needs its own
    durable authenticated event, not reattribution to a later actor.
    """
    tip = None
    candidates = ()
    try:
        verify_identity(event)
        require(sha(event_sha) == event.after, "EVENT_SHA_MISMATCH")
        main = sha(main)
        tracking = "refs/remotes/origin/" + event.ref.removeprefix("refs/heads/")
        tip = sha(git.run("rev-parse", "--verify", tracking).strip().decode("ascii"))
        require(tip == event.after, "REQUEST_TIP_MOVED")
        candidates = tuple(inspect_history(git, main, event))
        code = "PREFLIGHT_VALID_EXECUTOR_DISABLED"
    except Denied as exc:
        code = str(exc)
    except (OSError, ValueError, TypeError, UnicodeError, subprocess.SubprocessError):
        code = "PREFLIGHT_EVIDENCE_UNAVAILABLE"
    def safe_sha(value):
        return value if isinstance(value, str) and SHA.fullmatch(value) else None

    def safe_id(value):
        return value if type(value) is int and value > 0 else None

    return PreflightDecision(
        code, REPOSITORY_ID,
        safe_id(event.sender_id), safe_id(event.installation_id),
        event.ref if isinstance(event.ref, str) and REF.fullmatch(event.ref) else None,
        safe_sha(event.before), safe_sha(event.after), safe_sha(main), safe_sha(tip),
        candidates,
    )


def replay_decision(candidate: Candidate, existing: Candidate | None) -> str:
    """Pure comparison; REF-04 must make the lookup/insert atomic and durable."""
    if existing is None:
        return "NEW_UNADMITTED"
    require(candidate == existing, "REQUEST_SUBSTITUTION")
    return "EXISTING_RECEIPT_ONLY"


def check_dispatch_mapping(request: dict, resolved: Mapping[str, str]) -> dict:
    """Build only the initial fixed registry mapping, never invoke a workflow.

    Caller must supply a trusted resolver's verified DEV model and hashes.
    Syntax validation is not model eligibility or ancestry verification.
    """
    require(request.get("operation") == "visual.capture", "OPERATION_NOT_ALLOWED")
    p = request.get("parameters", {})
    require(set(p) in ({"game", "stage", "model", "backend", "profile"},
                       {"game", "stage", "model", "backend", "profile", "selection"})
            and all(p.get(k) == v for k, v in
                    {"game": "arctic-leap", "stage": "DEV", "model": "frost",
                     "backend": "both", "profile": "adult-dev-initial"}.items()),
            "PARAMETERS_NOT_ALLOWED")
    op = REGISTRY["operations"]["visual.capture"]
    require(op["workflow"] == "arctic-leap-visual-playtesting.yml" and
            op["dispatchRef"] == "main" and op["authority"] == "non-release-review-only",
            "REGISTRY_AUTHORITY_MISMATCH")
    require(op["fixedInputs"] == {"model_stage": "DEV", "profile": "comprehensive",
            "catalogue_slice": "adult-dev-initial", "backend": "both",
            "build_run": "off", "resource_report": False} and
            op["resolvedInputMapping"] == {"commit": "gameCommit", "model_revision": "revision",
                                          "model_selection_commit": "selectionCommit"},
            "REGISTRY_MAPPING_MISMATCH")
    for field in ("gameCommit", "selectionCommit"):
        sha(resolved.get(field))
    for field in ("revision", "glbSha256", "levelsSha256"):
        value = resolved.get(field)
        require(isinstance(value, str) and DIGEST.fullmatch(value) is not None,
                "INVALID_RESOLVED_DIGEST")
    if "selection" in p:
        require(p["selection"] == {k: resolved[k] for k in
                ("gameCommit", "selectionCommit", "revision")}, "SELECTION_SUBSTITUTION")
    return {**op["fixedInputs"], **{k: resolved[v] for k, v in op["resolvedInputMapping"].items()}}


def authorize_cancel(*_args, **_kwargs) -> None:
    # Not in REF-01 registry. No user/owner/session exception in v1.
    raise Denied("CANCELLATION_NOT_ENABLED")


def authorize_execution(*_args, **_kwargs) -> None:
    # Hard stop even if preflight, a repo variable, a registry edit, or a mock
    # claims success. Replace only in separately reviewed owner activation PR
    # after external bootstrap/response protection and REF-04/08 qualification.
    raise Denied("EXECUTOR_DISABLED")
