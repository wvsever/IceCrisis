"""Offline restoration candidate verification. No restore or witness mutation."""
import hashlib
import os
from pathlib import Path
import stat
import tempfile

from authority import Authority, Refused, need
from authority_witness import WitnessGuard, WitnessError, valid_token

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
