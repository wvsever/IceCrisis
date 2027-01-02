"""Gear of small fishing boats: mast and derrick, line hauler, longline tubs, and what hangs along the side.

Types in FISHING are drawn in their own frame as those of ship_gear.py; those in ON_HULL follow the plating and get the ship instead.
"""
import numpy as np
from .. import ships as s
from ..design import Choice, Colour, Flag, List, Material, Number, Point, Whole, component_type
from ..ships_details import chafe, glaze, nav_light, on_plate
from ..ships_hull import ALU, CREAM, DARK, GALV, PANE, RUBBER, STEEL, WOOD, YELLOW, pick, quads, spar

FISHING, ON_HULL, PINE, ROPE = {}, {}, (.86, .66, .42), (.62, .55, .38)


def gear(name, coarsest=2, hull=False, **fields):
    def register(draw):
        FISHING[name] = component_type(name, None if hull else draw, coarsest=coarsest, both=Flag(False), **fields)
        if hull:
            ON_HULL[name] = draw
        return draw
    return register


@gear("half-door", coarsest=0, width=Number(.4, 1.2, .8), height=Number(1.2, 2.4, 1.98), paint=Colour(CREAM), frame=Colour((.42, .19, .11)))
def half_door(k, c, m):
    """Boarded door with a window in its upper half, a step and a grab rail. On an after wall."""
    w, h, dark = c.width, c.height, c.frame
    k.box((0, h / 2 - .05, .035), (w, h, .07), "painted-boards", dark, .3, skip="-z"); k.box((0, h / 2 - .06, .085), (w - .14, h - .16, .05), "painted-boards", c.paint, .28, along="y")
    u, a, b = w / 4, h * .606, h * .818; quads(k, [[(-u, a, .115), (u, a, .115), (u, b, .115), (-u, b, .115)]], "glass", PANE, 0)
    for p, q in (((-u - .03, a - .03), (u + .03, a - .03)), ((-u - .03, b + .03), (u + .03, b + .03)), ((-u - .015, a - .03), (-u - .015, b + .03)), ((u + .015, a - .03), (u + .015, b + .03))):
        k.beam((*p, .12), (*q, .12), .05, .04, "painted-boards", dark, .3, up=(0, 0, 1))
    x = w * .31; k.pipe([(x, .8, .11), (x, .8, .17), (x, 1.02, .17), (x, 1.02, .11)], .013, ALU, GALV, .4, 5); k.box((0, -.02, .2), (w, .06, .3), WOOD, (.6, .5, .4), .6)
    for v in (.3, 1.05, 1.7):
        k.box((-w * .44, v, .1), (.12, .05, .05), STEEL, DARK, .5)


@gear("exhaust", height=Number(.3, 3, 1.2), radius=Number(.03, .3, .075))
def exhaust(k, c, m):
    """Rusty pipe with a lagged foot, a clamp and a stay."""
    h, r = c.height, c.radius; s.round_(k, (0, -.05, 0), (0, h, .07), r, STEEL, (.20, .16, .14), .75, 12)
    if k.detail == 0:
        k.lathe([(r * 1.6, 0), (r * 1.67, .05), (r * 1.67, .42), (r * 1.2, .46)], ALU, (.62, .62, .6), .5, 12); s.wire(k, (0, h * .7, .05), (-.52, .02, -.35), .009)
        k.lathe([(r * 1.1, 0), (r * 1.27, .01), (r * 1.27, .06), (r * 1.1, .07)], STEEL, DARK, .5, 12, (0, h * .62, .05))


@gear("roof-mast", height=Number(.8, 6, 2.1), yard=Number(.2, 2, .6), paint=Material("house"))
def roof_mast(k, c, m):
    """Short mast with a closed radar on its bracket, two aerials on the yard and the masthead light."""
    h, w, tint = c.height, c.yard, c.paint.tint; y = h - .65; s.bar(k, [(0, 0, 0), (0, h, 0)], .045, STEEL, tint, .25); s.bar(k, [(-w, y, 0), (w, y, 0)], .025, STEEL, tint, .25, 6)
    k.box((0, y - .73, -.22), (.5, .05, .5), STEEL, tint, .2)
    k.lathe([(.27, 0), (.31, .06), (.31, .15), (.24, .23), (.12, .255), (0, .26)], RUBBER, tint, .1, pick(k, 26, 8, 5), (0, y - .7, -.26), crease=60)
    for x in (.05 - w, w - .05):
        s.whip(k, (x, y, 0), 1.7, x * .15)
    nav_light(k, (0, h, 0), "mast", size=.8); s.mast_light(k, (.25, y + .02, 0))


@gear("stem-post", coarsest=1, size=Point((.17, .7, .17)), paint=Material("gear"))
def post(k, c, m):
    """Mooring post of timber."""
    k.box((0, c.size[1] / 2 - .05, 0), c.size, *c.paint, skip="-y")


@gear("tub", coarsest=2, colour=Colour((.20, .36, .46)), size=Number(.5, 2, 1))
def tub(k, c, m):
    """Tub of baited longline, its hooks hung along the rim."""
    with k.at(scale=c.size):
        n = pick(k, 18, 7, 4); turn = k.rand(c.id, 0, 6.28)
        k.lathe([(0, 0), (.24, 0), (.31, .32), (.33, .33), (.33, .36), (.295, .36), (.285, .26), (0, .26)] if k.detail == 0 else [(.24, 0), (.32, .34), (0, .3)], RUBBER, c.colour, .35, n, crease=50)
        if k.detail == 0:
            for j in range(4):
                a = np.arange(26) * 2 * np.pi / 13; r = .06 + .055 * j + .012 * np.sin(a * 3.3 + j + turn)
                k.pipe(np.stack([r * np.cos(a), np.full(26, .275 + .02 * (j % 2)) + .012 * np.sin(a * 2.1 + j), r * np.sin(a)], 1), .014, RUBBER, (.66, .64, .55), .4, 4)
            for j in range(14):
                a = j * .45 + turn; q = np.array((.315 * np.cos(a), .365, .315 * np.sin(a))); k.pipe([q, q + (.03 * np.cos(a), -.05, .03 * np.sin(a)), q + (.05 * np.cos(a), -.03, .05 * np.sin(a))], .004, ALU, GALV, .4, 3, caps=False)


@gear("flag-buoys", coarsest=1, count=Whole(1, 8, 3), height=Number(1, 5, 2.75), colours=List(Colour(), 1, 4, ((.85, .32, .08), (.08, .08, .09))))
def flag_buoys(k, c, m):
    """Marker buoys with flags, leaning together."""
    for i in range(pick(k, c.count, max(1, c.count - 1))):
        foot, top = np.array((.2 * i, .05, .16 * i)), np.array((-.09 + .13 * i, c.height + .12 * i, .5 + .1 * i)); s.bar(k, [foot, top], .016, WOOD, (.72, .60, .38), .3, 6)
        flag = np.array([[top - (0, .34 * (1 - v), 0) + (.02 * np.sin(u * 7 + i), -.12 * u * u, .44 * u) for u in np.linspace(0, 1, pick(k, 6, 2))] for v in (0, 1)]); k.grid(flag, RUBBER, c.colours[i % len(c.colours)], .4, both=True)
        if k.detail == 0:
            k.lathe([(.12 * np.cos(e), .15 * np.sin(e)) for e in np.linspace(-1.5, 1.5, 9)], RUBBER, (.82, .36, .12), .3, 12, foot + (top - foot) * .42, top - foot)


@gear("bucket", coarsest=0, colour=Colour((.10, .11, .12)))
def bucket(k, c, m):
    k.lathe([(.0, 0), (.12, 0), (.15, .28), (.14, .28), (.115, .02), (0, .02)], RUBBER, c.colour, .3, 14); k.pipe([(.15 * np.cos(a), .27 + .1 * np.sin(a), 0) for a in np.linspace(0, np.pi, 7)], .005, ALU, GALV, .4, 4)


@gear("gaff", coarsest=0, length=Number(.5, 4, 1.5))
def gaff(k, c, m):
    """Pole with a hook, lying along the ship."""
    s.bar(k, [(0, 0, 0), (.03, .01, c.length)], .014, WOOD, (.72, .60, .42), .5, 6); k.pipe([(0, 0, 0), (0, .02, -.08), (.05, .02, -.11), (.07, .02, -.06)], .006, ALU, GALV, .4, 4)


# ---- what follows the plating -----------------------------------------------------------------------------------------------
@gear("side-fenders", hull=True, coarsest=1, kind=Choice("buoy", "tyre", "bar", default="buoy"), side=Choice("port", "starboard"), at=List(Number(0, 200), 1, 30), colours=List(Colour(), 1, 4, ((.80, .36, .12), (.78, .78, .74))))
def side_fenders(ship, c, port):
    k, h = ship.k, ship.hull; f = -1 if c.side == "port" else 1
    if k.detail == 2:
        return
    for i, aft in enumerate(c.at):
        z = ship.z(aft); t = h.level(z, h.top)
        if c.kind == "buoy":
            x = h.at(z, t - .5) + .15; s.fender(k, (f * x, t - .28, z), tint=c.colours[i % len(c.colours)]); s.wire(k, (f * (x - .1), t + .05, z), (f * x, t - .3, z), .012); continue
        if c.kind == "bar":                                             # of steel, slanting over the strakes
            x = f * (h.at(z, 2) + .06)
            if k.detail == 0:
                k.pipe([(x, h.level(z) - .2, z), (x, 1.5, z + 1.2)], .12, *ship.m.fender, 8)
            continue
        p, n = on_plate(h, f, z, t - .52, .09); prof = [(.2 + .085 * np.cos(e), .075 * np.sin(e)) for e in np.linspace(-2.6, 2.6, pick(k, 9, 4))]
        k.lathe(prof, RUBBER, (.075, .075, .08), .5, pick(k, 18, 7), p, n, 60)
        for d in (-.12, .12):
            k.rope((p[0], t - .28, p[2] + d), (f * (h.at(z, t) - .02), t + .07, z + d * .7), .0, .012)


@gear("chafed", hull=True, coarsest=0, side=Choice("port", "starboard", default="starboard"), end=Number(0, 200), height=Number(.05, 3), strength=Number(0, 1, .55), paint=Material("hull"))
def chafed(ship, c, port):
    """Paint worn off the boards where gear comes over the side; from z to `end`, `height` up from its place."""
    x, y, aft = c.position; y = y + ship.height(c.host, (aft + c.end) / 2)
    chafe(ship.k, ship.hull, -1 if c.side == "port" else 1, ship.z(aft), ship.z(c.end), y, y + c.height, c.paint.tint, c.strength, c.id, c.paint.surface)


@gear("line-hauler", hull=True, coarsest=1, side=Choice("port", "starboard", default="starboard"), paint=Colour((.32, .42, .46)))
def line_hauler(ship, c, port):
    """Sheave on a post inside the rail that hauls the line, with the roller it comes in over."""
    k, h = ship.k, ship.hull; z = ship.z(c.position[2]); y = h.level(z); x = h.at(z, y); top = h.level(z, h.top)
    if k.detail == 2:
        return
    with k.mirror() if c.side == "port" else k.at():
        k.box((x - .28, y + .55, z), (.2, 1.1, .24), STEEL, c.paint, .35, skip="-y")
        with k.at((x - .1, top + .52, z), 90, roll=-12):
            k.lathe([(0, -.15), (.07, -.14), (.08, -.06), (.2, -.05), (.25, -.1), (.27, -.08), (.15, 0), (.27, .08), (.25, .1), (.2, .05), (.08, .06), (.07, .14), (0, .15)], STEEL, (.42, .45, .46), .3,
                    pick(k, 20, 8), (0, 0, 0), (0, 0, 1))
        k.pipe([(x - .05, top + .1, z - .75), (x - .05, top + .1, z + .2)], .05, ALU, GALV, .3, pick(k, 10, 4))


@gear("stern-roller", hull=True, coarsest=1, width=Number(.3, 6, 1.24), radius=Number(.03, .6, .06))
def stern_roller(ship, c, port):
    k, z = ship.k, ship.z(c.position[2])
    if k.detail < 2:
        y = ship.hull.level(z, ship.hull.top) + c.radius * 2; k.pipe([(-c.width / 2, y, z), (c.width / 2, y, z)], c.radius, ALU, GALV, .3, pick(k, 10, 4))


@gear("rig", hull=True, height=Number(1.5, 14, 5.3), radius=Number(.03, .3, .085), boom=Point((.75, 2.75, 2.85)), shrouds=List(Number(-20, 20), 0, 6, (.95, -.05, -.75)), paint=Colour(PINE), ice=Flag(True))
def rig(ship, c, port):
    """Mast of timber with a derrick and its tackle. boom: its end seen from the foot of the mast; shrouds: metres aft of the mast at which they meet the rail."""
    k, h, aft = ship.k, ship.hull, c.position[2]; z = ship.z(aft); foot = np.array((c.position[0] * ship.across, c.position[1] + ship.height(c.host, aft), z)); H = c.height; head = foot + (0, H, .023 * H)
    spar(k, [foot, head], (c.radius, c.radius * .65), WOOD, c.paint, .2, pick(k, 14, 6, 4)); boom, goose = foot + c.boom, foot + (0, H * .255, .12)
    spar(k, [goose, boom], (c.radius * .65, c.radius * .47), WOOD, c.paint, .2, pick(k, 12, 5, 3))
    band = head - (0, .3, 0); bow = ship.z(.2 / ship.along); stem = np.array((0, h.level(bow, h.top) + .06, bow + .02))
    def stay(a, b):                                                     # wire with a rigging screw and a shackle at its foot
        d = (a - b) / np.linalg.norm(a - b); s.wire(k, a, b)
        if k.detail == 0:
            k.pipe([b + d * .04, b + d * .1, b + d * .34, b + d * .4], .02, ALU, GALV, .5, 6); k.lathe([(.0, -.02), (.035, -.01), (.035, .01), (0, .02)], ALU, GALV, .5, 8, b + d * .02, (1, 0, 0))
    stay(band + (0, .1, 0), stem); s.wire(k, band, boom); s.wire(k, boom, boom - (0, 1.0, 0), .012)
    if c.ice:
        glaze(k, [stem + (band + (0, .1, 0) - stem) * f for f in (.09, .62)], .035, "stay", .011, .16, .85)
    for x in (-1, 1):
        for d in c.shrouds:
            zz = z + d; t = h.level(zz, h.top); p, n = on_plate(h, x, zz, np.array([t - .2, t - .06, t + .12]), .02); p[2] = p[1] + (0, .18, 0); stay(band, p[2])
            if c.ice:
                glaze(k, [p[2] + (band - p[2]) * f for f in (.09, .45 if x > 0 else .28)], .022, ("sh", x, d), .011, 0, .75)
            for a, b in zip(p, p[1:]) if k.detail == 0 else ():         # chainplate bolted through the bulwark
                k.beam(a, b, .045, .015, STEEL, CREAM, .4, up=(x, 0, 0))
    nav_light(k, head, "round", size=.7)
    if k.detail < 2:
        k.box(boom - (0, 1.05, 0), (.09, .2, .07), STEEL, YELLOW, .4); k.pipe([foot + (0, 1.1, 0), foot + (0, 1.6, 0)], c.radius * 1.3, STEEL, DARK, .4, pick(k, 12, 6))
    if k.detail:
        return
    k.lathe([(.062, 0), (.085, .01), (.085, .09), (.062, .1)], STEEL, DARK, .5, 14, band - (0, .05, 0))
    def tackle(p, r=.07):                                               # wooden cheeks, iron strap, sheave
        k.cylinder(np.add(p, (-.035, 0, 0)), np.add(p, (.035, 0, 0)), r, WOOD, (.55, .40, .26), .45, 10); k.cylinder(np.add(p, (-.042, 0, 0)), np.add(p, (.042, 0, 0)), r * .35, STEEL, DARK, .5, 6)
        k.box(np.add(p, (0, r, 0)), (.03, .08, .03), STEEL, DARK, .5)
    for p in (boom + (band - boom) * .12, band + (0, -.14, .12), boom - (0, .12, 0), foot + (0, .5, .18)):
        tackle(p)
    k.pipe([boom - (0, .1, .05), goose + (0, .12, .2), foot + (.02, .55, .2)], .011, RUBBER, ROPE, .4, 5, caps=False)                   # hoisting fall
    k.pipe([band + (.06, -.15, .1), foot + (.11, 1.2, .06)], .010, RUBBER, ROPE, .4, 5, caps=False); k.box(foot + (.12, 1.15, .04), (.05, .05, .24), WOOD, (.42, .19, .11), .4)
    for i in range(5):                                                  # its tail made up on the cleat
        k.rope(foot + (.13 + .012 * i, 1.17, -.06), foot + (.13 + .012 * i, 1.17, .14), .34 + .03 * i, .012, RUBBER, ROPE, .4, 9, 5)
    s.winch(k, foot + (0, .05, .36), 0, .42, .15, (.32, .42, .46)); k.pipe([boom - (0, 1.1, 0), boom - (0, 1.25, 0), boom - (0, 1.3, .05), boom - (0, 1.25, .1)], .014, STEEL, DARK, .4, 5)
    for i in range(3):
        s.lamp(k, head - (.12 * (i - 1), 1.3, -.1), 150 + 30 * i)
