import unittest
from scene_effects import atlas, frame_at, uv_rect, schedule, CARDS, CONTROL_SAMPLE, EFFECTS
from scene_sequence import plan
# Keep catch regressions in the existing scene CI entrypoint without changing its workflow.
from test_scene_catch import CatchTests

class EffectsTests(unittest.TestCase):
    def test_grid(self):
        layout=dict(columns=2,rows=2,frames=4,fps=3)
        self.assertEqual(atlas(layout,8,4),(4,2))
        self.assertEqual(uv_rect(layout,8,4,0),[.0625,.625,.4375,.875])
        self.assertEqual(uv_rect(layout,8,4,3),[.5625,.125,.9375,.375])
        self.assertEqual(frame_at(layout,.5,True),1)
        self.assertEqual(frame_at(layout,2,True),2)
        self.assertEqual(frame_at(layout,2,False),3)
        with self.assertRaises(ValueError): atlas(layout,7,4)
        with self.assertRaises(ValueError): uv_rect(layout,8,4,4)
        with self.assertRaises(ValueError): atlas(dict(layout,fps=0),8,4)
        with self.assertRaises(ValueError): frame_at(layout,-1,True)

    def test_schedule(self):
        layouts={a:dict(columns=2,rows=2,frames=4,fps=5) for a in EFFECTS}
        rows=plan(4,3,.6)
        for sample in rows:
            effects=schedule(sample,layouts)
            counts={a:sum(e["asset"]==a for e in effects) for a in EFFECTS}
            splashing=sample["name"] in ("05-swim-02","06-climb-00")
            self.assertEqual(counts,dict(CARDS,splash=int(splashing)))
            snow=[e for e in effects if e["asset"]=="snow-particles"]
            self.assertEqual(len({tuple(e["positionMetres"]) for e in snow}),len(snow))
            self.assertTrue(all(e["widthMetres"]<.15 and e["positionMetres"][2]>.3 for e in snow))
            self.assertEqual(effects,schedule(sample,layouts))
            self.assertTrue(all(0<=e["frame"]<4 for e in effects))
        control=next(r for r in rows if r["name"]==CONTROL_SAMPLE)
        self.assertLess(control["bearPlacement"][2],0)  # in the water
        # Both sides of the clip boundary share one clock, hence one splash frame.
        after=next(r for r in rows if r["name"]=="06-climb-00")
        self.assertEqual(schedule(control,layouts),schedule(after,layouts))
        self.assertEqual({e["asset"] for e in schedule(control,layouts)},set(EFFECTS))
        self.assertEqual(frame_at(dict(columns=1,rows=1,frames=1,fps=0),100,True),0)

if __name__=="__main__":
    unittest.main()
