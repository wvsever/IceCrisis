"""Offline restoration candidate verification. No restore or witness mutation."""
import hashlib
import os
from pathlib import Path
import stat
import tempfile
import sqlite3
from contextlib import closing

from authority import Authority, Refused, need, sha
from authority_witness import WitnessGuard, WitnessError, valid_token, checkpoint
from verify_acceptance import canonical

MAX_BACKUP_BYTES=1024**3

def stable_digest(path,limit,*,copy_to=None):
    """Hash a bounded standalone rollback-journal SQLite backup.

    When copy_to is provided, capture precisely the bytes hashed into a
    private operator-side snapshot, not another read of the source pathname.

    The caller must supply a quiescent, operator-controlled offline file.
    This is not a mechanism to snapshot a running SQLite database.
    """
    need(not path.is_symlink() and all(not Path(str(path)+suffix).exists()
         and not Path(str(path)+suffix).is_symlink()
         for suffix in ("-wal","-shm","-journal")),"BACKUP_NOT_STANDALONE")
    def identity(info):
        return (info.st_dev,info.st_ino,info.st_size,info.st_mtime_ns,info.st_ctime_ns)
    try:
        # Nonblocking open prevents an accidental FIFO from holding the verifier.
        fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
        with os.fdopen(fd,"rb") as stream:
            start=os.fstat(stream.fileno())
            need(stat.S_ISREG(start.st_mode) and 100<=start.st_size<=limit,"BACKUP_SIZE_OR_TYPE")
            header=stream.read(100)
            # Reject WAL-format or incomplete headers before SQLite opens the file.
            need(len(header)==100 and header[:16]==b"SQLite format 3\0"
                 and header[18:20]==b"\x01\x01","BACKUP_NOT_STANDALONE")
            digest=hashlib.sha256(header)
            if copy_to is not None:
                need(copy_to.write(header)==len(header),"BACKUP_SNAPSHOT_UNAVAILABLE")
            size=len(header)
            while chunk:=stream.read(min(1024*1024,limit-size+1)):
                size+=len(chunk)
                need(size<=limit,"BACKUP_SIZE_OR_TYPE")
                digest.update(chunk)
                if copy_to is not None:
                    need(copy_to.write(chunk)==len(chunk),"BACKUP_SNAPSHOT_UNAVAILABLE")
            need(size==start.st_size and identity(os.fstat(stream.fileno()))==identity(start)
                 and identity(path.stat(follow_symlinks=False))==identity(start),"BACKUP_CHANGED")
        need(all(not Path(str(path)+suffix).exists() and not Path(str(path)+suffix).is_symlink()
                 for suffix in ("-wal","-shm","-journal")),"BACKUP_NOT_STANDALONE")
        return digest.hexdigest(),size
    except OSError:
        raise Refused("BACKUP_UNAVAILABLE") from None

def verify_restoration_candidate(path,manifest,producers,*,witness,witness_epoch,
                                 expected_sha256,max_bytes=MAX_BACKUP_BYTES):
    """Verify one offline candidate against independently supplied trust inputs.

    expected_sha256 must come from the operator's separately retained backup
    evidence, not from hashing an untrusted candidate immediately before calling.
    A matching random witness checkpoint is freshness evidence, not a witness
    signature over database contents. Never restore, replace, provision or advance.
    """
    need(valid_token(expected_sha256),"INVALID_BACKUP_DIGEST")
    need(type(max_bytes) is int and 100<=max_bytes<=MAX_BACKUP_BYTES,"INVALID_BACKUP_LIMIT")
    path=Path(path)
    need(path.is_absolute() and not path.is_symlink(),"INVALID_BACKUP_PATH")
    try:
        guard=WitnessGuard(witness,witness_epoch)
        initial=guard.remote()
        # Do not reopen the input pathname for the SQLite audit. A transient
        # path replacement could otherwise pass both source digest checks.
        with tempfile.TemporaryDirectory(prefix="arctic-restoration-") as directory:
            snapshot=Path(directory)/"candidate.db"
            fd=os.open(snapshot,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
            with os.fdopen(fd,"wb") as stream:
                before=stable_digest(path,max_bytes,copy_to=stream)
            need(before[0]==expected_sha256,"BACKUP_DIGEST_MISMATCH")
            need(stable_digest(snapshot,max_bytes)==before,"BACKUP_SNAPSHOT_MISMATCH")
            store=Authority(snapshot,manifest,producers,None,witness=witness,witness_epoch=witness_epoch)
            audit=store.audit_state()
            need(audit["status"]=="local-state-verified"
                 and audit["witnessCheckpoint"]=="matched-at-observation","BACKUP_AUDIT_REFUSED")
            need(stable_digest(snapshot,max_bytes)==before,"BACKUP_SNAPSHOT_MISMATCH")
            need(stable_digest(path,max_bytes)==before,"BACKUP_CHANGED")
            need(guard.remote()==initial,"WITNESS_STATE_DIVERGED")
            return {"status":"offline-candidate-verified-at-observation",
                    "backupSHA256":before[0],"backupBytes":before[1],
                    "auditInput":"private-exact-byte-snapshot",
                    "witnessSequence":initial[0],"localAudit":audit,
                    "restoreAuthorized":False,"productionReady":False}
    except WitnessError as exc:
        raise Refused(str(exc)) from None
    except OSError:
        raise Refused("BACKUP_SNAPSHOT_UNAVAILABLE") from None

def local_checkpoint(snapshot,manifest,producers,epoch):
    """Read only binding metadata on the private offline snapshot.

    Deliberately not an Authority transaction or a receipt/audit interface.
    The caller must not use this metadata to authorize local state.
    """
    with closing(sqlite3.connect(snapshot.as_uri()+"?mode=ro&immutable=1",
                                 uri=True,timeout=2,isolation_level=None)) as db:
        db.execute("PRAGMA query_only=ON")
        db.execute("PRAGMA trusted_schema=OFF")
        rows=db.execute("SELECT id,version,inventory,policy FROM meta LIMIT 2").fetchall()
        need(len(rows)==1 and rows[0][0]==1
             and rows[0][2]==sha(manifest)
             and rows[0][3]==sha(canonical(sorted(producers))),
             "STATE_BINDING_MISMATCH")
        version=rows[0][1]
        need(type(version) is int and version in (3,5),"WITNESS_CONFIGURATION_MISMATCH")
        if version==5:
            need(db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='successor_attestations'").fetchone()
                 is not None,"STATE_CORRUPT")
        rows=db.execute("SELECT epoch,sequence,token FROM witness_checkpoint LIMIT 2").fetchall()
        need(len(rows)==1 and rows[0][0]==epoch,"WITNESS_EPOCH_MISMATCH")
        try:
            return checkpoint((rows[0][1],rows[0][2]))
        except WitnessError:
            raise Refused("STATE_CORRUPT") from None


def diagnose_restoration_checkpoint(path,manifest,producers,*,witness,witness_epoch,
                                    expected_sha256,max_bytes=MAX_BACKUP_BYTES):
    """Classify a stable observed checkpoint relation, never authorize recovery.

    The input is a quiescent, independently digest-bound offline backup.
    No receipt reads, authority transactions, witness advances or restore writes.
    Checkpoint equality does not establish full local integrity or authorization.
    """
    need(valid_token(expected_sha256),"INVALID_BACKUP_DIGEST")
    need(type(max_bytes) is int and 100<=max_bytes<=MAX_BACKUP_BYTES,"INVALID_BACKUP_LIMIT")
    path=Path(path)
    need(path.is_absolute() and not path.is_symlink(),"INVALID_BACKUP_PATH")
    producers=frozenset(producers)
    need(producers and all(type(p) is int and p>0 for p in producers),"INVALID_POLICY")
    try:
        guard=WitnessGuard(witness,witness_epoch)
        initial=guard.remote()
        with tempfile.TemporaryDirectory(prefix="arctic-witness-diagnostic-") as directory:
            snapshot=Path(directory)/"candidate.db"
            fd=os.open(snapshot,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
            with os.fdopen(fd,"wb") as stream:
                before=stable_digest(path,max_bytes,copy_to=stream)
            need(before[0]==expected_sha256,"BACKUP_DIGEST_MISMATCH")
            need(stable_digest(snapshot,max_bytes)==before,"BACKUP_SNAPSHOT_MISMATCH")
            local=local_checkpoint(snapshot,bytes(manifest),producers,witness_epoch)
            need(stable_digest(snapshot,max_bytes)==before,"BACKUP_SNAPSHOT_MISMATCH")
            need(stable_digest(path,max_bytes)==before,"BACKUP_CHANGED")
            need(guard.remote()==initial,"WITNESS_OBSERVATION_CHANGED")
        if local==initial:
            relation="checkpoint-match"
        elif initial[0]>local[0]:
            relation="remote-ahead"
        elif initial[0]<local[0]:
            relation="local-ahead"
        else:
            relation="same-sequence-different-token"
        return {"status":"offline-checkpoint-relation-observed",
                "relation":relation,"localSequence":local[0],"remoteSequence":initial[0],
                "backupSHA256":before[0],"backupBytes":before[1],
                "observationInput":"private-exact-byte-snapshot",
                "witnessObservation":"unchanged-across-observation",
                "localIntegrityAudit":"not-performed","receiptAccessAuthorized":False,
                "restoreAuthorized":False,"repairAuthorized":False,
                "productionReady":False}
    except WitnessError as exc:
        # Never disclose arbitrary adapter-supplied exception text or tokens.
        code=str(exc)
        raise Refused(code if code in ("WITNESS_INVALID_EPOCH","WITNESS_INVALID_RESPONSE",
                                       "WITNESS_UNAVAILABLE") else "WITNESS_UNAVAILABLE") from None
    except sqlite3.Error:
        raise Refused("STATE_UNAVAILABLE") from None
    except OSError:
        raise Refused("BACKUP_SNAPSHOT_UNAVAILABLE") from None
