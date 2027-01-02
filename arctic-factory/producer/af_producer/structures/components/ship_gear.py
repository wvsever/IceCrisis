"""Gear of ships and boats as components: what stands on deck, hangs at the rail or is frozen to either.

Each type is drawn in the frame of its component: origin on the deck, bow towards -Z, starboard towards +X. The generator `ship`
places it, and draws it a second time to port with `both`; `c.port` then says so. The shapes themselves are in ships.py and ships_details.py.
"""
import numpy as np
from .. import ships as s
from ..design import Choice, Colour, Flag, Group, List, Material, Number, Point, Text, Whole, component_type
from ..ships_details import drift, lump, nav_light
from ..ships_hull import ALU, BLACK, DARK, GALV, GREY, ORANGE, RUBBER, STEEL, WHITE, WOOD, YELLOW, pick

GEAR, MACHINE, NET, ROPE = {}, (.30, .38, .36), (.13, .30, .24), (.62, .55, .38)


def gear(name, coarsest=2, **fields):
    """Register a type; `both` puts a second one to port, turned the other way."""
    def register(draw):
        GEAR[name] = component_type(name, draw, coarsest=coarsest, both=Flag(False), **fields)
        return draw
    return register


# ---- plain pieces --------------------------------------------------------------------------------------------------------
@gear("block", size=Point(), paint=Material("gear"), detail=Whole(0, 2, 2))
def block(k, c, m):
    """A box that stands on its place."""
    if k.detail <= c.detail:
        k.box((0, c.size[1] / 2, 0), c.size, *c.paint, skip="-y")


@gear("bar", to=Point(), radius=Number(.005, 2), paint=Material("gear"), sides=Whole(3, 24, 8), detail=Whole(0, 2, 2))
def bar(k, c, m):
    """A round bar from its place to the point `to`, both in the frame of the component."""
    if k.detail <= c.detail:
        s.bar(k, [(0, 0, 0), c.to], c.radius, *c.paint, sides=c.sides)


@gear("beam", to=Point(), width=Number(.01, 3), height=Number(.01, 3), paint=Material("gear"), detail=Whole(0, 2, 2), upright=Flag(False))
def beam(k, c, m):
    """`upright`: for a beam that rises, `height` lies along the ship."""
    if k.detail <= c.detail:
        k.beam((0, 0, 0), c.to, c.width, c.height, *c.paint, up=(0, 0, 1) if c.upright else (0, 1, 0))


@gear("wire", to=Point(), radius=Number(.004, .1, .012))
def wire(k, c, m):
    s.wire(k, (0, 0, 0), c.to, c.radius)


@gear("rail", line=List(Point(), 2, 40), height=Number(.3, 1.6, 1.05), bars=Whole(1, 4, 3))
def rail(k, c, m):
    with k.using(snow=0.0):
        k.rail(c.line, c.height, bars=c.bars)


# ---- mooring and machinery --------------------------------------------------------------------------------------------------
@gear("bollards", coarsest=1, size=Number(.3, 2, 1, "times the usual size"), paint=Colour(DARK))
def bollards(k, c, m):
    s.bollards(k, (0, 0, 0), 0, c.size, c.paint)


@gear("winch", width=Number(.3, 6, 1.4), radius=Number(.1, 2, .35), paint=Colour(MACHINE), rope=Colour((.25, .24, .2)),
      condition=Choice("legacy", "new", "maintained", "aged", default="legacy"))
def winch(k, c, m):
    s.winch(k, (0, 0, 0), 0, c.width, c.radius, c.paint, c.rope, condition=c.condition)


@gear("crane", height=Number(.5, 12, 3), reach=Number(2, 40, 11), up=Number(-10, 80, 12, "degrees"), radius=Number(.15, 1.5, .55), rest=Number(0, 30, 0), paint=Material("gear"))
def crane(k, c, m):
    """The boom points to the bow; `up` is its angle. `rest` is the height at which the hook hangs still, 0 for just below the boom."""
    s.crane(k, (0, 0, 0), 0, c.height, c.reach, c.up, c.paint.tint, c.radius, rest=c.rest)


@gear("gantry", half=Number(.5, 15), height=Number(1, 20), width=Number(.1, 2, .42), lean=Number(-5, 5, 0), blocks=List(List(Number(-20, 20), 2, 2), 0, 12, ()), paint=Material("gear"))
def gantry(k, c, m):
    """Portal over the deck. blocks: (x, metres of wire) for each block that hangs from it."""
    s.gantry(k, 0, 0, c.half, c.height, c.paint.tint, c.width, c.blocks, c.lean)


@gear("net-drum", width=Number(.5, 10, 3), radius=Number(.2, 3, 1.15), net=Colour(NET), paint=Colour(GREY))
def net_drum(k, c, m):
    s.net_drum(k, (0, 0, 0), c.width, c.radius, c.net, c.paint)


@gear("coil", coarsest=0, radius=Number(.1, 1.5, .32), turns=Whole(2, 12, 4), colour=Colour(ROPE), thick=Number(.01, .15, .028))
def coil(k, c, m):
    s.coil(k, (0, 0, 0), c.radius, c.turns, c.colour, c.thick)


@gear("trawl-door", size=Point((1.9, 1.7), 2), paint=Colour((.42, .24, .16)))
def trawl_door(k, c, m):
    """Steel door that spreads the net, hung flat against the side."""
    w, h = c.size
    with k.at(yaw=-90 if c.port else 90):
        k.box((0, 0, 0), (w, h, .12), STEEL, c.paint, .65)
        if k.detail == 0:
            for x in (-.316, 0, .316):
                k.box((x * w, 0, .1), (.12, h - .1, .1), STEEL, np.multiply(c.paint, (.86, .92, .94)), .65)
            k.box((0, .03 - h / 2, 0), (w + .05, .14, .26), STEEL, DARK, .6)


# ---- on deck and roof ----------------------------------------------------------------------------------------------------------
@gear("ventilator", coarsest=1, height=Number(.1, 3, .8), radius=Number(.04, .8, .16), paint=Material("house"))
def ventilator(k, c, m):
    s.mushroom(k, (0, 0, 0), c.height, c.radius, c.paint.tint)


@gear("locker", coarsest=1, size=Point((.55, .9, 1.1)), paint=Colour(GREY))
def locker(k, c, m):
    k.box((0, c.size[1] / 2, 0), c.size, STEEL, c.paint, .25, skip="-y")


@gear("life-raft", size=Number(.5, 2, 1, "times that for twenty people"))
def life_raft(k, c, m):
    with k.at(scale=c.size):
        s.raft(k, (0, 0, 0))


@gear("life-ring", coarsest=0)
def life_ring(k, c, m):
    """On a wall, facing outwards."""
    s.ring_buoy(k, (0, 0, 0), -90 if c.port else 90)


@gear("lifeboat", length=Number(3, 15, 6), open=Flag(False), davits=Number(0, 6, 0), inboard=Number(.5, 4, 1.3), drop=Number(0, 4, 1.1), colour=Colour(ORANGE))
def lifeboat(k, c, m):
    """Hangs `drop` metres above its deck in two davits of height `davits`, which stand `inboard` of it. No davits at 0."""
    f = -1 if c.port else 1
    s.lifeboat(k, (0, c.drop, 0), 0, c.length, c.colour, not c.open)
    for z in (-c.length * .32, c.length * .32) if c.davits else ():
        s.davit(k, (-f * c.inboard, 0, z), 90 * f, c.inboard + .05, c.davits, WHITE, .24)
        s.wire(k, (0, c.davits - .1, z), (0, c.drop + .8, z), .02)


@gear("flood-light", coarsest=0)
def flood_light(k, c, m):
    """Shines forward and down; yaw 180 for the working deck."""
    s.lamp(k, (0, 0, 0))


@gear("search-light", coarsest=1, radius=Number(.05, .6, .17))
def search_light(k, c, m):
    s.searchlight(k, (0, 0, 0), 0, c.radius)


@gear("nav-light", coarsest=1, kind=Choice("side", "mast", "stern", "round"), size=Number(.4, 3, 1))
def navigation(k, c, m):
    """`side` with `both` is green to starboard and red to port."""
    kind = c.kind if c.kind != "side" else "port" if c.port else "starboard"
    nav_light(k, (0, 0, 0), kind, 180 if kind == "stern" else 0, c.size)


@gear("radome", radius=Number(.1, 5, .5), stand=Number(0, 5, .5), paint=Material("house"))
def radome(k, c, m):
    if c.stand:
        s.round_(k, (0, 0, 0), (0, c.stand, 0), c.radius * .35, STEEL, c.paint.tint, .2, 10)
    s.dome(k, (0, c.stand + c.radius * .75, 0), c.radius)


@gear("antenna", height=Number(.3, 12, 3), lean=Number(-2, 2, 0))
def antenna(k, c, m):
    s.whip(k, (0, 0, 0), c.height, c.lean)


@gear("pole", height=Number(.3, 30), radius=Number(.02, 1, .1), lean=Number(-3, 3, 0), light=Flag(False), paint=Material("house"))
def pole(k, c, m):
    """Foremast or flagstaff; `light` puts the masthead light on it, `lean` is how far its top stands aft."""
    s.round_(k, (0, 0, 0), (0, c.height, c.lean), c.radius, c.paint.surface, c.paint.tint, .25, 10)
    if c.light:
        nav_light(k, (0, c.height - .02, c.lean), "mast", size=.8 + 2 * c.radius)


@gear("mast", height=Number(1, 30), radius=Number(.03, 1, .2), legs=Number(.3, 5, 1.5), paint=Material("house"),
      yards=List(List(Number(0, 10), 2, 2), 0, 4, ((.6, 1.6), (.82, 1.0))), radars=List(List(Number(-1, 5), 3, 3), 0, 4, ((.27, 2.3, -1), (.47, 1.5, -1))),
      domes=List(List(Number(-5, 5), 3, 3), 0, 4, ()), stays=List(Point(), 0, 8, ()))
def mast(k, c, m):
    """yards: (share of the height, half width); radars: (share, width, -1 ahead or 1 aft of the mast); domes: (share, x, radius); stays: foot of each."""
    s.pole_mast(k, (0, 0, 0), c.height, c.radius, c.paint.tint, c.yards, c.legs, c.radars, c.domes, c.stays)


@gear("funnel", height=Number(.5, 12), length=Number(.4, 8, 2.6), width=Number(.3, 6, 1.5), pipes=Whole(1, 4, 2), rake=Number(-.3, .5, .05), paint=Material("house"), band=Material(None),
      form=Choice("oval", "round", "square", default="oval"), taper=Number(.4, 1.3, 1, "width of the top as a share of the foot"), top=Colour(BLACK),
      bands=List(Group(start=Number(0, 1), end=Number(0, 1), colour=Colour()), 0, 6, None))
def funnel(k, c, m):
    """Its band has the paint of the hull unless `band` says otherwise. `bands`, from below and in shares of the height, take its place."""
    s.funnel(k, (0, 0, 0), c.height, c.length, c.width, c.paint.tint, (c.band or m.hull).tint, c.pipes, c.rake,
             dict(oval=.85, round=1.0, square=.22)[c.form], c.taper, c.top, None if c.bands is None else [(b.start, b.end, b.colour) for b in c.bands])


@gear("casing", width=Number(.4, 8), length=Number(.4, 12), height=Number(.5, 15), door=Flag(True), paint=Material("house"))
def casing(k, c, m):
    """Steel trunk under a funnel or round a hatch, with a door aft."""
    w, l = c.width / 2, c.length / 2; items = {2: [s.door(w, m.door.tint, min(.7, c.width - .3))]} if c.door else {}
    s.house(k, [(w, -l), (-w, -l), (-w, l), (w, l)], 0, c.height, items, tint=c.paint.tint, wear=.25, key=f"{c.id}{c.port}")


@gear("ladder", coarsest=1, height=Number(.5, 20))
def ladder(k, c, m):
    s.ladder(k, (0, 0, 0), c.height)


@gear("flag", coarsest=1, size=Point((1.1, .8), 2), pattern=Choice("plain", "cross", "halves", "stripes", "disc", "swallowtail", default="cross"),
      colours=List(Colour(), 1, 4, ((.62, .08, .09), (.86, .87, .86), (.05, .12, .32))), staff=Number(0, 8, 1.8), wind=Number(0, 1, .8), lean=Number(-1, 2, .25))
def flag(k, c, m):
    """On a staff of its own, or at its place if `staff` is 0, and it blows aft. `wind` at 0 lets it hang down.

    cross: field, edge of the cross and the cross (Nordic); halves: above and below; disc: halves with the disc in the colours changed over;
    stripes: as many as `colours`; swallowtail: a field with a notch and a band in the second colour."""
    (w, h), q = c.size, [c.colours[min(i, len(c.colours) - 1)] for i in range(4)]; top = np.array([0, c.staff, c.lean * c.staff / 2])
    if c.staff:
        s.round_(k, (0, 0, 0), top, .018 + .004 * c.staff, WOOD, (.72, .60, .42), .2, 8)
    n, r = pick(k, (36, 24, 1), (9, 6, 1), (1, 1, 1))[:2]; u, v = np.meshgrid(np.linspace(0, 1, n + 1), np.linspace(0, 1, r + 1)); turn = k.rand(c.id, 0, 6)
    fall = (1 - c.wind) * 1.25; across = .09 * h * np.sin(u * 8 + v * 1.5 + turn) * u * (.4 + c.wind)
    p = np.stack([across, top[1] - h * v - w * u * np.sin(fall), top[2] + w * u * np.cos(fall) + .1 * h * (1 - c.wind) * np.sin(v * 9 + turn) * u], -1)
    mu, mv = (u[:-1, :-1] + u[1:, 1:]) / 2, (v[:-1, :-1] + v[1:, 1:]) / 2; kind = np.zeros(mu.shape, int)
    if c.pattern == "cross":
        far = np.minimum(np.abs(mu - .36) * w, np.abs(mv - .5) * h) / h; kind = np.where(far < .07, 2, np.where(far < .14, 1, 0))
    elif c.pattern in ("halves", "disc"):
        kind = (mv > .5).astype(int)
        if c.pattern == "disc":
            kind = np.where(np.hypot((mu - .4) * w, (mv - .5) * h) < h / 3, 1 - kind, kind)
    elif c.pattern == "stripes":
        kind = np.minimum((mv * len(c.colours)).astype(int), 3)
    elif c.pattern == "swallowtail":
        kind = np.where(np.abs(mv - .5) < .15, 1, 0); kind[(mu > .72) & (np.abs(mv - .5) < (mu - .72) * 1.5)] = -1
    with k.using(snow=0.0):
        for i in range(4):
            for a, b in zip(*np.nonzero(kind == i)):                                       # seen from both sides
                face = np.array([p[a, b], p[a + 1, b], p[a + 1, b + 1], p[a, b + 1]]); k.poly(face, RUBBER, q[i], .1); k.poly(face[::-1], RUBBER, q[i], .1)


@gear("outboard", size=Number(.5, 2, 1, "times one of sixty horsepower"), cowl=Colour((.10, .11, .12)), stripe=Colour((.75, .76, .76)), raised=Number(0, 75, 0, "degrees tilted out of the water"))
def outboard(k, c, m):
    """Motor on a transom: its place is the top of the transom, and it hangs aft of it."""
    with k.at((0, 0, 0), scale=c.size):
        k.box((0, -.1, .06), (.3, .34, .16), STEEL, DARK, .3)
        with k.at((0, .1, .14), pitch=-c.raised):
            n = pick(k, 20, 9, 5); a = np.arange(n) * 2 * np.pi / n; loop = lambda y, f, back=0: np.stack([.19 * f * np.cos(a), np.full(n, y), .2 + back - .29 * f * np.sin(a)], 1)
            k.grid([loop(.05, .78), loop(.1, .95), loop(.17, 1)], RUBBER, c.cowl, .15, 50, close=True); k.grid([loop(.17, 1.004), loop(.22, 1.004)], RUBBER, c.stripe, .15, 50, close=True)
            k.grid([loop(.22, 1), loop(.38, .96), loop(.48, .8, .02), loop(.53, .45, .04)], RUBBER, c.cowl, .15, 50, close=True); k.poly(loop(.53, .45, .04), RUBBER, c.cowl, .15)
            k.beam((0, .1, .2), (0, -.72, .2), .12, .2, STEEL, DARK, .25, up=(0, 0, 1)); k.box((0, -.4, .28), (.24, .025, .36), STEEL, DARK, .25)
            s.round_(k, (0, -.66, .02), (0, -.66, .42), .055, STEEL, DARK, .3, 10)
            for i in range(3) if k.detail < 2 else ():
                b = i * 2.094; k.beam((0, -.66, .45), (.15 * np.cos(b), -.66 + .15 * np.sin(b), .47), .09, .02, STEEL, (.3, .31, .32), .2)
            s.bar(k, [(0, .2, -.02), (.05, .24, -.55)], .022, RUBBER, DARK, .2, 7) if k.detail < 2 else None


# ---- cargo and catch ------------------------------------------------------------------------------------------------------------
@gear("container", colours=List(Colour(), 1, 4), length=Number(2, 13, 6.06))
def container(k, c, m):
    """A stack, one colour for each container from below."""
    for i, colour in enumerate(c.colours):
        turn = 180 * (k.rand(f"{c.id}{i}") < .5) + k.rand(f"box{c.id}{i}", -.6, .6)
        s.container(k, (0, 2.6 * i, 0), turn, colour, c.length, f"{c.id}{i}")


@gear("tank", length=Number(1, 15, 5), radius=Number(.3, 3, 1), upright=Flag(False), colour=Colour(WHITE))
def tank(k, c, m):
    r = c.radius
    if not c.upright:
        s.tank(k, (0, 0, 0), 0, c.length, r, c.colour); return
    h = c.length
    k.lathe([(r * .5, 0), (r * .5, .5), (r, .9), (r, h * .863), (r * .8, h * .96), (r * .3, h * .995), (0, h)], STEEL, c.colour, .25, pick(k, 24, 9, 5))
    if k.detail == 0:
        for a in range(4):
            x, z = r * np.cos(a * np.pi / 2 + .785), r * np.sin(a * np.pi / 2 + .785); k.beam((x, 0, z), (x, 1.5, z), .14, .14, STEEL, GREY, .3)
        s.ladder(k, (0, .3, r + .12), h - .57)


@gear("pipes", length=Number(2, 20, 11.6), width=Number(.5, 6, 2.9), count=Whole(2, 14, 9), layers=Whole(1, 5, 3), colour=Colour((.42, .30, .24)))
def pipes(k, c, m):
    """A bundle of steel pipe on dunnage."""
    if k.detail == 2:
        k.box((0, .45, 0), (c.width * .97, .8, c.length), STEEL, np.multiply(c.colour, .88), .5, skip="-y"); return
    n = pick(k, c.count, max(2, c.count // 2)); w = c.width / n
    for lv in range(pick(k, min(c.layers, n), 1)):
        for i in range(n - lv):
            x = (i - (n - lv - 1) / 2) * w; y = .32 + lv * w * .87; s.bar(k, [(x, y, -c.length / 2), (x, y, c.length / 2)], w * .47, STEEL, c.colour, .55, 9)
    for z in (-.4, 0, .4):
        k.box((0, .07, z * c.length), (c.width + .3, .16, .22), WOOD, (.6, .5, .4), .5, skip="-y")


@gear("basket", size=Point((2, 1.1, 4)), colour=Colour((.72, .42, .12)))
def basket(k, c, m):
    """Open steel basket with a crate and a box in it."""
    w, h, l = c.size[0] / 2, c.size[1], c.size[2] / 2
    if k.detail == 2:
        k.box((0, h * .45, 0), (w * 2, h * .9, l * 2), STEEL, np.multiply(c.colour, .7), .5, skip="-y"); return
    corners = ((-w, -l), (w, -l), (w, l), (-w, l))
    for a, b in zip(corners, corners[1:] + corners[:1]):
        k.beam((a[0], .15, a[1]), (b[0], .15, b[1]), .1, .16, STEEL, c.colour, .4); k.beam((a[0], h, a[1]), (b[0], h, b[1]), .08, .1, STEEL, c.colour, .4)
        for f in (0, .25, .5, .75) if k.detail == 0 else ():
            q = np.array(a) + np.subtract(b, a) * f; k.beam((q[0], .1, q[1]), (q[0], h, q[1]), .07, .07, STEEL, c.colour, .4, caps=False)
    k.box((0, .13, 0), (w * 1.9, .06, l * 1.95), STEEL, DARK, .5)
    k.box((w * .2, .55, -l * .4), (w * 1.2, .8, l * .75), WOOD, (.66, .56, .44), .3); k.box((-w * .2, .45, l * .5), (w, .6, l * .6), STEEL, GREY, .3)


@gear("fish-boxes", count=Whole(1, 8, 3), colour=Colour((.16, .33, .45)), twist=Number(-10, 10, 2, "degrees from box to box"), iced=Flag(True))
def fish_boxes(k, c, m):
    for i in range(c.count):
        s.fish_box(k, (0, .265 * i, 0), c.twist * i, c.colour, c.iced and i == c.count - 1)


@gear("hatch", size=Point((1.5, .52, 1.6)), paint=Material("gear"), cover=Colour((.55, .57, .52)), battens=Whole(0, 8, 3))
def hatch(k, c, m):
    """Coaming with a tarpaulin over it, held down by battens."""
    w, h, l = c.size; k.box((0, h / 2 - .06, 0), (w, h, l), *c.paint, skip="-y")
    s.slab(k, s.outline(w / 2 + .05, -l / 2 - .06, l / 2 + .06), h, .08, 0, c.cover, np.multiply(c.cover, .78), RUBBER)
    if k.detail == 0:
        for x in np.linspace(-.3, .3, c.battens):
            k.box((x * w, h + .025, 0), (.07, .05, l + .06), WOOD, (.6, .52, .42), .5, skip="-y")


# ---- ice and snow on a working ship --------------------------------------------------------------------------------------------------
@gear("frozen-spray", coarsest=1, size=Point((1, .3, 1)), chance=Text(None))
def frozen_spray(k, c, m):
    """A heap of ice frozen round the foot of a fitting. `chance`: another word, another shape."""
    lump(k, (0, 0, 0), c.size, c.chance or c.id)


@gear("snow-patch", coarsest=1, size=Point((2, .13, 2)), chance=Text(None))
def snow_patch(k, c, m):
    drift(k, (0, 0, 0), c.size, c.chance or c.id)


@gear("netting", coarsest=1, size=Point((1, .5, 1.1)), colour=Colour((.12, .30, .27)), floats=Flag(False))
def netting(k, c, m):
    """A heap of net, with `floats` on top."""
    lump(k, (0, 0, 0), c.size, c.id, .5, "roofing", c.colour)
    for i in range(6) if c.floats and k.detail == 0 else ():
        a = i * 1.1; x, h, z = c.size
        k.lathe([(.13 * np.cos(q), .13 * np.sin(q)) for q in np.linspace(-1.57, 1.57, 8)], RUBBER, k.choice(f"{c.id}{i}", ((.80, .38, .12), (.78, .70, .3))), .25, 12,
                (.2 * x * np.cos(a), h * .92 + .05 * (i % 2), .23 * z * np.sin(a)))
