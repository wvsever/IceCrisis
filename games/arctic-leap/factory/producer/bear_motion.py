"""The ten clips of the young polar bear, posed from a few body parameters and placed paws."""
import numpy as np

from core import smoothstep
from rig import Pose, align, rx, ry, rz, two_bone


NEUTRAL = dict(x=0, y=0, z=0, pitch=0, roll=0, yaw=0, pelvis=0, chest=0, hips=0, ribs=0, neck=0, head=0, turn=0, jaw=0, ear=0, tail=0, wide=0,
               FL=(0, 0, 0), FR=(0, 0, 0), HL=(0, 0, 0), HR=(0, 0, 0))  # paws: forward, up, heel lift


def solve(bones, s):
    """Body parameters to a full pose; paw balls are placed, joints follow. wide lets hind paws pass outside the fore paws."""
    s = {**NEUTRAL, **s}
    p = Pose(bones)
    p.set("root")
    p.set("body", ry(s["yaw"]) @ rz(s["roll"]) @ rx(s["pitch"]), offset=np.array([s["x"], s["y"], s["z"]]))
    p.set("pelvis", local=ry(s["hips"]) @ rx(s["pelvis"]))
    p.set("tail", local=rx(s["tail"]))
    p.set("chest", local=ry(s["ribs"]) @ rx(s["chest"]))
    p.set("neck1", local=ry(s["turn"] * .4) @ rx(s["neck"] * .5))
    p.set("neck2", local=ry(s["turn"] * .3) @ rx(s["neck"] * .5))
    p.set("head", local=ry(s["turn"] * .3) @ rx(s["head"]))
    p.set("jaw", local=rx(s["jaw"]))
    for side, m in (("L", 1), ("R", -1)):
        p.set("ear." + side, local=rx(s["ear"]))
        for front, key in ((True, "F" + side), (False, "H" + side)):
            fwd, up, heel = s[key]
            upper, lower, paw, tip = [n + "." + side for n in
                                      (("upperarm", "forearm", "paw", "fingers") if front else ("thigh", "shin", "foot", "toes"))]
            ball = bones[tip][0] + np.array([m * s["wide"] * (-.6 if front else 1), up, fwd])
            rot = rx(heel)
            end = ball + rot @ (bones[paw][0] - bones[tip][0])
            if front:
                swing = np.clip(-fwd * 1.1, -.42, .42)
                p.set("scapula." + side, local=rx(swing))
            p.set(upper)
            a, b = bones[upper][0], bones[lower][0]
            c = bones[paw][0]
            parent = p.rot[bones[upper][2]]
            pole = parent @ np.array([m * (.22 if front else .12), 0, -1 if front else 1])
            mid, end = two_bone(p.pos[upper], end, np.linalg.norm(b - a), np.linalg.norm(c - b), pole)
            p.set(upper, rot=align(parent @ (b - a), mid - p.pos[upper]) @ parent)
            p.set(lower, rot=align(p.rot[upper] @ (c - b), end - mid) @ p.rot[upper])
            p.set(paw, rot=rot)
            # Toes stay flat while the heel peels off, then curl with the lifted paw.
            free = float(smoothstep(0, .065, up))
            p.set(tip, rot=rx((heel + .25) * free))
    return p.finish()


def step(phase, duty, stride, lift, peel=.55, center=0):
    """One paw through stance (constant ground speed) and swing."""
    phase %= 1
    if phase < duty:
        u = phase / duty
        return (center + stride * (.5 - u), 0.0, peel * float(smoothstep(.72, 1, u)))
    u = (phase - duty) / (1 - duty)
    # Leaving and meeting the ground at about its own speed avoids a jerk at either end.
    ground = -.5 * min((1 - duty) / duty, 1)
    travel = float(smoothstep(0, 1, u)) + ground * (2 * u**3 - 3 * u**2 + u)
    return (center + stride * (-.5 + travel), lift * np.sin(np.pi * u ** .85) ** 1.5,
            peel * float(smoothstep(.75, .15, u)) + .45 * np.sin(np.pi * min(u / .7, 1)) ** 2
            - .14 * np.sin(np.pi * max(u - .7, 0) / .3) ** 2)


def spline(keys):
    """Catmull-Rom through sparse (time, pose) keys."""
    times = [k[0] for k in keys]
    poses = [{**NEUTRAL, **k[1]} for k in keys]
    flat = np.array([np.concatenate([np.atleast_1d(np.asarray(v, float)) for v in p.values()]) for p in poses])

    def sample(t):
        i = int(np.clip(np.searchsorted(times, t, "right") - 1, 0, len(times) - 2))
        h = times[i + 1] - times[i]
        u = (t - times[i]) / h
        def slope(j):
            if j in (0, len(times) - 1):
                return np.zeros(flat.shape[1])
            return (flat[j + 1] - flat[j - 1]) / (times[j + 1] - times[j - 1])
        a, b, ma, mb = flat[i], flat[i + 1], slope(i) * h, slope(i + 1) * h
        x = (2 * u**3 - 3 * u**2 + 1) * a + (u**3 - 2 * u**2 + u) * ma + (3 * u**2 - 2 * u**3) * b + (u**3 - u**2) * mb
        # A channel that does not change between keys must not drift: planted paws stay planted.
        x = np.where(a == b, a, x)
        out = dict(zip(NEUTRAL, x[:-12]))
        for name, (fwd, up, heel) in zip(("FL", "FR", "HL", "HR"), x[-12:].reshape(4, 3)):
            out[name] = (fwd, max(up, 0), heel)
        return out
    return sample


def paws(fore, hind, split=0.0):
    f, u, h = fore
    return dict(FL=(f + split, u, h), FR=(f - split, u, h), HL=(hind[0] - split * .7, *hind[1:]), HR=(hind[0] + split * .7, *hind[1:]))


STAND = dict(y=-.012, neck=.10, head=-.08)
CROUCH = dict(y=-.118, z=-.035, pitch=.040, pelvis=-.08, chest=.06, neck=.36, head=-.38, ear=-.35, tail=.1)
AIR = dict(y=.035, z=.02, pitch=-.10, pelvis=.16, chest=-.10, neck=.10, head=.02, ear=-.45, tail=-.5,
           **paws((.215, .150, .55), (-.235, .150, 1.35), .018))


def clips(bones):
    tau = 2 * np.pi

    def run(frames, fn, loop=False):
        """Looping clips repeat their first pose on the last frame."""
        return [solve(bones, fn(i / (frames - 1))) for i in range(frames)]

    def idle(t):
        breath = np.sin(tau * 2 * t)
        return dict(x=.007 * np.sin(tau * t), y=-.012 + .003 * breath, z=.004 * np.sin(tau * t), roll=.012 * np.sin(tau * t),
                    chest=.008 * breath, neck=.10 + .05 * (np.sin(tau * t + .6) - np.sin(.6)),
                    head=-.08 + .04 * np.sin(tau * t), turn=.20 * np.sin(tau * t),
                    ear=.10 * max(0, np.sin(tau * 2 * t)) ** 6, tail=.05 * np.sin(tau * t))

    def walk(t):
        limbs = {k: step(t + o, .64, .27, .055) for k, o in (("HL", 0), ("FL", .75), ("HR", .5), ("FR", .25))}
        # Weight rolls over the supporting side while each girdle turns with its leading paw.
        left, hips, ribs = np.cos(tau * (t - .42)), -.065 * np.cos(tau * t), -.055 * np.cos(tau * (t - .25))
        return dict(wide=.015, x=.014 * left, y=-.030 + .008 * np.cos(tau * 2 * (t - .07)), roll=.040 * left, hips=hips, ribs=ribs,
                    pitch=.012 * np.sin(tau * 2 * t), pelvis=.02 * np.sin(tau * 2 * t + 1), neck=.22 + .045 * np.sin(tau * 2 * t),
                    head=-.17 - .03 * np.sin(tau * 2 * t), turn=-ribs, tail=.06 * np.sin(tau * t), **limbs)

    def gallop(t):
        limbs = {k: step(t + o, .34, .34, lift, .8, center) for k, o, lift, center in
                 (("HL", .0, .070, -.02), ("HR", .90, .070, -.02), ("FL", .48, .095, -.03), ("FR", .38, .095, -.03))}
        # Folded as the hind paws reach in, stretched as they push off; highest in the two suspensions.
        gather = np.cos(tau * (t + .02))
        return dict(wide=.045, y=-.034 + .008 * np.cos(tau * (t + .03)) + .008 * np.cos(tau * 2 * (t - .48)), z=.012 * gather,
                    pitch=.060 * np.sin(tau * t + 1.1),
                    pelvis=-.15 * gather, chest=.11 * gather, neck=.30 - .13 * np.sin(tau * t + 1.1),
                    head=-.20 + .06 * np.sin(tau * t + 1.1), ear=-.35, tail=-.2 + .15 * gather, **limbs)

    crouch = spline([(0, STAND), (.7, {**CROUCH, "y": -.125}), (1, CROUCH)])
    launch = spline([
        (0, CROUCH),
        (.3, dict(y=-.07, z=.055, pitch=-.17, pelvis=.03, chest=-.05, neck=.24, head=-.20, ear=-.4, tail=-.1,
                  **paws((.06, .05, .55), (0, 0, .35)))),
        (.6, dict(y=.040, z=.115, pitch=-.24, pelvis=.13, chest=-.10, neck=.12, head=-.06, ear=-.45, tail=-.4,
                  **paws((.17, .16, .75), (-.03, .022, 1.0), .008))),
        (1, AIR)])

    def airborne(t):
        s = dict(AIR)
        w = np.sin(tau * t)
        s.update(pitch=-.10 + .02 * w, neck=.10 + .03 * w, tail=-.5 + .08 * np.sin(tau * 2 * t))
        s["FL"], s["FR"] = (.233 + .012 * w, .150 + .010 * w, .55), (.197 - .012 * w, .150 - .010 * w, .55)
        return s

    catch = spline([
        (0, AIR),
        (.28, {**AIR, "neck": .02, "head": -.22, "jaw": .42, "chest": -.14, **paws((.20, .24, .35), (-.23, .16, 1.35), .018)}),
        (.5, {**AIR, "z": .04, "neck": .12, "head": .02, "jaw": .10, "chest": -.05, **paws((.26, .27, .75), (-.24, .16, 1.35), .010)}),
        (.72, {**AIR, "neck": .20, "head": .10, "jaw": .05, **paws((.20, .20, .85), (-.225, .15, 1.30), .014)}),
        (1, AIR)])
    land = spline([
        (0, AIR),
        (.20, dict(y=-.035, z=-.01, pitch=.16, pelvis=.04, chest=-.02, neck=-.02, head=-.14, ear=-.4, tail=-.4,
                   **paws((.09, 0, 0), (-.09, .115, 1.0), .015))),
        (.42, dict(y=-.125, z=.012, pitch=.11, pelvis=-.08, chest=.09, neck=.08, head=-.22, ear=-.3, tail=0,
                   **paws((.09, 0, 0), (.02, .008, .25), .015))),
        (.58, dict(y=-.112, z=.015, pitch=.03, pelvis=-.07, chest=.07, neck=.28, head=-.28, ear=-.2, tail=.1,
                   **paws((.09, 0, 0), (.03, 0, 0), .015))),
        (.80, dict(y=-.035, z=.01, neck=.18, head=-.14, FL=(.04, .022, .3), FR=(.075, 0, 0), HL=(.0195, 0, 0), HR=(.0, .012, .2))),
        (1, STAND)])

    def swim(t):
        def paddle(o, reach, depth, base):
            a = tau * (t + o)
            return (base + reach * np.cos(a), depth + .085 * max(np.sin(a), -.75), .55 - .75 * np.sin(a + .5))
        return dict(y=.02 + .010 * np.sin(tau * 2 * t), pitch=-.10, roll=.045 * np.sin(tau * t), pelvis=.10, chest=-.03,
                    neck=-.16 + .03 * np.sin(tau * 2 * t), head=.22, ear=-.2, tail=-.3, yaw=.03 * np.sin(tau * t),
                    FL=paddle(0, .14, .12, .08), FR=paddle(.5, .14, .12, .08),
                    HL=paddle(.55, .075, .11, -.12), HR=paddle(.05, .075, .11, -.12))

    climb = spline([
        (0, swim(0)),
        (.18, dict(y=.09, z=.01, pitch=-.40, neck=.0, head=.16, pelvis=.12, tail=-.3,
                   FL=(.16, .42, .1), FR=(.10, .33, .4), HL=(-.10, .05, .9), HR=(-.08, .08, .9))),
        (.34, dict(y=.13, z=.03, pitch=-.45, neck=.16, head=.08, pelvis=.06, tail=-.2,
                   FL=(.15, .34, 0), FR=(.16, .34, 0), HL=(-.06, .09, .8), HR=(-.09, .05, .9))),
        (.55, dict(y=.10, z=.05, pitch=-.33, neck=.28, head=-.06, pelvis=-.14, chest=.08, tail=0,
                   FL=(.13, .22, 0), FR=(.13, .22, 0), HL=(.08, .17, .45), HR=(-.05, .05, .8))),
        (.75, dict(y=-.04, z=.04, pitch=-.13, neck=.30, head=-.12, pelvis=-.12, chest=.07,
                   FL=(.09, .05, 0), FR=(.09, .05, 0), HL=(.06, .06, .15), HR=(.05, .07, .4))),
        (.88, dict(y=-.055, z=.015, pitch=.0, neck=.24, head=-.16, pelvis=-.04, FL=(.05, .012, .1), FR=(.04, 0, 0),
                   HL=(.03, 0, 0), HR=(.02, .015, .15))),
        (1, STAND)])
    return {"idle": run(97, idle), "walk": run(27, walk), "run": run(14, gallop), "crouch": run(15, crouch),
            "launch": run(10, launch), "airborne": run(25, airborne), "catch": run(15, catch), "land": run(21, land),
            "swim": run(33, swim), "climb": run(41, climb)}
