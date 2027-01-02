"""The clips of the young polar bear, posed from a few body parameters and placed paws."""
import numpy as np

from bear_rig import LID_CLOSED, LIDLOW_CLOSED
from core import smoothstep
from rig import Pose, align, rx, ry, rz, spring, two_bone, track, unit_direction


FPS = 24

# The game's way out of the water: BEAR.swimHeight, the mean top of its floes, RECOVERY.bodyClearance and .climbInset.
SWIM_HEIGHT, ICE_TOP, CLEARANCE, INSET = -.47, .255, .45, .5

PAWS = ("FL", "FR", "HL", "HR")
NEUTRAL = dict(
    x=0, y=0, z=0, pitch=0, roll=0, yaw=0,
    pelvis=0, hips=0, hiproll=0, chest=0, ribs=0, ribroll=0,   # pitch, yaw and roll of either end of the trunk
    neck=0, head=0, turn=0, tilt=0, jaw=0, tongue=0, blink=0, earL=0, earR=0, tail=0, wag=0,
    belly=0, elbow=0, knee=0, shrugL=0, shrugR=0, floor=0,     # belly drop, joints outwards, shoulder blades up, height of the ground
    **{k: (0, 0, 0, 0, 0) for k in PAWS})                      # paws: forward, up, heel lift, outward, extra turn out


def paw(*values):
    return tuple(values) + (0,) * (5 - len(values))


def pose(base=NEUTRAL, **changes):
    return {**base, **{k: paw(*v) if k in PAWS else v for k, v in changes.items()}}


def solve(bones, s, soft=None):
    """Body parameters to a full pose; paw balls are placed, joints follow. soft moves loose flesh, in metres."""
    s, soft = pose(**s), soft or {}
    p = Pose(bones)
    p.set("root")
    p.set("body", ry(s["yaw"]) @ rz(s["roll"]) @ rx(s["pitch"]), offset=np.array([s["x"], s["y"], s["z"]]))
    p.set("belly", offset=soft.get("belly", 0) - np.array([0, s["belly"], 0]))
    p.set("pelvis", local=ry(s["hips"]) @ rz(s["hiproll"]) @ rx(s["pelvis"]))
    p.set("tail", local=ry(s["wag"]) @ rx(s["tail"]))
    p.set("chest", local=ry(s["ribs"]) @ rz(s["ribroll"]) @ rx(s["chest"]))
    p.set("neck1", local=ry(s["turn"] * .4) @ rx(s["neck"] * .5))
    p.set("neck2", local=ry(s["turn"] * .3) @ rx(s["neck"] * .5))
    p.set("head", local=ry(s["turn"] * .3) @ rz(s["tilt"]) @ rx(s["head"]))
    p.set("jaw", local=rx(s["jaw"]))
    p.set("tongue", local=rx(s["tongue"]))
    for side, m in (("L", 1), ("R", -1)):
        ear = s["ear" + side]
        p.set("ear." + side, local=rx(ear) @ ry(-m * .5 * ear))
        p.set("lid." + side, local=rx(LID_CLOSED * s["blink"]))
        p.set("lidlow." + side, local=rx(LIDLOW_CLOSED * s["blink"]))
        p.set("ham." + side, offset=soft.get("ham." + side))
        for end in "FH":
            front = end == "F"
            fwd, up, heel, out, toe = s[end + side]
            upper, lower, foot, tip = [n + "." + side for n in
                                       (("upperarm", "forearm", "paw", "fingers") if front else ("thigh", "shin", "foot", "toes"))]
            # A paw rolls over its own toes, which point a little outwards at rest.
            ahead = bones[tip][1] - bones[tip][0]
            aim, heading = ry(np.arctan2(ahead[0], ahead[2])), ry(m * toe)

            def roll(angle):
                return heading @ aim @ rx(angle) @ aim.T
            ball = bones[tip][0] + np.array([m * out, up, fwd])
            a, b, c = (bones[n][0] for n in (upper, lower, foot))
            la, lb = np.linalg.norm(b - a), np.linalg.norm(c - b)
            if front:
                # The shoulder blade swings with the leg and slides up over the ribs under load.
                p.set("scapula." + side, local=rx(-.42 * np.tanh(2.6 * fwd)), offset=p.rot["chest"] @ np.array([0, s["shrug" + side], 0]))
            p.set(upper)
            root, parent = p.pos[upper], p.rot[bones[upper][2]]

            def ankle(lift):
                return ball + roll(lift) @ (c - bones[tip][0])
            # A leg that trails at full length lifts its heel, as in life, instead of dragging the paw.
            far = .985 * (la + lb)
            if up < s["floor"] + .03 and fwd < 0 and np.linalg.norm(ankle(heel) - root) > far:
                low, high = heel, 1.3
                for _ in range(24):
                    mid = (low + high) / 2
                    low, high = (mid, high) if np.linalg.norm(ankle(mid) - root) > far else (low, mid)
                heel = high
            target = ankle(heel)
            # Elbows point back and knees forward; a leg along that line folds them down or up instead of flipping over.
            along = (parent.T @ unit_direction(target - root, upper + " target"))[2]
            pole = parent @ (np.array([m * (.22 + s["elbow"]), -.95 * along, -1]) if front else np.array([m * (.12 + s["knee"]), .35 * max(along, 0), 1]))
            mid, end_ = two_bone(root, target, la, lb, pole)
            p.set(upper, rot=align(parent @ (b - a), mid - root) @ parent)
            p.set(lower, rot=align(p.rot[upper] @ (c - b), end_ - mid) @ p.rot[upper])
            p.set(foot, rot=roll(heel))
            # Toes stay flat while the heel peels off, then curl with the lifted paw.
            free = float(smoothstep(0, .11, abs(up - s["floor"])))
            p.set(tip, rot=roll((heel + .25) * free))
    return p.finish()


def step(phase, duty, stride, lift, peel=.55, center=0, fold=.45, out=0, toe=0, base=0, strike=0):
    """One paw through stance (constant ground speed) and swing. fold curls the lifted paw, strike lands it on its heel."""
    phase %= 1
    if phase < duty:
        u = phase / duty
        down = strike * float(smoothstep(.16, 0, u))
        return paw(center + stride * (.5 - u), .13 * np.sin(down), peel * float(smoothstep(.70, 1, u)) - down, base)
    u = (phase - duty) / (1 - duty)
    # Match the stance velocity at toe-off and touchdown, in normalized swing time.
    # A plantigrade paw must briefly continue moving backwards relative to the body
    # at both contacts; otherwise its world-space velocity jumps at the phase boundary.
    # Keep the existing central swing trajectory, tapering the tangent correction
    # towards mid-swing to limit changes to the authored reach envelope.
    slope = -(1 - duty) / duty
    ground = -.5 * min((1 - duty) / duty, 1)
    tangent = u * (1 - u) * (1 - 2 * u)
    travel = (float(smoothstep(0, 1, u)) + ground * tangent
              + (slope - ground) * tangent * (1 - 2 * u)**4)
    # Lateral excursion and toe turn must also enter and leave stance at rest.
    # Preserve the mid-swing maximum, but avoid the contact velocity jump of sin(pi*u).
    arc, reach = np.sin(np.pi * u) ** 2, float(smoothstep(.55, 1, u))
    # Regularize the fractional-power lift only immediately at contact.
    # The closest non-contact sample of the authored 24 Hz walk/run clips
    # is at u ~= .005398; a wider taper changes reach and planted-paw tests.
    # A ninth-degree envelope has four vanishing derivatives at each join,
    # retaining bounded contact acceleration without changing any gait key.
    # This is continuous-curve regularization, not a change to exported poses.
    def ease(t):
        if t <= 0.:
            return 0.
        if t >= 1.:
            return 1.
        return t**5 * (126 + t * (-420 + t * (540 + t * (-315 + 70 * t))))
    clearance = lift * np.sin(np.pi * u ** .85) ** 1.5 * ease(u / .005) * ease((1 - u) / .005)
    return paw(center + stride * (-.5 + travel), clearance + .13 * np.sin(strike) * reach,
               peel * float(smoothstep(.75, .15, u)) + fold * np.sin(np.pi * min(u / .75, 1)) ** 2 - strike * reach
               - .14 * np.sin(np.pi * max(u - .7, 0) / .3) ** 2, base + out * arc, toe * arc)


def act(last, start, end, **channels):
    """Poses for frames 0..last. Each channel has its own (frame, value) keys, so that parts of the body can lead and trail."""
    curves = {}
    for name in NEUTRAL:
        keys = [(f, paw(*v) if name in PAWS else v) for f, v in channels.pop(name, [])]
        curves[name] = track([(0, start[name]), *keys, (last, end[name])])
    if channels:
        raise ValueError(f"Unknown channels {sorted(channels)}")
    return [{n: c(f) for n, c in curves.items()} for f in range(last + 1)]


def both(f, u=0, h=0, out=0, toe=0, split=0.0):
    """A left and right pair of paws, one leading."""
    return paw(f + split, u, h, out, toe), paw(f - split, u, h, out, toe)


def pair(names, *args, **kwargs):
    return dict(zip(names, both(*args, **kwargs)))


STAND = pose(pelvis=.06, neck=.19, head=-.15)
CROUCH = pose(y=-.140, z=-.078, pitch=-.085, pelvis=-.19, chest=.13, neck=.46, head=-.34, earL=-.30, earR=-.30, tail=.15, knee=.55, elbow=.15,
              shrugL=.018, shrugR=.018, blink=.22, HL=(-.012, 0, 0, .035), HR=(.004, 0, 0, .035))
# Stretched out after take-off, and gathered for the landing.
AIR = pose(y=.030, z=.040, pitch=.03, pelvis=.08, chest=-.06, neck=.10, head=-.12, earL=-.50, earR=-.50, tail=-.45,
           **pair(("FL", "FR"), .405, .250, .22, .01, split=.022), **pair(("HL", "HR"), -.45, .190, 2.15, -.005, split=-.022))
GATHER = pose(y=.005, z=-.015, pitch=.10, pelvis=-.20, chest=.10, neck=.26, head=-.26, earL=-.30, earR=-.30, tail=.05, knee=.12,
              **pair(("FL", "FR"), .200, .045, .05, .012, split=.014), **pair(("HL", "HR"), .075, .045, .30, .025, split=-.018))


# A cub sits on its rump between its hind paws, its fore paws straight under its shoulders.
SIT = pose(y=-.150, z=.012, pitch=-.60, pelvis=-.34, chest=.16, neck=.36, head=.12, tail=.5, knee=1.1, belly=.012,
           FL=(.006, 0, 0, .010), FR=(-.010, 0, 0, .010), HL=(.085, 0, 0, .062, .30), HR=(.070, 0, 0, .066, .34))
# In the air it does not stretch like the adult: round, with its legs hanging down and spread and its ears flying up. Then it pulls them in.
YOUNG_AIR = pose(y=.034, z=.018, pitch=-.07, pelvis=-.10, chest=.08, neck=-.02, head=.02, earL=.26, earR=.20, tail=.30, knee=.45, elbow=.45,
                 **pair(("FL", "FR"), .215, .155, .95, .050, split=.030), **pair(("HL", "HR"), -.190, .125, 1.35, .045, split=-.030))
YOUNG_GATHER = pose(y=.012, z=-.004, pitch=.06, pelvis=-.26, chest=.16, neck=.16, head=-.16, earL=.05, earR=.02, tail=.10, knee=.60, elbow=.35,
                    **pair(("FL", "FR"), .150, .070, .35, .040, split=.020), **pair(("HL", "HR"), .060, .085, .55, .050, split=-.022))
# Metres that a cub of size 1 covers in one cycle. The games measure it in the clips (arctic-engine/creatures/gait.ts).
YOUNG_WALK, YOUNG_RUN = .30, .95
# The same for the adult at full speed, and how much slower the clip plays than the bear gallops in the games: the paws are down so briefly that it needs more poses.
GALLOP, SLOWED = 1.62, 3


def swim_forepaw(phase):
    """Alternating pectoral paddle: deep, wide pull and folded, shallow recovery.

    The paw reaches forward to just under the surface, sweeps down and back, and comes
    forward again close under the body. The curve is smooth through both
    reversals. The climb starts from the exact phase-zero pose. See Pagano et al. (2019), doi:10.1111/mms.12556
    for subadult polar bear aquatic locomotion; dimensions here are authored.
    """
    t = 2 * np.pi * (phase % 1)
    a = t + .02 * np.sin(t)
    s, c = np.sin(a), np.cos(a)
    pull = float(smoothstep(-.35, .35, s))
    depth = .080 + .200 * c - (.095 - .010 * s) * s
    return paw(.110 + .215 * c, depth, 1.1 - c - .625 * s + .356 * pull,
               .035 + .060 * s, .14 * s)


def climb_path(frame, last=40):
    """Where the game has the bear's origin, from the ice edge and from the ice top, while it climbs out."""
    u = frame / last
    return (-CLEARANCE + (CLEARANCE + INSET) * float(smoothstep(.3, 1, u)),
            (SWIM_HEIGHT - ICE_TOP) * (1 - float(smoothstep(0, .7, u))))


def clips(bones, young=False):
    """`young`: a cub sits down when it waits, walks in short high waddling steps and bounds instead of loping.
    It hops with hanging legs and lands on its fore paws with its rump in the air, paddles fast with its nose up, and slips as it scrambles out of the water. Crouch and catch are the adult's."""
    tau = 2 * np.pi
    air, stand = pose(YOUNG_AIR if young else AIR), pose(STAND)

    def finish(params, loop=False, slowed=1):
        """Solves every frame twice: the second time belly and thighs lag behind the movement of the first."""
        first = [solve(bones, s) for s in params]
        soft = {}
        for name, most, hertz in (("belly", .012, 2.6), ("ham.L", .005, 3.4), ("ham.R", .005, 3.4)):
            soft[name] = spring(np.array([p.pos[name] for p in first]), hertz, .35, most, FPS * slowed, loop)
        return [solve(bones, s, {n: v[i] for n, v in soft.items()}) for i, s in enumerate(params)]

    def cycle(frames, fn, slowed=1):
        """Looping clips repeat their first pose on the last frame."""
        return finish([pose(**fn(i / (frames - 1))) for i in range(frames - 1)] + [pose(**fn(0))], True, slowed)

    def breathing(last, count):
        """In faster than out, with a short rest between breaths."""
        t = np.arange(last + 1) * count / last % 1
        return smoothstep(0, .38, t) * smoothstep(.92, .40, t)

    def idle():
        last = 288
        s = act(last, stand, stand,
                x=[(34, 0), (72, .021), (128, .018), (170, -.020), (232, -.016), (262, .004)],
                z=[(40, 0), (80, -.010), (140, .006), (190, -.006), (240, .006)],
                roll=[(34, 0), (74, .022), (128, .018), (172, -.022), (232, -.016)],
                hiproll=[(30, 0), (66, -.045), (126, -.036), (164, .045), (230, .034), (266, 0)],
                ribroll=[(40, 0), (80, .018), (170, -.02), (250, 0)],
                turn=[(20, 0), (46, -.10), (78, -.07), (96, -.36), (150, -.32), (178, .16), (206, .24), (236, .20), (262, -.03)],
                neck=[(20, .19), (52, .24), (92, .21), (112, .05), (146, .08), (182, .30), (212, .36), (240, .32), (268, .18)],
                head=[(24, -.15), (56, -.14), (96, -.19), (110, -.30), (117, -.21), (121, -.30), (126, -.22), (131, -.31), (150, -.20),
                      (186, -.11), (216, -.13), (270, -.16)],
                tilt=[(90, 0), (112, .05), (150, .03), (190, -.05), (230, -.03)],
                earL=[(58, 0), (60, -.42), (63, .10), (67, 0), (100, .14), (150, .10), (196, 0)],
                earR=[(98, 0), (108, .12), (150, .06), (201, 0), (203, -.40), (205, .05), (207, -.28), (211, 0)],
                blink=[(63, 0), (65, 1), (66, 1), (69, 0), (173, 0), (175, 1), (176, 1), (180, 0), (241, 0), (243, 1), (244, 1), (247, 0)],
                tail=[(70, 0), (76, .12), (84, -.04), (92, 0), (220, 0), (226, -.10), (236, 0)],
                wag=[(70, 0), (75, .12), (82, -.10), (90, 0)],
                FR=[(80, (0, 0, 0)), (84, (.004, .020, .42)), (88, (.012, .022, .25)), (92, (.010, 0, 0)), (150, (.010, 0, 0)),
                    (242, (.010, 0, 0)), (246, (.006, .018, .38)), (251, (0, 0, 0))])
        for p, b in zip(s, breathing(last, 3)):
            p["y"] += .0035 * b
            p["belly"] += .012 * b
            p["chest"] -= .016 * b
            p["neck"] += .012 * b
            p["shrugL"] += .004 * b
            p["shrugR"] += .004 * b
        return finish(s, True)

    def walk(t):
        fore = dict(duty=.72, stride=.39 * 26 / FPS * .72, lift=.060, peel=.75, fold=.65, out=.036, toe=-.16, center=.012, base=-.012)
        hind = {**fore, "lift": .050, "peel": .60, "fold": .40, "out": .012, "toe": .06, "center": .010, "base": -.006, "strike": .13}
        limbs = {k: step(t + o, **(fore if k[0] == "F" else hind)) for k, o in (("HL", 0), ("FL", .75), ("HR", .5), ("FR", .25))}
        # Hips and shoulders each roll over their own supporting leg; the shoulders follow a quarter stride later.
        hind_left, fore_left = np.cos(tau * (t - .34)), np.cos(tau * (t - .60))
        twice = lambda o: np.cos(2 * tau * (t - o))
        return dict(x=.016 * np.cos(tau * (t - .47)), y=-.020 + .007 * twice(.09), z=.004 * twice(.2), roll=.018 * np.cos(tau * (t - .47)),
                    pitch=.014 * twice(.33), hips=-.085 * np.cos(tau * (t - .02)), hiproll=.060 * hind_left, pelvis=.03 + .025 * twice(.12),
                    ribs=-.075 * np.cos(tau * (t - .27)), ribroll=.050 * fore_left, chest=.03 + .020 * twice(.38),
                    shrugL=.013 * fore_left, shrugR=-.013 * fore_left,
                    neck=.30 + .045 * twice(.40), head=-.23 - .030 * twice(.46), turn=.115 * np.cos(tau * (t - .66)), tilt=-.03 * np.cos(tau * (t - .70)),
                    earL=-.06 + .03 * twice(.5), earR=-.06 + .03 * twice(.5), tail=.05 * twice(.25), wag=.12 * np.cos(tau * (t - .12)), **limbs)

    def lope(t):
        # Hind pair, fore pair, then one short flight with the legs gathered under the body.
        fore = dict(duty=.43, stride=1.85 * 13 / FPS * .43, lift=.085, peel=1.0, fold=.95, out=.020, toe=-.10, center=-.016, base=-.028)
        hind = {**fore, "lift": .065, "peel": .95, "fold": .45, "out": .015, "toe": .05, "center": .015, "base": .022}
        limbs = {k: step(t + o, **(fore if k[0] == "F" else hind)) for k, o in (("HL", 0), ("HR", .91), ("FL", .60), ("FR", .51))}
        gather, rock = np.cos(tau * (t - .975)), np.cos(tau * (t - .22))
        return dict(y=-.054 + .017 * np.cos(tau * (t - .97)) + .006 * np.cos(2 * tau * (t - .47)), z=.012 * np.cos(tau * (t - .9)),
                    pitch=-.01 - .080 * rock, roll=.018 * np.cos(tau * (t - .1)),
                    pelvis=-.09 - .215 * gather + .03 * np.cos(2 * tau * (t - .02)), hips=-.05 * np.cos(tau * (t - .02)),
                    hiproll=.03 * np.cos(tau * (t - .15)), chest=.05 + .185 * gather, ribs=.05 * np.cos(tau * (t - .47)), ribroll=.03 * np.cos(tau * (t - .7)),
                    shrugL=.014 * np.cos(tau * (t - .62)), shrugR=.014 * np.cos(tau * (t - .71)),
                    neck=.36 + .10 * np.cos(tau * (t - .30)) - .10 * gather, head=-.29 - .085 * np.cos(tau * (t - .36)) - .03 * gather,
                    turn=.03 * np.cos(tau * (t - .5)), jaw=.020 + .018 * np.cos(tau * (t - .1)), earL=-.35 + .09 * np.cos(tau * (t - .15)),
                    earR=-.35 + .09 * np.cos(tau * (t - .2)), tail=-.15 + .25 * np.cos(tau * (t - .08)), **limbs)

    def gallop(t):
        """Full speed. The paws reach no farther than in the lope, but push harder: they are down for a shorter part of the cycle,
        and after the fore pair the bear flies for a quarter of it with its legs gathered."""
        fore = dict(duty=.27, stride=GALLOP * .27, lift=.120, peel=1.0, fold=1.05, out=.018, toe=-.10, center=-.040, base=-.030)
        hind = {**fore, "lift": .090, "peel": .95, "fold": .50, "out": .015, "toe": .05, "center": .022, "base": .022}
        limbs = {k: step(t + o, **(fore if k[0] == "F" else hind)) for k, o in (("HL", 0), ("HR", .91), ("FL", .62), ("FR", .53))}
        gather, rock = np.cos(tau * (t - .90)), np.cos(tau * (t - .15))
        return dict(y=-.050 + .022 * np.cos(tau * (t - .87)) + .008 * np.cos(2 * tau * (t - .13)), z=.014 * np.cos(tau * (t - .8)),
                    pitch=-.01 - .080 * rock, roll=.018 * np.cos(tau * (t - .05)),
                    pelvis=-.08 - .25 * gather + .03 * np.cos(2 * tau * (t - .95)), hips=-.05 * np.cos(tau * (t - .95)),
                    hiproll=.03 * np.cos(tau * (t - .08)), chest=.05 + .205 * gather, ribs=.05 * np.cos(tau * (t - .38)), ribroll=.03 * np.cos(tau * (t - .60)),
                    shrugL=.014 * np.cos(tau * (t - .51)), shrugR=.014 * np.cos(tau * (t - .60)),
                    neck=.34 + .11 * np.cos(tau * (t - .22)) - .09 * gather, head=-.28 - .095 * np.cos(tau * (t - .28)) - .03 * gather,
                    turn=.03 * np.cos(tau * (t - .42)), jaw=.030 + .022 * np.cos(tau * t), earL=-.42 + .09 * np.cos(tau * (t - .07)),
                    earR=-.42 + .09 * np.cos(tau * (t - .12)), tail=-.20 + .25 * np.cos(tau * (t - .98)), **limbs)

    def idle_young():
        """It sits down, looks about, tilts its head at something, calls with its nose up, and stands up again."""
        last = 288
        s = act(last, stand, stand,
                y=[(16, 0), (30, -.050), (46, -.152), (52, SIT["y"]), (222, SIT["y"]), (236, -.085), (252, .004)],
                z=[(16, 0), (30, -.020), (48, SIT["z"]), (222, SIT["z"]), (236, .030), (254, .004)],
                pitch=[(16, 0), (30, -.16), (47, -.62), (54, SIT["pitch"]), (222, SIT["pitch"]), (236, -.26), (254, .02)],
                pelvis=[(16, .06), (30, -.10), (48, SIT["pelvis"]), (222, SIT["pelvis"]), (238, -.16), (256, .06)],
                chest=[(18, 0), (48, SIT["chest"]), (222, SIT["chest"]), (238, .12), (256, 0)],
                neck=[(16, .19), (30, .26), (50, SIT["neck"]), (82, .30), (112, .40), (138, .40), (152, .12), (176, .10), (194, .36), (222, SIT["neck"]), (238, .34), (256, .19)],
                head=[(16, -.15), (50, SIT["head"]), (82, .10), (112, .14), (138, .14), (152, -.14), (176, -.16), (194, .12), (222, SIT["head"]), (238, -.06), (256, -.15)],
                turn=[(20, 0), (50, .05), (66, .42), (88, .46), (108, -.10), (138, -.16), (152, 0), (178, .03), (196, -.44), (214, -.40), (232, 0)],
                tilt=[(98, 0), (110, .26), (136, .28), (146, 0), (200, -.04), (226, 0)],
                jaw=[(150, 0), (156, .19), (168, .22), (175, .04), (180, 0)], tongue=[(150, 0), (158, -.05), (172, 0)],
                x=[(20, 0), (28, .012), (36, -.012), (46, 0), (226, 0), (234, -.012), (242, .012), (250, 0)],
                roll=[(20, 0), (28, .030), (36, -.030), (46, 0), (226, 0), (234, -.030), (242, .030), (252, 0)],
                tail=[(20, 0), (48, SIT["tail"]), (226, SIT["tail"]), (250, 0)], belly=[(20, 0), (50, SIT["belly"]), (222, SIT["belly"]), (250, 0)],
                knee=[(20, 0), (44, SIT["knee"]), (226, SIT["knee"]), (252, 0)],
                blink=[(60, 0), (62, 1), (63, 1), (66, 0), (104, 0), (106, 1), (107, 1), (110, 0), (150, 0), (156, .7), (170, .7), (176, 0), (204, 0), (206, 1), (207, 1), (210, 0)],
                earL=[(62, 0), (68, .14), (90, .10), (110, .16), (138, .14), (152, -.35), (174, -.30), (182, 0), (200, .12), (226, 0)],
                earR=[(74, 0), (76, -.40), (79, .05), (110, .14), (138, .14), (152, -.35), (174, -.30), (182, 0), (200, .10), (226, 0)],
                FL=[(24, (0, 0, 0)), (30, (.003, .020, .30, .005)), (36, SIT["FL"]), (244, SIT["FL"]), (250, (.003, .018, .30, .005)), (256, (0, 0, 0))],
                FR=[(34, (0, 0, 0)), (40, (-.005, .020, .30, .005)), (46, SIT["FR"]), (250, SIT["FR"]), (256, (-.005, .018, .30, .005)), (262, (0, 0, 0))],
                HL=[(22, (0, 0, 0)), (28, (.045, .028, .25, .032, .15)), (34, SIT["HL"]), (236, SIT["HL"]), (242, (.045, .030, .25, .032, .15)), (248, (0, 0, 0))],
                HR=[(30, (0, 0, 0)), (36, (.036, .028, .25, .034, .17)), (42, SIT["HR"]), (228, SIT["HR"]), (234, (.036, .030, .25, .034, .17)), (240, (0, 0, 0))])
        for p, b in zip(s, breathing(last, 5)):
            p["y"] += .0025 * b
            p["belly"] += .009 * b
            p["chest"] -= .012 * b
            p["neck"] += .009 * b
        return finish(s, True)

    def walk_young(t):
        """Short high steps with the paws set wide: the heavy head nods, the rump swings out over each hind leg."""
        fore = dict(duty=.64, stride=YOUNG_WALK * .64, lift=.072, peel=.65, fold=.85, out=.030, toe=-.20, center=.010, base=.006)
        hind = {**fore, "lift": .056, "peel": .55, "fold": .45, "out": .020, "toe": .08, "center": .012, "base": .012, "strike": .08}
        limbs = {k: step(t + o, **(fore if k[0] == "F" else hind)) for k, o in (("HL", 0), ("FL", .72), ("HR", .5), ("FR", .22))}
        hind_left, fore_left = np.cos(tau * (t - .31)), np.cos(tau * (t - .59))
        twice = lambda o: np.cos(2 * tau * (t - o))
        return dict(x=.021 * np.cos(tau * (t - .44)), y=-.026 + .010 * twice(.06), z=.005 * twice(.2), roll=.045 * np.cos(tau * (t - .44)),
                    pitch=-.01 + .026 * twice(.33), hips=-.13 * np.cos(tau * (t - .02)), hiproll=.085 * hind_left, pelvis=.01 + .035 * twice(.12),
                    ribs=-.085 * np.cos(tau * (t - .27)), ribroll=.060 * fore_left, chest=.02 + .025 * twice(.38),
                    shrugL=.011 * fore_left, shrugR=-.011 * fore_left,
                    neck=.08 + .060 * twice(.38), head=-.06 - .050 * twice(.47), turn=.10 * np.cos(tau * (t - .66)), tilt=-.05 * np.cos(tau * (t - .70)),
                    earL=-.04 + .08 * twice(.52), earR=-.04 + .08 * twice(.55), tail=.10 * twice(.25), wag=.30 * np.cos(tau * (t - .12)), **limbs)

    def bound(t):
        """The hind paws push off almost together, the back rounds and stretches, and the cub is thrown well off the snow."""
        fore = dict(duty=.39, stride=YOUNG_RUN * .39, lift=.095, peel=1.0, fold=1.0, out=.024, toe=-.12, center=-.030, base=-.012)
        hind = {**fore, "lift": .080, "peel": .95, "fold": .50, "out": .020, "toe": .08, "center": .030, "base": .030}
        limbs = {k: step(t + o, **(fore if k[0] == "F" else hind)) for k, o in (("HL", 0), ("HR", .955), ("FL", .575), ("FR", .505))}
        gather, rock = np.cos(tau * (t - .97)), np.cos(tau * (t - .21))
        return dict(y=-.034 + .027 * np.cos(tau * (t - .94)) - .003 * np.cos(2 * tau * (t - .46)), z=.014 * np.cos(tau * (t - .9)),
                    pitch=-.01 - .135 * rock, roll=.026 * np.cos(tau * (t - .1)),
                    pelvis=-.09 - .25 * gather + .03 * np.cos(2 * tau * (t - .02)), hips=-.06 * np.cos(tau * (t - .02)),
                    hiproll=.04 * np.cos(tau * (t - .15)), chest=.04 + .20 * gather, ribs=.05 * np.cos(tau * (t - .47)), ribroll=.04 * np.cos(tau * (t - .7)),
                    shrugL=.012 * np.cos(tau * (t - .60)), shrugR=.012 * np.cos(tau * (t - .67)),
                    neck=.16 + .15 * np.cos(tau * (t - .29)) - .10 * gather, head=-.12 - .12 * np.cos(tau * (t - .36)) - .03 * gather,
                    turn=.04 * np.cos(tau * (t - .5)), jaw=.035 + .025 * np.cos(tau * (t - .1)), earL=-.28 + .24 * np.cos(tau * (t - .20)),
                    earR=-.28 + .24 * np.cos(tau * (t - .24)), tail=-.1 + .35 * np.cos(tau * (t - .08)), **limbs)

    crouch = act(14, stand, CROUCH,
                 z=[(4, -.022), (10, -.074)], y=[(3, -.020), (9, -.112), (12, -.144)], pitch=[(4, .012), (9, -.075)],
                 pelvis=[(3, .05), (10, -.20)], neck=[(3, .17), (9, .47)], head=[(4, -.13), (9, -.35)],
                 hips=[(7, 0), (9, .035), (11, -.035), (13, .012)], hiproll=[(7, 0), (9.5, .025), (11.5, -.025), (13, .01)],
                 earL=[(2, .08), (8, -.25)], earR=[(3, .08), (9, -.25)], blink=[(8, .1)],
                 HL=[(2, (0, 0, 0)), (4, (-.006, .022, .25, .022)), (6, CROUCH["HL"])], HR=[(5, (0, 0, 0)), (7, (.002, .022, .25, .022)), (9, CROUCH["HR"])])

    launch = act(9, CROUCH, air,
                 z=[(2, .040), (4, .145), (6, .100)], y=[(1, -.110), (2, -.070), (4, .050), (6, .060)],
                 pitch=[(1, -.12), (3, -.24), (5, -.18)], pelvis=[(2, -.03), (4, .10), (6, .15)], chest=[(1, .02), (3, -.09), (5, -.12)],
                 neck=[(1, .42), (3, .26), (6, .10)], head=[(2, -.34), (5, -.14)], tail=[(3, -.1), (6, -.55)],
                 knee=[(4, 0)], elbow=[(4, .05)], blink=[(4, .1), (7, 0)], earL=[(5, -.55)], earR=[(5, -.55)],
                 shrugL=[(2, .01), (4, 0)], shrugR=[(2, .01), (4, 0)],
                 FL=[(1, (.02, .015, .50)), (3, (.18, .17, 1.10)), (5, (.385, .285, .60))],
                 FR=[(1, (.00, .004, .40)), (3, (.13, .14, 1.15)), (5, (.350, .275, .65))],
                 HL=[(1, (-.012, 0, .12, .035)), (3, (-.012, 0, .75, .035)), (4, (-.012, 0, 1.15, .035)), (5, (-.07, .032, 1.40, .03)), (7, (-.36, .078, 1.90, .005))],
                 HR=[(1, (.004, 0, .18, .035)), (3, (.004, 0, .85, .035)), (4, (-.006, .004, 1.25, .035)), (5, (-.12, .035, 1.55, .03)), (7, (-.385, .085, 1.90, .005))])

    # Out: folded fore paws swing through, the hind legs come under and the body rounds. Back: the same in reverse, unevenly.
    airborne = act(24, air, air,
                   **{k: [(12, GATHER[k])] for k in ("y", "z", "head", "earL", "earR")},
                   pitch=[(6, .04), (12, .10), (13, .10)], pelvis=[(6, .03), (11.5, -.20), (13, -.19)], chest=[(6, .03), (12, .10), (14, .09)],
                   neck=[(6, .26), (12, .26), (17, .24)], tail=[(5, -.30), (11, .10), (14, .02)], knee=[(12, .12)], hips=[(6, .03), (13, -.01)],
                   wag=[(8, .12), (15, -.08)],
                   FL=[(6, (.330, .165, .50, .015)), (12, GATHER["FL"]), (18, (.31, .150, .45, .015))],
                   FR=[(7, (.270, .135, .55, .015)), (12, GATHER["FR"]), (17, (.27, .130, .45, .015))],
                   HL=[(4, (-.38, .165, 1.95, .005)), (8.5, (-.10, .110, 1.10, .02)), (12, GATHER["HL"]), (18, (-.17, .120, 1.30, .02))],
                   HR=[(4, (-.33, .155, 1.85, .005)), (8.5, (-.04, .100, .90, .02)), (12, GATHER["HR"]), (17, (-.14, .115, 1.15, .02))])

    # A sideways strike with the mouth wide open, shut within two frames, then a shake that kills.
    catch = act(14, air, air,
                turn=[(1.5, -.14), (4, .22), (5.5, .38), (7.5, -.18), (9.5, .15), (11.5, -.06)], tilt=[(2, -.05), (5, .24), (7.5, -.12), (9.5, .10), (12, -.02)],
                neck=[(2, .06), (5, .32), (8, .22)], head=[(2, -.22), (4, -.30), (6, .02), (9, -.04)],
                jaw=[(1, .06), (4, .56), (4.6, .55), (6, .05), (8, .09), (10, .05)], tongue=[(2, .02), (4, -.07), (6, .06), (9, 0)],
                blink=[(2, 0), (5, .60), (9, .55), (13, 0)], earL=[(3, -.62), (8, -.60)], earR=[(3, -.62), (8, -.60)],
                chest=[(3, -.16), (6, -.02), (10, -.09)], ribs=[(4, .05), (7.5, -.05), (10, .03)], z=[(2, .032), (5.5, .062), (10, .044)],
                pelvis=[(6, .08)], hips=[(5, -.03), (8, .03)], wag=[(5, .15), (9, -.12)],
                FL=[(5.5, (.345, .285, .70, -.02)), (9, (.335, .23, .60, -.01))], FR=[(4.5, (.335, .29, .60, -.02)), (8, (.310, .23, .60, -.01))],
                HL=[(6, (-.40, .19, 2.0, .0))], HR=[(7, (-.36, .185, 1.95, .0))])

    land = act(20, air, stand,
               z=[(4, -.030), (8, .022), (12, .016), (17, .004)], y=[(4, -.030), (7, -.108), (9, -.150), (10, -.150), (14, -.055), (17, -.008)],
               pitch=[(4, .10), (7, .120), (9, .035), (12, -.010), (16, .012)], pelvis=[(5, -.08), (9, -.20), (14, -.02), (17, .02)],
               chest=[(4, .04), (7, .13), (11, .06)], neck=[(4, .22), (8, .55), (10, .57), (15, .16)], head=[(4, -.30), (7, -.40), (10, -.30), (15, -.13)],
               shrugL=[(3, 0), (7, .026), (12, .006)], shrugR=[(3.5, 0), (7.5, .026), (12.5, .006)], elbow=[(4, .05), (8, .30), (14, .03)],
               knee=[(5, .1), (10, .25), (15, .02)], tail=[(5, .10), (9, .28), (13, -.08)], blink=[(3, 0), (5, .75), (8, .6), (11, 0)],
               earL=[(6, -.10), (9, -.45), (14, .06)], earR=[(6, -.10), (9.5, -.45), (14.5, .06)],
               roll=[(4, .012), (8, -.014), (13, .006)], jaw=[(5, .02), (8, .10), (12, 0)],
               FL=[(1.5, (.25, .100, .35, .01)), (3, (.075, 0, 0)), (13, (.075, 0, 0)), (14.5, (.045, .024, .45)), (17, (0, 0, 0))],
               FR=[(2, (.22, .090, .35, .01)), (4, (.050, 0, 0)), (16, (.050, 0, 0)), (17.5, (.025, .018, .35)), (19.5, (0, 0, 0))],
               HL=[(2.8, (-.17, .095, 1.2, .03)), (4.5, (.01, .055, .45, .02)), (6, (0, 0, 0))],
               HR=[(3, (-.16, .110, 1.2, .03)), (5.3, (.02, .060, .45, .02)), (7, (0, 0, 0))])

    if young:
        # Both hind paws push at once and throw the rump up after the head.
        launch = act(9, CROUCH, air,
                     z=[(2, .020), (4, .070), (6, .045)], y=[(1, -.118), (2, -.070), (4, .062), (6, .072)], pitch=[(1, -.14), (3, -.34), (5, -.26), (7, -.12)],
                     pelvis=[(2, -.04), (4, .08), (6, .02)], chest=[(1, .04), (3, -.05), (6, .05)], neck=[(1, .40), (3, .14), (6, -.04)], head=[(2, -.28), (5, -.02)],
                     tail=[(3, .05), (5, -.35)], knee=[(4, .10)], elbow=[(4, .25)], blink=[(3, .3), (6, 0)], earL=[(2, -.40), (5, -.20)], earR=[(2, -.40), (5.5, -.20)], shrugL=[(2, .01), (4, 0)], shrugR=[(2, .01), (4, 0)],
                     FL=[(1, (.02, .015, .50, .01)), (3, (.13, .15, 1.15, .03)), (5, (.215, .225, 1.05, .045))], FR=[(1, (.00, .004, .40, .01)), (3, (.09, .12, 1.20, .03)), (5, (.170, .215, 1.10, .045))],
                     HL=[(1, (-.012, 0, .12, .035)), (3, (-.012, 0, .75, .035)), (4, (-.012, 0, 1.10, .035)), (5, (-.07, .035, 1.35, .04)), (7, (-.19, .095, 1.50, .045))],
                     HR=[(1, (.004, 0, .14, .035)), (3, (.004, 0, .78, .035)), (4, (.004, 0, 1.12, .035)), (5, (-.06, .035, 1.35, .04)), (7, (-.15, .095, 1.45, .045))])
        airborne = act(24, air, air,
                       **{k: [(12, YOUNG_GATHER[k])] for k in ("y", "z", "pitch", "pelvis", "chest", "neck", "head", "earL", "earR", "tail", "knee", "elbow")},
                       hips=[(4, .07), (9, -.06), (16, .05), (21, -.03)], roll=[(5, .05), (11, -.04), (18, .04)], wag=[(4, .30), (9, -.30), (15, .25), (20, -.20)],
                       # The legs tread the air.
                       FL=[(4, (.150, .105, .80, .050)), (8, (.230, .140, .60, .045)), (12, YOUNG_GATHER["FL"]), (18, (.20, .120, .70, .045))],
                       FR=[(4, (.240, .165, .80, .050)), (8, (.130, .085, .60, .045)), (12, YOUNG_GATHER["FR"]), (17, (.15, .110, .70, .045))],
                       HL=[(4, (-.100, .135, 1.20, .05)), (8, (-.090, .095, 1.00, .05)), (12, YOUNG_GATHER["HL"]), (18, (-.08, .120, 1.00, .05))],
                       HR=[(4, (-.200, .110, 1.40, .05)), (8, (-.010, .120, .80, .05)), (12, YOUNG_GATHER["HR"]), (17, (-.11, .115, 1.10, .05))])
        # The fore legs give way, the head dips and the rump stays in the air; then it drops, and the cub hops back onto its legs.
        land = act(20, air, stand,
                   z=[(4, .020), (7, .050), (10, .030), (14, -.006)], y=[(3, -.005), (5, -.060), (7.5, -.112), (10, -.135), (12, -.110), (15, .012), (17.5, -.012)],
                   pitch=[(3, .12), (6, .30), (8, .27), (10.5, .03), (14, -.05), (17, .01)], pelvis=[(5, -.06), (8, -.12), (11, -.26), (15, .02)], chest=[(4, .10), (7, .10), (11, .10), (15, .02)],
                   neck=[(4, .12), (7, .06), (9, .10), (12, .30), (16, .08)], head=[(4, -.24), (7, -.38), (10, -.28), (13, -.04), (16, -.10)], tilt=[(8, 0), (11.5, .10), (14, -.10), (16.5, .05)],
                   shrugL=[(3, 0), (7, .030), (12, .006)], shrugR=[(3.5, 0), (7.5, .030), (12.5, .006)], elbow=[(4, .35), (8, .75), (14, .08)], knee=[(6, .35), (11, .60), (16, .05)],
                   tail=[(5, .45), (9, .10), (13, .25)], wag=[(10, 0), (12, .25), (14, -.25), (16, .12)], blink=[(3, 0), (5, 1), (9, .9), (12, 0)], earL=[(5, .42), (9, -.35), (13, .05)], earR=[(5, .36), (9, -.35), (13, .05)],
                   FL=[(2, (.215, .060, .40, .045)), (3.6, (.170, 0, 0, .040)), (13, (.170, 0, 0, .040)), (15, (.08, .030, .30, .02)), (17, (0, 0, 0))], FR=[(2.4, (.150, .060, .40, .045)), (4, (.120, 0, 0, .040)), (12, (.120, 0, 0, .040)), (14.5, (.06, .035, .30, .02)), (17, (0, 0, 0))],
                   HL=[(4, (-.150, .170, 1.30, .05)), (7, (-.040, .160, .85, .05)), (9.4, (.050, 0, 0, .050)), (14, (.050, 0, 0, .050)), (15.6, (.02, .025, .25, .03)), (17, (0, 0, 0))],
                   HR=[(4, (-.110, .180, 1.20, .05)), (7, (-.010, .175, .80, .05)), (10, (.065, 0, 0, .050)), (15, (.065, 0, 0, .050)), (16.6, (.03, .025, .25, .03)), (18, (0, 0, 0))])

    def swim_young(t):
        """It paddles like a dog: two quick short strokes where the adult takes one, all four legs busy, the rump low, the chin held up out of the water."""
        t *= 2
        def kick(o):
            a = tau * (t + o)
            return paw(-.215 + .085 * np.cos(a), .055 + .045 * np.sin(a), 1.55 + .35 * np.sin(a + .9), .020)
        def pull(o):
            f, u, heel, out, toe = swim_forepaw(t + o)
            return paw(.120 + (f - .110) * .62, .068 + (u - .080) * .60, .25 + heel * .75, out + .010, toe)
        once, twice, late = np.cos(tau * (t - .10)), np.cos(2 * tau * (t - .08)), np.cos(tau * (t - .24))
        return dict(floor=-1, y=-.092 + .012 * twice, z=.010 * np.cos(2 * tau * (t - .22)), x=.008 * once, pitch=-.20 + .030 * np.cos(2 * tau * (t - .2)),
                    roll=.085 * once, yaw=.060 * late, shrugL=.035 * np.cos(tau * (t + .03)), shrugR=-.035 * np.cos(tau * (t + .03)),
                    pelvis=.02, hips=-.16 * np.cos(tau * (t - .35)), hiproll=-.06 * late, chest=-.02, ribs=-.08 * once, ribroll=.02 * once,
                    neck=-.14 + .030 * np.cos(2 * tau * (t - .3)), head=.24 - .030 * np.cos(2 * tau * (t - .24)), turn=.05 * once - .02 * late, tilt=-.085 * once,
                    earL=-.10 + .10 * twice, earR=-.10 + .10 * twice, tail=-.20, wag=.30 * late, elbow=.9, knee=.25,
                    FL=pull(0), FR=pull(.5), HL=kick(.55), HR=kick(.05))

    def swim(t):
        def trail(o):
            a = tau * (t + o)
            return paw(-.44 + .030 * np.cos(a), .100 + .028 * np.sin(a), 2.35 + .16 * np.sin(a + .9), -.035 + .010 * np.sin(a - .5))
        # It lies low, as polar bears do: head, neck and a strip of back above the water, the rump under it.
        # The trunk rolls and turns with each pull, the shoulder of the recovering paw rises, and the head stays level.
        once, twice = np.cos(tau * (t - .10)), np.cos(2 * tau * (t - .08))
        late = np.cos(tau * (t - .22))
        return dict(floor=-1, y=-.128 + .013 * twice, z=.018 * np.cos(2 * tau * (t - .22)), x=.010 * once, pitch=-.065 + .030 * np.cos(2 * tau * (t - .2)),
                    roll=.165 * once, yaw=.075 * late, shrugL=.062 * np.cos(tau * (t + .03)), shrugR=-.062 * np.cos(tau * (t + .03)),
                    pelvis=.06, hips=-.10 * np.cos(tau * (t - .35)), hiproll=-.09 * late, chest=-.05, ribs=-.10 * once, ribroll=.04 * once,
                    neck=-.17 + .045 * np.cos(2 * tau * (t - .3)), head=.20 - .040 * np.cos(2 * tau * (t - .24)), turn=.08 * once - .02 * late, tilt=-.165 * once,
                    earL=-.25, earR=-.25, tail=-.35, wag=.22 * np.cos(tau * (t - .5)), elbow=1.2, knee=.1,
                    FL=swim_forepaw(t), FR=swim_forepaw(t + .5), HL=trail(.55), HR=trail(.05))

    def climb():
        """A bear hauls itself out low: it throws its forearms over the edge, drags its chest up onto the ice between them while
        the hind legs kick, brings one hind paw after the other over the edge, and only then stands up."""
        start = pose(**(swim_young if young else swim)(0))
        last = 40
        path = [climb_path(f) for f in range(last + 1)]
        middle = bones["body"][0]

        # Middle of the trunk against the ice edge: ahead of it and above the ice.
        at = track([(0, (path[0][0] + middle[2] + start["z"], path[0][1] + middle[1] + start["y"])),
                    (3, (-0.610, -0.250)), (6, (-0.476, -0.116)), (8, (-0.400, -0.006)), (10, (-0.378, 0.002)), (11.5, (-0.350, 0.020)), (14, (-0.236, 0.078)),
                    (16, (-0.192, 0.096)), (17.5, (-0.160, 0.112)), (20.5, (-0.012, 0.192)), (22.5, (0.032, 0.222)), (24.5, (0.080, 0.246)), (26.3, (0.132, 0.270)), (29, (0.216, 0.338)), (32, (0.268, 0.398)), (35, (0.284, 0.434)), (38, (path[-1][0] + middle[2] - .004, path[-1][1] + middle[1] + stand["y"] + .006)),
                    (last, (path[-1][0] + middle[2], path[-1][1] + middle[1] + stand["y"]))])

        def way(name, *keys):
            """A paw over the ice: (frame, ahead of the edge, above the ice, heel lift, outward, turn out). It rests between equal keys."""
            tip = bones[("fingers." if name[0] == "F" else "toes.") + name[1]][0]
            a, b = start[name], stand[name]
            if young:                                # shorter legs: the fore paws hold nearer to the edge, the hind paws kick closer under the rump
                near = (lambda f, u: (f - .055 if f < .45 else f - .035, u)) if name[0] == "F" else (lambda f, u: (f + .02 + .08 * min(1, max(0, -u / .2)), u + .085 * min(1, max(0, -u / .2))))
                keys = [({21: 19.8, 24.2: 25.2}.get(k[0], k[0]) if name == "FL" else k[0], *near(k[1], k[2]), *k[3:]) for k in keys]
            curve = track([(0, (tip[2] + a[0] + path[0][0], a[1] + path[0][1], *a[2:])), *[(k[0], paw(*k[1:])) for k in keys],
                           (last, (tip[2] + b[0] + path[-1][0], b[1] + path[-1][1], *b[2:]))])
            return [paw(v[0] - tip[2] - path[f][0], v[1] - path[f][1], *v[2:]) for f, v in ((f, curve(f)) for f in range(last + 1))]
        feet = {
            "FL": way("FL", (3, -0.095, -0.155, 0.000, 0.118), (4.7, 0.025, 0.040, -.10, 0.110), (6.6, .228, 0, -.27, .075), (14, .228, 0, -.27, .075), (18.5, .228, 0, 0, .075), (21, .228, 0, 0, .075), (22.6, .36, .045, .22, .05),
                      (24.2, .500, 0, 0, .03), (35.8, .500, 0, 0, .03), (37, .57, .030, .20, .015), (38.2, .626, 0, 0, 0)),
            "FR": way("FR", (3, -0.160, -0.450, 1.600, 0.055), (5.5, -0.050, -0.080, 0.400, 0.080), (7.5, 0.090, 0.045, -.06, 0.070), (8.8, .220, 0, -.20, .075), (11, .220, 0, -.27, .075), (14, .220, 0, -.27, .075), (18.5, .220, 0, 0, .075), (24.5, .220, 0, 0, .075), (26.2, .40, .050, .24, .05),
                      (28.2, .623, 0, 0, .001)),
            "HL": way("HL", (4, -1.02, -0.52, 1.700, -0.010), (7, -.86, -.36, 2.2, .00), (10, -.73, -.40, 1.8, .01), (14.2, -.755, -.395, 2.0, .02), (17.4, -0.540, -0.215, 1.700, 0.050), (19.5, -.36, -.10, .90, .09),
                      (22, -.16, .016, .48, .115), (24.3, .018, 0, 0, .115), (30.8, .018, 0, 0, .115), (32.6, .018, .004, .34, .100), (34.6, .13, .045, .30, .03), (36.4, .213, 0, 0, 0)),
            "HR": way("HR", (4, -.98, -.45, 1.8, .00), (7, -.90, -.56, 1.6, .00), (10, -.80, -.42, 1.9, .00), (14.2, -.755, -.435, 1.9, .01), (17, -0.625, -0.250, 1.850, 0.020), (20.8, -.55, -.235, 1.85, 0.020),
                      (24, -0.300, -0.130, 1.080, 0.040), (26.8, -.08, .040, .50, .06), (28.6, .045, 0, 0, .055), (37, .045, 0, 0, .055), (38.5, 0.124, 0.050, 0.100, 0.020))}
        s = act(last, start, stand,
                pitch=[(3, -.10), (6, -.26), (8, -.33), (10, -.35), (13, -.38), (16, -.36), (19, -.28), (22, -.19), (25, -.12), (28, -.09), (31, -.07), (35, -.03)],
                pelvis=[(6, .02), (10, -.16), (14, -.20), (18, -.12), (22, -.20), (25, -.26), (28, -.30), (32, -.26), (36, -.06)],
                chest=[(4, -.12), (7, .02), (10.5, .24), (14, .06), (17, .28), (20.5, .10), (23, .20), (27, .10), (32, .14), (36, .06)],
                belly=[(9, 0), (12, -.014), (17, -.020), (20, -.036), (23, -.020), (28, 0)],
                roll=[(5, .05), (8, -.05), (12, .08), (16, -.08), (20, .07), (24, .06), (27, -.07), (31, .03), (35, -.02)],
                hips=[(9, .08), (13, -.09), (17, .06), (21, .16), (26, -.14), (31, .02)],
                hiproll=[(9, .06), (13, -.06), (21, .12), (26, -.12), (31, 0)], ribs=[(4, .13), (8, -.10), (12, .13), (16, -.13), (20, .10), (26, .11), (30, -.08), (35, .01)],
                neck=[(3, .02), (6, .16), (8, .36), (10.5, .58), (14.3, .36), (17.6, .56), (21, .34), (24, .44), (25, .42), (31, .48), (36, .24)],
                head=[(3, .02), (6, -.06), (10.5, .05), (14.3, -.12), (17.6, -.03), (21, -.12), (25, -.14), (31, -.24), (36, -.18)],
                turn=[(5, .07), (12, -.07), (20, .08), (30, -.05)], elbow=[(2, .60), (6, 1.7), (9, 2.1), (13, 1.3), (18, .70), (24, .40), (30, .30), (36, .03)],
                knee=[(8, .1), (18, .12), (23, .50), (31, .50), (37, .05)],
                shrugL=[(5, .000), (10, .066), (14, .020), (17, .064), (21, .012), (25, .040), (29, .008), (36, .004)], shrugR=[(7, .000), (11, .066), (14.5, .022), (17.5, .064), (21, .020), (24, .044), (28, .004), (30, .030), (36, .004)],
                earL=[(4, -.45), (20, -.35), (34, -.10)], earR=[(4, -.45), (20, -.35), (34, -.10)],
                blink=[(3, .4), (8, 0), (12, .5), (15, .3), (18, .5), (24, 0), (31, .9), (32, .9), (35, 0)], tail=[(9, -.15), (13, -.45), (24, .10), (34, .2)])
        if young:
            # Too short to do it in one go: it hangs there kicking, slides back a little, and wriggles over the edge rump last.
            frames = np.arange(last + 1); over = smoothstep(5, 9, frames) * smoothstep(32, 24, frames); hangs = smoothstep(5, 8, frames) * smoothstep(17, 13, frames)
            for i, p in enumerate(s):
                beat = tau * i / 6; p["hips"] += .13 * over[i] * np.sin(beat); p["hiproll"] += .10 * over[i] * np.sin(beat + .6); p["ribs"] -= .08 * over[i] * np.sin(beat); p["roll"] += .05 * over[i] * np.sin(beat + .3)
                p["wag"] += .30 * over[i] * np.sin(beat - .8); p["neck"] -= .10 * over[i]; p["head"] += .06 * over[i]; p["earL"] = p["earR"] = p["earL"] * .5
                for name, side in (("HL", 1), ("HR", -1)):
                    f, u, heel, out, toe = feet[name][i]; feet[name][i] = paw(f + .045 * hangs[i] * side * np.sin(tau * i / 5), u + .040 * hangs[i] * side * np.cos(tau * i / 5), heel, out, toe)
        for i, p in enumerate(s):
            ahead, above = at(i)
            if young:
                slip = float(smoothstep(12.5, 15, i) * smoothstep(18.5, 16, i)); low = float(smoothstep(3, 8, i) * smoothstep(38, 34, i)); ahead, above = ahead - .030 * slip + .035 * float(smoothstep(3, 5, i) * smoothstep(10, 7, i)), above - .030 * slip - .040 * low
            p.update({k: v[i] for k, v in feet.items()}, floor=-path[i][1], z=ahead - path[i][0] - middle[2], y=above - path[i][1] - middle[1])
        return finish([start, *s[1:-1], stand])

    return {"idle": idle_young() if young else idle(), "walk": cycle(27, walk_young if young else walk), "run": cycle(14, bound if young else lope), **({} if young else {"gallop": cycle(31, gallop, SLOWED)}), "crouch": finish(crouch), "launch": finish(launch),
            "airborne": finish(airborne), "catch": finish(catch), "land": finish(land), "swim": cycle(33, swim_young if young else swim), "climb": climb()}
