"""Share only overlapping claim discovery calls in one service instance."""
import json
import time
from threading import Event, Lock
from ledger import canonical, require
from metrics import elapsed_ns

MAX_WAIT_SECONDS=50
MAX_OBSERVATION_SECONDS=50
MAX_SNAPSHOT_BYTES=450000

class Flight:
    def __init__(self):
        self.done=Event()
        self.started=time.monotonic()
        self.payload=None

class DiscoveryFlight:
    """One bounded in-flight observation, no completed-result cache.

    The service's existing admission semaphore limits callers. Every caller
    still executes the independent ledger transaction. The original observation
    timestamp is retained, and failures never supply partial snapshots.
    """
    def __init__(self,metrics,clock):
        self.lock=Lock()
        self.active=None
        self.metrics=metrics
        self.clock=clock

    def get(self, discover):
        with self.lock:
            leader=self.active is None
            if leader:
                self.active=Flight()
            flight=self.active
            self.metrics.increment("discoveryLeaders" if leader else "discoveryJoined")
        started=time.perf_counter_ns()
        if leader:
            try:
                value=discover()
                require(isinstance(value,dict) and value.get("complete") is True,
                        "DISCOVERY_UNAVAILABLE")
                payload=canonical(value).encode("utf-8")
                require(len(payload)<=MAX_SNAPSHOT_BYTES,"SNAPSHOT_LIMIT")
                self.validate(value,flight)
                flight.payload=payload
            except BaseException:
                self.metrics.increment("discoveryFlightFailed")
                raise
            finally:
                # A later arrival must start a fresh observation, not consume
                # a completed result. Existing joiners hold this flight only.
                with self.lock:
                    self.active=None
                    flight.done.set()
                self.metrics.observe("discoveryLeader",elapsed_ns(started))
        else:
            try:
                remaining=max(0,MAX_WAIT_SECONDS-(time.monotonic()-flight.started))
                if not flight.done.wait(remaining):
                    self.metrics.increment("discoveryJoinTimeout")
                    raise RuntimeError("DISCOVERY_UNAVAILABLE")
            finally:
                self.metrics.observe("discoveryJoin",elapsed_ns(started))
        if flight.payload is None:
            raise RuntimeError("DISCOVERY_UNAVAILABLE")
        # Deserialize separately; no mutable result aliasing between callers.
        result=json.loads(flight.payload)
        self.validate(result,flight)
        return result

    def validate(self,value,flight):
        observed=value.get("observedAt")
        if (type(observed) is not int or
                not 0<=int(self.clock())-observed<=MAX_OBSERVATION_SECONDS or
                time.monotonic()-flight.started>MAX_OBSERVATION_SECONDS):
            self.metrics.increment("discoveryStale")
            raise RuntimeError("DISCOVERY_UNAVAILABLE")
