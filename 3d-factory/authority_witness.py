"""Independent monotonic witness contract for isolated authority verification.

The adapter must implement linearizable, durable read(epoch) and
advance(epoch, expected, successor) (compare-and-swap, no reset or rewind).
A timeout is ambiguous, not evidence that an advance failed. No adapter or
credentials are provisioned by this module.

Adapter calls run while SQLite's sole writer slot is held. The guard stops
waiting after a deadline, on a separate thread, so adapters must be thread safe.
It cannot cancel the adapter call: a late advance may still take effect, which
the exact checkpoint comparison then fences.
"""
import queue
import re
import secrets
import threading
import time

WITNESS_DEADLINE_SECONDS=5
# Bounds threads left behind by a hung adapter.
MAX_OUTSTANDING_CALLS=8

class WitnessError(ValueError):
    pass

def require(condition, code):
    if not condition:
        raise WitnessError(code)

def valid_token(value):
    return isinstance(value,str) and re.fullmatch(r"[a-f0-9]{64}",value) is not None

def checkpoint(value):
    require(type(value) is tuple and len(value)==2 and type(value[0]) is int
            and 0<=value[0]<2**63 and valid_token(value[1]),"WITNESS_INVALID_RESPONSE")
    return value

class WitnessGuard:
    def __init__(self, adapter, epoch):
        require(valid_token(epoch),"WITNESS_INVALID_EPOCH")
        self.adapter=adapter
        self.epoch=epoch
        self.slots=threading.BoundedSemaphore(MAX_OUTSTANDING_CALLS)

    def call(self,operation,*args):
        """One adapter call, never retried; TimeoutError leaves its effect unknown."""
        end=time.monotonic()+WITNESS_DEADLINE_SECONDS
        if not self.slots.acquire(timeout=WITNESS_DEADLINE_SECONDS):
            raise TimeoutError
        outcome=queue.SimpleQueue()
        def run():
            try:
                result=(operation(*args),None)
            except BaseException as exc:
                result=(None,exc)
            finally:
                self.slots.release()
            outcome.put(result)
        try:
            threading.Thread(target=run,daemon=True).start()
        except BaseException:
            self.slots.release()
            raise
        try:
            value,error=outcome.get(timeout=max(0,end-time.monotonic()))
        except queue.Empty:
            raise TimeoutError from None
        if error is not None:
            raise error
        return value

    def remote(self):
        try:
            return checkpoint(self.call(self.adapter.read,self.epoch))
        except WitnessError:
            raise
        except Exception:
            raise WitnessError("WITNESS_UNAVAILABLE") from None

    def genesis(self):
        value=self.remote()
        require(value[0]==0,"WITNESS_ALREADY_ADVANCED")
        return value

    def check(self,db):
        rows=db.execute("SELECT epoch,sequence,token FROM witness_checkpoint").fetchall()
        require(len(rows)==1 and rows[0][0]==self.epoch,"WITNESS_EPOCH_MISMATCH")
        local=checkpoint((rows[0][1],rows[0][2]))
        require(self.remote()==local,"WITNESS_STATE_DIVERGED")
        return local

    def before_commit(self,db,previous):
        # Advance external state before SQLite commit. If either response or
        # commit is lost, old local state must NEVER be allowed to catch up by
        # inventing a checkpoint or rewinding the witness.
        require(previous[0]<2**63-1,"WITNESS_SEQUENCE_EXHAUSTED")
        successor=(previous[0]+1,secrets.token_hex(32))
        result=db.execute("UPDATE witness_checkpoint SET sequence=?,token=? "
                          "WHERE epoch=? AND sequence=? AND token=?",
                          (*successor,self.epoch,*previous))
        require(result.rowcount==1,"WITNESS_STATE_DIVERGED")
        try:
            confirmed=checkpoint(self.call(self.adapter.advance,self.epoch,previous,successor))
        except WitnessError:
            raise
        except Exception:
            raise WitnessError("WITNESS_ADVANCE_UNCERTAIN") from None
        require(confirmed==successor,"WITNESS_STATE_DIVERGED")
        # Never retry with a different token after an uncertain response.
        # A later transaction can proceed only if local and external state match.
