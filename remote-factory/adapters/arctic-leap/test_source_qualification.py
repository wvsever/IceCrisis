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
    def test_successor_lists_everything_that_was_used(self):
        reader=lambda commit,path: b"original"
        digest=q.sha(b"original")
        row=lambda path: {"path":path,"sha256":digest}
        producer,groom,component=q.PRODUCER+"a.py",q.GROOM+"b.py",q.PREFIX+"development/c.py"
        tools=[q.PREFIX+"factory/"+n for n in ("pb11_assemble.py","pb11_qualify_assembly.py",
               "pb11_compatibility.cjs","derive_lods.cjs")]+[q.PREFIX+"game/package-lock.json"]
        assembly={"componentInputs":[dict(row(component),applied=True)],"producerInputs":[row(producer)],
                  "visualReview":{"renderInputs":[row(groom)]}}
        rows=[row(p) for p in [producer,groom,component,*tools]]
        inventory=lambda commit,prefix: {producer} if prefix==q.PRODUCER else {groom}
        check=lambda rows,refs={component:row(component)},files=inventory: q.successor(
            {"historicalInputs":rows},assembly,refs,"a"*40,reader,files)
        self.assertEqual(check(rows),{"historicalInputs":8,"components":1})
        for bad in (rows[1:],rows[:-1],rows+[rows[0]],rows+[row("unknown")],[dict(rows[0],sha256="0"*64)]+rows[1:]):
            with self.assertRaises(ValueError):
                check(bad)
        with self.assertRaises(ValueError):
            check(rows,refs={})
        with self.assertRaises(ValueError):
            check(rows,files=lambda commit,prefix: inventory(commit,prefix)|{q.PRODUCER+"new.py"})

if __name__=="__main__":
    unittest.main()
