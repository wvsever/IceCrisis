import unittest
import numpy as np
from attachment_metrics import pad_components, match_source, summarize


class AttachmentMetrics(unittest.TestCase):
    def test_open_rings_exclude_centres(self):
        v=np.array([[0,0,0],[1,0,0],[0,1,0],[-1,0,0],[0,-1,0]],float)
        t=np.array([[0,1,2],[0,2,3],[0,3,4],[0,4,1]])
        groups=pad_components(np.concatenate([v,v+[4,0,0]]),
                             np.concatenate([t,t+5]))
        self.assertEqual(len(groups),2)
        np.testing.assert_array_equal(groups[0][1],[1,2,3,4])
        np.testing.assert_array_equal(groups[1][1],[6,7,8,9])

    def test_exact_correspondence_and_missing(self):
        s=np.array([[.1,.2,.3],[.4,.5,.6],[.7,.8,.9]])
        np.testing.assert_array_equal(match_source(s,s[[2,0]].astype(np.float32)),[1,-1,0])
        with self.assertRaises(ValueError):
            match_source(s,np.concatenate([s,s[:1]]))

    def test_clearance_summary(self):
        result=summarize([.001,.003],[-.001,.003])
        self.assertEqual(result["outwardSamples"],1)
        self.assertEqual(result["samples"],2)
        self.assertAlmostEqual(result["maxDistanceMetres"],.003)
        with self.assertRaises(ValueError):
            summarize([float("nan")],[0.])

if __name__=="__main__":
    unittest.main()
