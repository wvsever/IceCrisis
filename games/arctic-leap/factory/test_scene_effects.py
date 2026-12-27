import unittest
from scene_effects import atlas, frame_at, uv_rect, schedule, EFFECTS
from scene_sequence import plan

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
        layouts={a:dict(columns=2,rows=2,frames=4,fps=3) for a in EFFECTS}
        rows=plan(4,3,.6)
        for sample in rows:
            expected=4 if sample["bearClip"] in ("swim","climb") else 3
            effects=schedule(sample,layouts)
            self.assertEqual(len(effects),expected)
            self.assertEqual(effects,schedule(sample,layouts))
            self.assertTrue(all(0<=e["frame"]<4 for e in effects))
        self.assertEqual({e["asset"] for e in schedule(rows[16],layouts)},set(EFFECTS))
        self.assertEqual(frame_at(dict(columns=1,rows=1,frames=1,fps=0),100,True),0)

if __name__=="__main__":
    unittest.main()
