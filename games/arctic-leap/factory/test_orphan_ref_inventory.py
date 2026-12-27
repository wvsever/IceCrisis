"""Isolated Git candidate namespace inventory tests."""
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from authority import Authority,Refused,initialize
import publish_candidate as pub
from orphan_ref_inventory import scan_candidate_refs
from test_integrated_lifecycle import LocalGitAPI,MANIFEST,fixture

class OrphanInventoryTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root=Path(self.tmp.name)/"repo"
        root.mkdir()
        self.api=LocalGitAPI(root)
        db=Path(self.tmp.name)/"authority.db"
        initialize(db,MANIFEST,[1,2])
        self.store=Authority(db,MANIFEST,[1,2],self.api,lambda:1000000)
        self.base=self.api.main()
        self.old_get=self.api.get

    def get(self,path):
        if not path.startswith("branches?"):
            return self.old_get(path)
        fields=dict(x.split("=") for x in path.split("?")[1].split("&"))
        size,page=int(fields["per_page"]),int(fields["page"])
        rows=[]
        for line in self.api.git("for-each-ref","--format=%(refname:strip=2) %(objectname)","refs/heads").decode().splitlines():
            name,head=line.split()
            rows.append({"name":name,"commit":{"sha":head}})
        return rows[(page-1)*size:page*size]

    def test_inventory_detects_refs_without_authority_and_conflicts(self):
        # The orphan has no database record. The unrecorded ref has a decision
        # but no projection intent; it must not be adopted even if identical.
        _,orphan=fixture("snow")
        pub.publish(self.api,self.base,orphan,MANIFEST)
        for asset,claim_id,request in (("game-hud","1"*32,"2"*32),
                                        ("ice-floe-a","3"*32,"4"*32)):
            _,files=fixture(asset)
            claim=self.store.change(1,asset,claim_id,b"a"*32,"claim")
            self.store.submit(1,asset,request,b"a"*32,claim["fence"],self.base,files)
            if asset=="game-hud":
                pub.publish(self.api,self.base,files,MANIFEST)
            else:
                projection=self.store.project(request,self.api)
        self.api.git("update-ref","refs/heads/arctic-leap/candidate/not-canonical",self.base)
        writes=self.api.ref_writes
        with patch.object(self.api,"get",side_effect=self.get):
            first=scan_candidate_refs(self.store,self.api,page=1,size=2)
            self.assertEqual(first["nextPage"],2)
            second=scan_candidate_refs(self.store,self.api,page=2,size=2)
            third=scan_candidate_refs(self.store,self.api,page=3,size=2)
            self.assertTrue(third["endObserved"])
            all_findings=first["findings"]+second["findings"]+third["findings"]
            self.assertEqual({x["status"] for x in all_findings},
                             {"orphan-ref","unrecorded-ref-conflict",
                              "completed-ref-observed","malformed-candidate-ref"})
            self.assertFalse(first["remoteBytesVerified"])
            self.assertFalse(first["crossPageAtomic"])
            branch=projection["git"]["branch"]
            self.api.git("update-ref","refs/heads/"+branch,self.base,projection["git"]["commit"])
            changed=scan_candidate_refs(self.store,self.api)
            self.assertIn("completed-ref-conflict",{x["status"] for x in changed["findings"]})
        self.assertEqual(self.api.ref_writes,writes)

    def test_ancestor_ref_blocks_canonical_namespace_and_is_observed(self):
        for ancestor in ("arctic-leap","arctic-leap/candidate"):
            with self.subTest(ancestor=ancestor):
                ref="refs/heads/"+ancestor
                self.api.git("update-ref",ref,self.base)
                try:
                    candidate="refs/heads/arctic-leap/candidate/ice-floe-a/"+"a"*64
                    with self.assertRaises(subprocess.CalledProcessError):
                        self.api.git("update-ref",candidate,self.base)
                    before=self.api.git("for-each-ref","refs/heads")
                    writes=self.api.ref_writes
                    with patch.object(self.api,"get",side_effect=self.get):
                        result=scan_candidate_refs(self.store,self.api)
                    self.assertEqual(result["findings"],[{"branch":ancestor,
                        "observedHead":self.base,"status":"candidate-namespace-blocker"}])
                    self.assertFalse(result["repairAuthorized"])
                    self.assertFalse(result["remoteBytesVerified"])
                    self.assertEqual(self.api.git("for-each-ref","refs/heads"),before)
                    self.assertEqual(self.api.ref_writes,writes)
                finally:
                    self.api.git("update-ref","-d",ref,self.base)

    def test_remote_page_drift_refuses(self):
        calls=[0]
        def changed(path):
            rows=self.get(path)
            calls[0]+=1
            if calls[0]==2:
                rows.append({"name":"arctic-leap/candidate/rogue","commit":{"sha":self.base}})
            return rows
        with patch.object(self.api,"get",side_effect=changed):
            with self.assertRaisesRegex(Refused,"REMOTE_INVENTORY_PAGE_CHANGED"):
                scan_candidate_refs(self.store,self.api)
        self.assertEqual(self.api.ref_writes,0)

    def test_invalid_page_and_size_refuse(self):
        for kwargs in ({"page":0},{"size":101},{"size":0},{"page":10001}):
            with self.assertRaises(Refused):
                scan_candidate_refs(self.store,self.api,**kwargs)

if __name__=="__main__":
    unittest.main()
