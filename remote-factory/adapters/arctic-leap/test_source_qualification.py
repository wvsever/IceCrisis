"""Pure negative fixtures: no Blender, Git writes or remote requests."""
import importlib.util
from pathlib import Path
import unittest

spec=importlib.util.spec_from_file_location("qualification",Path(__file__).with_name("source-qualification.py"))
q=importlib.util.module_from_spec(spec)
spec.loader.exec_module(q)

class ProvenanceTests(unittest.TestCase):
    def test_inventory(self):
        reader=lambda commit,path: b"original"
        row={"path":"allowed","sha256":q.sha(b"original")}
        self.assertEqual(q.verify_rows([row],{"allowed"},"a"*40,reader),1)
        for rows, expected in (([row,row],{"allowed"}),([row],{"allowed","missing"}),
                               ([dict(row,path="unknown")],{"allowed"}),
                               ([dict(row,sha256="0"*64)],{"allowed"}),
                               ([dict(row,command="arbitrary")],{"allowed"})):
            with self.subTest(rows=rows,expected=expected), self.assertRaises(ValueError):
                q.verify_rows(rows,expected,"a"*40,reader)
    def test_component_application_state(self):
        row={"path":"allowed","sha256":q.sha(b"original"),"applied":"true"}
        with self.assertRaises(ValueError):
            q.verify_rows([row],{"allowed"},"a"*40,lambda *_:b"original",components=True)

if __name__=="__main__":
    unittest.main()
