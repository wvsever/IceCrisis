"""Numerical selection tests independent of Blender."""
import unittest
from select_cards import order_cards,variant,parse,guard


class SelectionTests(unittest.TestCase):
    def test_stratified_nested(self):
        cards=[{"id":i,"cell":(i//3,0,0),"length":float(i%3)} for i in range(9)]
        first,cells=order_cards(cards)
        again,_=order_cards(list(reversed(cards)))
        self.assertEqual(cells,3)
        self.assertEqual([x["id"] for x in first],[x["id"] for x in again])
        self.assertEqual({x["id"] for x in first[:3]},{2,5,8})
        self.assertEqual(len({x["id"] for x in first}),9)
        self.assertEqual({x["cell"] for x in first[:4]},{x["cell"] for x in cards})

    def test_append_only_index_payload(self):
        doc={"meshes":[{"name":"Bear fur cards","primitives":[{"material":0,"indices":0}]}],
             "materials":[{"alphaMode":"MASK"}],"buffers":[{"byteLength":4}],
             "bufferViews":[],"accessors":[{}]}
        raw,hash_value=variant(doc,b"abcd",[{"id":3,"indices":[0,1,2]}])
        after,blob=parse(raw)
        self.assertEqual(blob[:4],b"abcd")
        self.assertEqual(blob[4:10],b"\x00\x00\x01\x00\x02\x00")
        self.assertEqual(guard(after)["indices"],1)
        self.assertEqual(guard(doc)["indices"],0)
        self.assertEqual(len(hash_value),64)


if __name__=="__main__":
    unittest.main()
