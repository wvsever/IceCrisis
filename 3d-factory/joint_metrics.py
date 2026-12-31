"""Bounded evaluated parent-relative quaternion kinematics; not anatomical limits."""
import math
import resource
import time

MAX_JOINT_SAMPLES = 1500000


def new_joint_budget():
    return {"jointSamplesRemaining": MAX_JOINT_SAMPLES}


def unit(q):
    if len(q) != 4 or not all(math.isfinite(x) for x in q):
        raise ValueError("invalid quaternion")
    length = math.hypot(*q)
    if length <= 1e-12:
        raise ValueError("zero quaternion")
    return tuple(x / length for x in q)


def rotation_vector(a, b):
    """Shortest rotation b * inverse(a), in the parent coordinate frame."""
    w, x, y, z = a
    v, i, j, k = b
    q = unit((v*w+i*x+j*y+k*z, -v*x+i*w-j*z+k*y,
              -v*y+i*z+j*w-k*x, -v*z-i*y+j*x+k*w))
    if q[0] < 0:
        q = tuple(-x for x in q)
    n = math.hypot(*q[1:])
    if n <= 1e-15:
        return (0., 0., 0.)
    angle = 2 * math.atan2(n, q[0])
    return tuple(angle*x/n for x in q[1:])


class JointMotion:
    def __init__(self, joints, count, duration, budget):
        self.started = time.perf_counter()
        self.joints = tuple(joints)
        self.count = count
        self.dt = duration/(count-1) if count >= 2 else 0
        self.samples = 0
        self.reason = None
        self.first = self.prev = self.first_velocity = self.prev_velocity = None
        self.values = {}
        self.witnesses = {}
        if not joints:
            self.reason = "no-imported-joints"
        elif not (2 <= count <= 3000 and 0 < self.dt < math.inf and len(joints) <= 256):
            self.reason = "invalid-sampling-scope"
        elif len(set(joints)) != len(joints):
            self.reason = "ambiguous-joint-identity"
        elif len(joints)*count > budget["jointSamplesRemaining"]:
            self.reason = "joint-sample-budget"
        else:
            budget["jointSamplesRemaining"] -= len(joints)*count

    @property
    def enabled(self):
        return self.reason is None

    def record(self, key, val, i, t):
        if key not in self.values or val > self.values[key]:
            self.values[key] = val
            rig, bone = self.joints[i]
            self.witnesses[key] = {"rig": rig, "bone": bone, "timeSeconds": t}

    def observe(self, rotations, t):
        if not self.enabled:
            return
        try:
            if (len(rotations) != len(self.joints) or self.samples >= self.count
                    or not math.isclose(t, self.samples*self.dt, rel_tol=1e-8, abs_tol=1e-9)):
                raise ValueError("incomplete or irregular sampling")
            current = tuple(unit(q) for q in rotations)
        except (ValueError, TypeError):
            self.reason = "unsupported-transform-or-sample"
            return
        if self.first is None:
            self.first = current
        if self.prev is not None:
            delta = [rotation_vector(a,b) for a,b in zip(self.prev,current)]
            velocity = [tuple(x/self.dt for x in d) for d in delta]
            for i, d in enumerate(delta):
                self.record("maxJointRotationStepRadians", math.hypot(*d), i, t)
                self.record("maxJointAngularSpeedRadiansPerSecond", math.hypot(*velocity[i]), i, t)
                if self.prev_velocity is not None:
                    self.record("maxJointAngularAccelerationRadiansPerSecondSquared",
                                math.dist(velocity[i],self.prev_velocity[i])/self.dt, i, t-self.dt)
            if self.first_velocity is None:
                self.first_velocity = velocity
            self.prev_velocity = velocity
        for i, (a,b) in enumerate(zip(self.first,current)):
            self.record("maxJointExcursionRadians",math.hypot(*rotation_vector(a,b)),i,t)
        self.prev = current
        self.samples += 1

    def finish(self):
        if self.enabled and self.samples != self.count:
            self.reason = "incomplete-samples"
        if self.enabled:
            t = self.dt*(self.count-1)
            for i,(a,b) in enumerate(zip(self.prev,self.first)):
                self.record("loopJointOrientationDeltaRadians", math.hypot(*rotation_vector(a,b)), i,t)
                self.record("loopJointAngularVelocityDeltaRadiansPerSecond",
                            math.dist(self.prev_velocity[i],self.first_velocity[i]),i,t)
        result = {"status": "measured-scope-only" if self.enabled else "unmeasured",
                  "reason": self.reason, "jointCount": len(self.joints),
                  "sampleCount": self.samples, "expectedSampleCount": self.count,
                  "elapsedSeconds": time.perf_counter()-self.started,
                  "processPeakRssKiB": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
                  "interpretation": "Parent-relative orientation (roots in rig space); shortest-arc sampled finite differences, not anatomical or transition acceptance."}
        if self.enabled:
            result.update(self.values)
            result["witnesses"] = self.witnesses
        return result
