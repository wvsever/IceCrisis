"""Makes measured/bergsbotn.json from the open height models of Kartverket: Fv862 on Senja from the lake below the Skaland tunnel down past the viewpoint of Bergsbotn and along the shore of the Bergsfjord, the land and the mountains around, the houses, and where the birch woods stand.

    python sources/survey_bergsbotn.py --tiles DIR

DIR keeps the downloaded tiles (about 210 MB) and stays outside the repository. Only this script needs the network; builds read the JSON.
The road, the land and the mountains are measured by `survey_trollstigen.py`, the houses by `survey_hamnoy.py`. Needs NumPy. One to one, turned so that the road runs towards -z; the sea is 0.
Senja lies in the zones 33 and 34 of UTM, and is read in 33, in which Kartverket serves the whole country.
"""
from types import SimpleNamespace
import numpy as np
from survey_atlantic_road import read, spaced
from survey_hamnoy import houses, rough
from survey_trollstigen import main, mean, packed

PLACE = SimpleNamespace(
    file="bergsbotn.json", title="Bergsbotn on Senja, Fv862: road, ground and shore from the lake below the Skaland tunnel down to the Bergsfjord and along it, the mountains around, the houses and the woods, from Kartverket's height models",
    zone=25833, east=593400, north=7702000, tile=(1450, 1100), size=(5800, 4400),           # metres, EPSG:25833, one point a metre
    # Read by eye from a shaded picture of the ground, metres from the north-west corner: the double bend below the lake, the bend at the viewpoint, the one below it, the bridge at the head of the fjord, the corner at the foot of the rock, and the two rivers in the settlement.
    bends=[(4980, 3480), (4805, 2865), (4645, 3104), (3962, 1638), (3583, 1410), (2800, 888), (1466, 938)], gentle=range(7), even=(5, 4, 3), tight=(1,),
    start=(5280, 3940), bridge=None, end=[(1415, 960), (1250, 1035), (1110, 1123), (1000, 1196)],
    by={0: [(5220, 3700)], 1: [(4890, 3100)], 3: [(4722, 2850), (4690, 2505), (4480, 2230), (4110, 1775), (4026, 1684)], 4: [(3850, 1582), (3770, 1550), (3690, 1517)], 5: [(3583, 1356), (3400, 1150), (3200, 1046), (3090, 990), (2990, 950)], 6: [(2640, 850), (2490, 846), (2060, 820), (1840, 845), (1725, 862), (1630, 880), (1550, 903)]},
    over=[((3962, 1638), 17), ((2795, 888), 11), ((1466, 937), 9)],            # three short bridges: the ground model has no road there
    river=[(4125, 1490), (4060, 1560), (3962, 1638), (3900, 1690), (3862, 1728)],
    turn=212, middle=(3491, 2014),             # the middle of the road; then corners and sizes in that frame
    land=(-760, -2600, 1600, 5200), step=5, far=40, fine=10, wide=(-4760, -8680, 10240, 14080), unit=2, beyond=(160, 40, -13560, -15080, 28000, 28800, 4),
    planes=True, packed=True, zero=0, sea=True)
BUILT = 260                                    # metres from the road within which houses are looked for
CELL = 20                                      # metres between the points of the woods
DECK = [(4786, 2850.5), (4799, 2852.8), (4811, 2854.3), (4824, 2857)]          # the viewpoint hangs out over the slope: the middle of its deck, read from the surface model


def more(s):
    high = s.surface - s.ground; h, w = high.shape; x0, z0, lw, lh = PLACE.land; where = lambda q: [round(float(v), 1) for v in s.to(q)]
    # Houses: near the road, and not where it is rough as the tops of trees are.
    near = np.zeros(high.shape, bool); road = near.copy()
    for x, y in spaced(s.road, 20):
        near[max(0, int(y) - BUILT):int(y) + BUILT, max(0, int(x) - BUILT):int(x) + BUILT] = True
    for x, y in spaced(s.road, 2):
        road[int(y) - 5:int(y) + 6, int(x) - 5:int(x) + 6] = True
    smooth = mean((rough(s.surface) < .3).astype(float), 2) > .5; near[2100:] = False; found = houses(s.surface, s.ground, near & ~road & smooth)
    turn = lambda a: float((np.degrees(a) - PLACE.turn - 90) % 180); out = []; built = np.zeros(high.shape, bool)
    for x, y, a, *rest in found:
        r = int(max(rest[:2]) / 2) + 4; built[max(0, int(y) - r):int(y) + r, max(0, int(x) - r):int(x) + r] = True; out.append([*where((x, y)), round(turn(a)), *(round(float(v), 1) for v in rest)])
    # Woods: the share of the ground under what stands 1.5 to 20 m high, in tenths, and how high most of it gets, in metres.
    wood = (high > 1.5) & (high < 20) & ~road & ~built; gx, gz = x0 + np.arange(lw // CELL + 1) * CELL, z0 + np.arange(lh // CELL + 1) * CELL; cover, tall = (np.zeros((len(gz), len(gx)), int) for _ in range(2))
    for j, z in enumerate(gz):
        for i, x in enumerate(gx):
            a, b = s.back(x, z); a, b = int(a), int(b); part = slice(max(0, b - CELL // 2), b + CELL // 2), slice(max(0, a - CELL // 2), a + CELL // 2); on = wood[part]
            if on.size and on.mean() > .04:
                cover[j, i] = round(float(on.mean()) * 10); tall[j, i] = round(float(np.percentile(high[part][on], 85)))
    print(f"{len(out)} houses, woods on {(cover > 2).mean():.0%} of the land, up to {tall.max()} m high")
    deck = [[*where(q), round(float(np.max([read(s.surface, np.array([q[0] + a, q[1] + b])) for a in (-1, 0, 1) for b in (-1, 0, 1)])), 1)] for q in DECK]
    return {"houses": out, "deck": deck, "woods": {"x": x0, "z": z0, "step": CELL, "width": len(gx), "height": len(gz), "cover": [packed(r) for r in np.diff(cover, axis=1, prepend=0).tolist()], "tall": [packed(r) for r in np.diff(tall, axis=1, prepend=0).tolist()]}}


if __name__ == "__main__":
    main(PLACE, __doc__, more)
