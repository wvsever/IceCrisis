"""Operator-only durable checkpoint state; no production witness or authority.

The caller supplies an independently retained full anchor on every operation.
A committed advance must be retained externally before the next operation.
"""
import os
import secrets
import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path

from acceptance_revocation import genesis, policy_keys
from revocation_witness import (MAX_CHALLENGE_MS, checked_checkpoint, valid_digest,
                                verify_witnessed_chain)
from verify_acceptance import canonical, need, sha, strict_json

MAX_STATE_BYTES = 16_384
MAX_GENERATION = (1 << 63) - 1


def _configuration(witness_raw, expected_witness_digest, revocation_raw, acceptance_raw):
    need(isinstance(witness_raw, bytes) and 0 < len(witness_raw) <= 65536
         and valid_digest(expected_witness_digest)
         and sha(witness_raw) == expected_witness_digest, "Independent witness policy mismatch")
    policy_keys(revocation_raw, acceptance_raw)
    return {"witnessPolicySHA256": expected_witness_digest,
            "revocationPolicySHA256": sha(revocation_raw),
            "acceptancePolicySHA256": sha(acceptance_raw)}


def _anchor(state):
    return {name: state[name] for name in
            ("storeId", "configuration", "generation", "checkpoint", "lastReceiptSHA256")}


def _validate(raw):
    need(isinstance(raw, bytes) and 0 < len(raw) <= MAX_STATE_BYTES, "Invalid checkpoint state")
    state = strict_json(raw)
    need(isinstance(state, dict) and set(state) == {
        "version", "storeId", "configuration", "generation", "checkpoint",
        "lastReceiptSHA256", "lastObservedAtMs", "pending"}
        and canonical(state) == raw and type(state["version"]) is int and state["version"] == 1
        and valid_digest(state["storeId"])
        and isinstance(state["configuration"], dict)
        and set(state["configuration"]) == {"witnessPolicySHA256", "revocationPolicySHA256",
                                           "acceptancePolicySHA256"}
        and all(valid_digest(v) for v in state["configuration"].values())
        and type(state["generation"]) is int and 0 <= state["generation"] <= MAX_GENERATION
        and (state["lastReceiptSHA256"] is None if state["generation"] == 0
             else valid_digest(state["lastReceiptSHA256"]))
        and type(state["lastObservedAtMs"]) is int and state["lastObservedAtMs"] >= 0,
        "Invalid checkpoint state")
    checked_checkpoint(state["checkpoint"])
    pending = state["pending"]
    if pending is not None:
        need(isinstance(pending, dict) and set(pending) == {"challenge", "startedAtMs"}
             and valid_digest(pending["challenge"]) and pending["challenge"] != "0"*64
             and type(pending["startedAtMs"]) is int and pending["startedAtMs"] > 0
             and pending["startedAtMs"] >= state["lastObservedAtMs"],
             "Invalid pending checkpoint challenge")
    return state


@contextmanager
def _transaction(path):
    path = Path(path)
    need(path.is_file() and not path.is_symlink(), "Checkpoint store not provisioned")
    # The operator owns a private directory; no untrusted writers or path
    # replacement are permitted. rw mode prevents implicit creation.
    db = sqlite3.connect(path.resolve().as_uri() + "?mode=rw", uri=True,
                         timeout=5, isolation_level=None)
    try:
        db.execute("PRAGMA synchronous=FULL")
        db.execute("BEGIN IMMEDIATE")
        yield db
        db.execute("COMMIT")
    except BaseException:
        if db.in_transaction:
            db.execute("ROLLBACK")
        raise
    finally:
        db.close()


def initialize(path, *, witness_raw, expected_witness_digest, revocation_raw,
               acceptance_raw, initial_checkpoint):
    """Explicit, exclusive provisioning. Never recreate an existing store."""
    config = _configuration(witness_raw, expected_witness_digest, revocation_raw, acceptance_raw)
    initial = checked_checkpoint(initial_checkpoint)
    if initial["sequence"] == 0:
        need(initial["digest"] == genesis(revocation_raw), "Invalid initial genesis checkpoint")
    path = Path(path)
    fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    os.close(fd)
    state = {"version":1,"storeId":secrets.token_hex(32),"configuration":config,
             "generation":0,"checkpoint":initial,"lastReceiptSHA256":None,
             "lastObservedAtMs":0,"pending":None}
    with _transaction(path) as db:
        db.execute("CREATE TABLE state (id INTEGER PRIMARY KEY CHECK(id=1), raw BLOB NOT NULL)")
        db.execute("INSERT INTO state VALUES (1,?)", (canonical(state),))
    # A failed provisioning leaves a file requiring explicit operator handling.
    return _anchor(state)


class CheckpointStore:
    def __init__(self, path, *, witness_raw, expected_witness_digest, revocation_raw,
                 acceptance_raw, clock=None):
        self.path = Path(path)
        self.witness_raw = witness_raw
        self.witness_digest = expected_witness_digest
        self.revocation_raw = revocation_raw
        self.acceptance_raw = acceptance_raw
        self.config = _configuration(witness_raw, expected_witness_digest, revocation_raw, acceptance_raw)
        self.clock = clock if clock is not None else lambda: time.time_ns() // 1_000_000

    def _now(self, floor):
        now = self.clock()
        need(type(now) is int and now > 0 and now >= floor, "Trusted checkpoint clock rollback")
        return now

    def _read(self, db, expected_anchor):
        row = db.execute("SELECT raw FROM state WHERE id=1").fetchone()
        need(row is not None, "Missing checkpoint state")
        state = _validate(row[0])
        need(state["configuration"] == self.config, "Checkpoint store policy mismatch")
        need(isinstance(expected_anchor, dict)
             and canonical(expected_anchor) == canonical(_anchor(state)),
             "Independent checkpoint store anchor mismatch")
        return state

    def _write(self, db, state):
        raw = canonical(state)
        _validate(raw)
        need(db.execute("UPDATE state SET raw=? WHERE id=1", (raw,)).rowcount == 1,
             "Missing checkpoint state")

    def issue(self, expected_anchor):
        """Persist a single outstanding unpredictable challenge; resume after restart."""
        with _transaction(self.path) as db:
            state = self._read(db, expected_anchor)
            pending = state["pending"]
            now = self._now(max(state["lastObservedAtMs"],
                                pending["startedAtMs"] if pending else 0))
            if pending is not None and now - pending["startedAtMs"] <= MAX_CHALLENGE_MS:
                return dict(pending, priorCheckpoint=state["checkpoint"])
            pending = {"challenge":secrets.token_hex(32),"startedAtMs":now}
            state["pending"] = pending
            self._write(db, state)
            return dict(pending, priorCheckpoint=state["checkpoint"])

    def consume(self, expected_anchor, receipt_raw, ledger_raw):
        """Authenticate outside the writer transaction; compare-and-commit exact state."""
        with _transaction(self.path) as db:
            state = self._read(db, expected_anchor)
            pending = state["pending"]
            need(pending is not None, "No outstanding checkpoint challenge")
            observed = self._now(max(state["lastObservedAtMs"], pending["startedAtMs"]))
        report = verify_witnessed_chain(
            ledger_raw, self.revocation_raw, self.acceptance_raw,
            receipt_raw=receipt_raw, witness_raw=self.witness_raw,
            expected_witness_digest=self.witness_digest, prior_checkpoint=state["checkpoint"],
            challenge=pending["challenge"], started_ms=pending["startedAtMs"], observed_ms=observed)
        with _transaction(self.path) as db:
            current = self._read(db, expected_anchor)
            need(canonical(current) == canonical(state), "Checkpoint challenge or state changed")
            now = self._now(observed)
            need(now - pending["startedAtMs"] <= MAX_CHALLENGE_MS,
                 "Checkpoint challenge expired before commit")
            need(state["generation"] < MAX_GENERATION, "Checkpoint generation exhausted")
            current.update(generation=state["generation"]+1, checkpoint=report["checkpoint"],
                           lastReceiptSHA256=report["witnessReceiptSHA256"],
                           lastObservedAtMs=now, pending=None)
            self._write(db, current)
            anchor = _anchor(current)
        return dict(report, retainedAnchor=anchor, checkpointStateCommitted=True,
                    committedAtMs=now, externalAnchorRetentionRequired=True)
