"""Ships and arrangements of nature that are made from definitions."""
import unittest
from dataclasses import replace
import numpy as np
from af_producer.structures import definitions
from af_producer.structures.design import Settings
from af_producer.structures.generators import nature, ship
from af_producer.structures.kit import Kit, _islands
from af_producer.structures.surfaces import INDEX


def design(name):
    return definitions.library().resolve(name)


def drawn(d, detail=2):
    k = Kit(11, detail, d.part); d.draw(k); return k


def box(k):
    p = np.concatenate([c[0] for c in k.chunks]); return p.min(0), p.max(0)


class ShipTest(unittest.TestCase):
    def test_length_and_beam_stretch_the_hull_and_not_the_doors(self):
        base, short = design("trawler-sister"), design("trawler-sister-short")
        (a, b), (c, d) = box(drawn(base)), box(drawn(short))
        self.assertAlmostEqual((d - c)[2] / (b - a)[2], 32 / 42, delta=.07);     # the gear that overhangs keeps its size
        self.assertLess((d - c)[0], (b - a)[0])
        self.assertAlmostEqual(c[1], a[1], places=2)                # the same draught

    def test_bow_forward_and_both_sides_alike(self):
        for name in ("fishing-boat", "harbour-tug", "fjord-boat", "supply-ship"):
            with self.subTest(name):
                low, high = box(drawn(design(name))); self.assertLess(low[1], -.9); self.assertAlmostEqual(low[0], -high[0], delta=.35)
                self.assertAlmostEqual(low[2], -high[2], delta=1.0)

    def test_fleet_is_varied_and_repeatable(self):
        ids = [f"coast-boat-{i:03d}" for i in range(1, 13)]; boats = [design(i) for i in ids]
        self.assertGreater(len({b.materials.hull.tint for b in boats}), 5); self.assertGreater(len({b.parameters.length for b in boats}), 4)
        self.assertEqual([b.record for b in boats], [definitions.Library().resolve(i).record for i in ids])

    def reshaped(self, name, spray=1.0, **form):
        d = design(name); form = d.generator.fields["form"].read(form, None) if form else d.parameters.form
        return replace(d, parameters=Settings({**d.parameters, "form": form, "spray": spray}))

    def test_form_changes_the_hull_and_takes_the_gear_along(self):
        plain = box(drawn(design("harbour-tug")))
        for form in (dict(sheer=2.5, rake=2.2, bluff=1.6, flare=1.8, freeboard=1.4, draught=1.4, stern="broad"), dict(sheer=0, rake=.3, bluff=.7, flare=.6, freeboard=.8, draught=.7, stern="pointed"), dict(stern="narrow"), dict(stern="round")):
            with self.subTest(form):
                d = self.reshaped("harbour-tug", **form); self.assertEqual(list(d.generator.check(d.parameters, d.components, d.materials)), []); k = drawn(d, 1); low, high = box(k)
                self.assertTrue(all(np.isfinite(c[0]).all() and np.isfinite(c[1]).all() for c in k.chunks))
                self.assertAlmostEqual(low[0], -high[0], delta=.4); self.assertAlmostEqual((high - low)[2], (plain[1] - plain[0])[2], delta=1.2)
        high = box(drawn(self.reshaped("harbour-tug", freeboard=1.4)))[1]; self.assertGreater(high[1], plain[1][1] + .4)          # houses and mast rise with the deck
        d = self.reshaped("stern-trawler", stern="round"); self.assertTrue(any("ramp" in s for s in d.generator.check(d.parameters, d.components, d.materials)))

    def test_spray_from_none_to_much(self):
        ice = lambda d: sum(len(c[6]) for c in drawn(d, 0).chunks if c[4][0] == INDEX["ice"])
        none, usual = (ice(self.reshaped("harbour-tug", spray=s)) for s in (0, 1)); self.assertLess(none, .2 * usual)

    def test_stripes_lie_on_the_shell(self):
        d = design("livery-tug"); k = Kit(11, 0, d.part); it = ship.Ship(k, d.parameters, d.components, d.materials); c = next(c for c in d.components if c.type == "stripe"); it.paint, it.hull_wear = None, .1
        for side in (-1, 1):
            k.chunks.clear(); it.stripe(c, side); self.assertEqual(len(k.chunks), c.count)
            for chunk in k.chunks:
                p = chunk[0]; out = p[:, 0] * side - it.hull.breadth(it.hull.s_of(p[:, 2], p[:, 1]), p[:, 1]); self.assertGreater(out.min(), 0); self.assertLess(out.max(), .04)


class NatureTest(unittest.TestCase):
    def test_stone_has_the_colour_of_the_definition(self):
        red, black = (np.concatenate([c[3][:, :3] for c in drawn(design(i)).chunks if c[4][0] == INDEX["concrete"]]).mean(0) for i in ("coloured-stones", "coloured-stones-basalt"))
        self.assertGreater(red[0], red[2] * 1.4); self.assertLess(black.max(), .4)

    def test_leaves_have_the_colour_of_the_season(self):
        def leaves(name):
            t = np.concatenate([c[3][:, :3] for c in drawn(design(name), 1).chunks if c[4][0] == INDEX["foliage"]]); return t[:, 1].mean() / t[:, 0].mean()
        self.assertGreater(leaves("autumn-birches-summer"), leaves("autumn-birches") + .25)

    def test_strewn_things_keep_their_distance_and_places(self):
        d = design("blockfield"); c = next(c for c in d.components if c.type == "scatter")
        a, b = (nature.spots(Kit(11, detail, d.part), c) for detail in (0, 2)); self.assertEqual(a, b); self.assertGreater(len(a), 30)
        for i, p in enumerate(a):
            self.assertLessEqual(np.hypot(p[0] / c.area[0], p[1] / c.area[1]), 1 + 1e-9); self.assertTrue(c.size[0] <= p[2] <= c.size[1])
            for q in a[:i]:
                self.assertGreaterEqual(np.hypot(p[0] - q[0], p[1] - q[1]) + 1e-9, c.gap * (p[2] + q[2]) / 2)

    def test_stock_is_only_drawn_where_it_is_strewn(self):
        d = design("blockfield"); scatter = [c for c in d.components if c.type == "scatter"]; k = drawn(d)
        self.assertEqual(len(k.chunks), max(12, -(-len(nature.spots(Kit(11, 2, d.part), scatter[0])) * 3 // 5)))

    def test_what_does_not_fit_is_refused(self):
        g = design("blockfield").generator; c = design("blockfield").components
        self.assertEqual(list(g.check({}, c, {})), [])
        self.assertTrue(any("nothing strews it" in s for s in g.check({}, c[:-1], {}))); self.assertTrue(any("no component with stock" in s for s in g.check({}, c[1:], {})))

    def test_two_sets_of_one_definition_differ(self):
        a, b = (drawn(design(f"moraine-00{i}"), 1) for i in (1, 2)); self.assertNotEqual(box(a)[1].round(3).tolist(), box(b)[1].round(3).tolist())

    def test_no_piece_of_ice_hangs_in_the_air(self):
        for i in (1, 2, 3):
            for c in drawn(design(f"seracs-00{i}"), 0).chunks:
                points, which = np.unique(c[0].round(3), axis=0, return_inverse=True); pieces = _islands(which.ravel()[c[6]], len(points))
                self.assertLess(max(points[pieces == p, 1].min() for p in np.unique(pieces)), .3, f"seracs-00{i}")


if __name__ == "__main__":
    unittest.main()
