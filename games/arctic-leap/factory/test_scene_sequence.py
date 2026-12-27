import copy
import unittest
from scene_sequence import plan, relation, transition, validate_schedule, STAGES

class SequenceTests(unittest.TestCase):
    def test_schedule(self):
        rows=plan(4,3,.6)
        self.assertEqual(len(rows),21)
        self.assertEqual(tuple(rows[i]["bearClip"] for i in range(0,21,3)),STAGES)
        for i in range(2,20,3):
            for k in ("reviewTimeSeconds","bearPlacement","fishPlacement"):
                self.assertEqual(rows[i][k],rows[i+1][k])
        frames=[dict(row,file=row["name"]+".png",bearBounds=[[0,0,0],[1,1,1]],
                     fishBounds=[[0,0,0],[1,1,1]]) for row in rows]
        validate_schedule(frames,rows)
        broken=copy.deepcopy(frames)
        broken[0]["bearPhase"]=.123
        for wrong in (frames[:-1],list(reversed(frames)),broken):
            with self.assertRaises(ValueError):
                validate_schedule(wrong,rows)
        with self.assertRaises(ValueError):
            plan(0,3,.6)

    def test_geometry(self):
        a=[[0,0,0],[1,1,1]]
        self.assertEqual(relation(a,[[1,0,0],[2,1,1]])["aabbDistanceMetres"],0)
        self.assertEqual(relation(a,[[1,0,0],[2,1,1]])["aabbIntersectionCubicMetres"],0)
        self.assertEqual(relation(a,[[.5,.5,.5],[1.5,1.5,1.5]])["aabbIntersectionCubicMetres"],.125)
        self.assertEqual(relation(a,[[4,5,0],[5,6,1]])["aabbDistanceMetres"],5)
        self.assertEqual(transition(a,[[1,0,0],[2,1,1]]),1)
        for wrong in ([[1,0,0],[0,1,1]],[[float("nan"),0,0],[1,1,1]]):
            with self.assertRaises(ValueError):
                relation(a,wrong)
if __name__=="__main__":
    unittest.main()
