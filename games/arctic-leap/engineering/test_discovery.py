import tempfile
import unittest
from pathlib import Path
from copy import deepcopy
from discovery import discover, pages, REPO
from ledger import Ledger

class Fake:
    def __init__(self):
        self.issues = [{"number": n, "state":"open", "updated_at":"t"}
                       for n in (70,139,62,68,99)]
        self.pr = dict(number=154,state="open",updated_at="t",
                       head={"sha":"a"*40},base={"sha":"b"*40,"ref":"main","repo":{"full_name":REPO}},
                       changed_files=1,body="Refs #68",title="Other change")
        self.files = [dict(filename="games/arctic-leap/docs/new.md",status="renamed",
                           previous_filename="games/arctic-leap/engineering/old.py")]
        self.calls = []
    def get(self,path):
        self.calls.append(path)
        if path.startswith("issues?"):
            return deepcopy(self.issues)
        if path.startswith("pulls?"):
            return [deepcopy(self.pr)]
        if path.startswith("pulls/154/files?"):
            return deepcopy(self.files)
        if path=="pulls/154":
            return deepcopy(self.pr)
        raise AssertionError(path)

def policy():
    return {
        139: dict(scope=["games/arctic-leap/engineering"],priority=100,dependencies=[]),
        62: dict(scope=["games/arctic-leap/factory/readiness.py"],priority=10,dependencies=[]),
        68: dict(scope=["games/arctic-leap/AGENTS.md"],priority=80,dependencies=[]),
        99: dict(scope=["games/arctic-leap/docs"],priority=90,dependencies=[68]),
    }

class DiscoveryTests(unittest.TestCase):
    def test_rename_overlap_and_dependency_feed_real_ledger(self):
        result = discover(Fake(),policy(),lambda:100)
        self.assertIn("games/arctic-leap/engineering/old.py",result["snapshot"]["openPRPaths"])
        self.assertEqual(result["dependencyBlockedIssues"],[99])
        self.assertEqual(result["unclassifiedIssues"],[70])
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"ledger.db"
            Ledger.provision(p)
            result=Ledger(p,lambda:100).operate("session","request","claim",
                                                 ttl=60,snapshot=result["snapshot"])
            self.assertEqual(result["issue"],62)

    def test_missing_rename_and_truncated_files_fail(self):
        api=Fake()
        del api.files[0]["previous_filename"]
        with self.assertRaisesRegex(ValueError,"MISSING_RENAME_SOURCE"):
            discover(api,policy(),lambda:100)
        api=Fake()
        api.pr["changed_files"]=2
        with self.assertRaisesRegex(ValueError,"INCOMPLETE_PR_FILES"):
            discover(api,policy(),lambda:100)

    def test_head_drift_fails(self):
        class Drift(Fake):
            def get(self,path):
                row=super().get(path)
                if path=="pulls/154" and self.calls.count(path)==2:
                    row["head"]["sha"]="c"*40
                return row
        with self.assertRaisesRegex(ValueError,"PR_DRIFT"):
            discover(Drift(),policy(),lambda:100)

    def test_issue_inventory_drift_fails(self):
        class Drift(Fake):
            def get(self,path):
                row=super().get(path)
                if path.startswith("issues?") and self.calls.count(path)==2:
                    row.pop()
                return row
        with self.assertRaisesRegex(ValueError,"ISSUE_INVENTORY_DRIFT"):
            discover(Drift(),policy(),lambda:100)

    def test_pagination_requires_terminal_page_and_unique_entries(self):
        class Paged:
            def __init__(self,duplicate=False):
                self.calls=0
                self.duplicate=duplicate
            def get(self,path):
                self.calls+=1
                return [{"number":i} for i in range(1,101)] if self.calls==1 else (
                    [{"number":1}] if self.duplicate else [])
        api=Paged()
        self.assertEqual(len(pages(api,"issues?state=open",100,lambda x:x["number"])),100)
        self.assertEqual(api.calls,2)
        with self.assertRaisesRegex(ValueError,"DUPLICATE_PAGE_ENTRY"):
            pages(Paged(True),"issues?state=open",100,lambda x:x["number"])

    def test_invalid_policy_and_expired_observation(self):
        with self.assertRaisesRegex(ValueError,"INVALID_POLICY"):
            discover(Fake(),{70:policy()[139]},lambda:100)
        times=iter([100,151])
        with self.assertRaisesRegex(ValueError,"DISCOVERY_EXPIRED"):
            discover(Fake(),policy(),lambda:next(times))

if __name__=="__main__":
    unittest.main()
