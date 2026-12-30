import tempfile
import unittest
from pathlib import Path
from copy import deepcopy
from ledger import Ledger, engineering_branch, validate_registration
from registration import observe_registration
from discovery import REPO
from service import EngineeringService,token_digest

class API:
    def __init__(self, branch):
        self.row=dict(number=155,state="open",updated_at="t",draft=False,
                      head={"sha":"a"*40,"ref":branch,"repo":{"full_name":REPO}},
                      base={"sha":"b"*40,"ref":"main","repo":{"full_name":REPO}},
                      changed_files=1)
        self.files=[dict(filename="games/arctic-leap/factory/readiness.py",status="modified")]
        self.calls=0
    def get(self,path):
        self.calls+=1
        if path.startswith("pulls/155/files?"):
            return deepcopy(self.files)
        if path=="pulls/155":
            return deepcopy(self.row)
        raise AssertionError(path)

class RegistrationTests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        p=Path(tmp.name)/"engineering.db"
        Ledger.provision(p)
        self.now=100
        self.ledger=Ledger(p,lambda:self.now)
        snapshot=dict(complete=True,observedAt=100,openPRPathsComplete=True,openPRPaths=[],
                      issues=[dict(issue=62,scope=["games/arctic-leap/factory/readiness.py"],
                                   eligible=True,openPR=False,dependenciesSatisfied=True,priority=1)])
        self.claim=self.ledger.operate("a","claim","claim",ttl=10,snapshot=snapshot,service_request=True)
        self.args=dict(issue=62,fence=1,pr=155,head="a"*40,base="b"*40)
        self.api=API(self.claim["branch"])
        self.policy={62:dict(scope=["games/arctic-leap/factory/readiness.py"],priority=1,dependencies=[])}
        self.svc=EngineeringService(self.ledger,{"a":token_digest("a"*64),"b":token_digest("b"*64)},
                                    self.policy,lambda:self.api)

    def register(self,request="reg",**changes):
        import json
        return self.svc.execute("a",json.dumps(dict(action="register",request=request,
                                                    **dict(self.args,**changes))).encode())

    def test_exact_registration_and_replay(self):
        first=self.register()
        self.assertEqual(first["status"],"registration-observed")
        self.assertTrue(first["scopeVerified"])
        self.assertFalse(first["ciVerified"])
        self.assertFalse(first["closureVerified"])
        self.assertFalse(first["verified"])
        self.assertEqual(first["changedPathCount"],1)
        calls=self.api.calls
        self.now=111
        self.api.row["head"]["sha"]="c"*40
        self.assertEqual(self.register(),dict(first,replayed=True))
        self.assertEqual(self.api.calls,calls)
        with self.assertRaisesRegex(ValueError,"REQUEST_CONFLICT"):
            self.register(head="c"*40)

    def test_wrong_branch_repository_and_revision(self):
        original=deepcopy(self.api.row)
        for key,value in (("ref","other"),("repo",{"full_name":"other/repo"}),("sha","c"*40)):
            self.api.row=deepcopy(original)
            self.api.row["head"][key]=value
            with self.assertRaisesRegex(ValueError,"PR_BINDING_MISMATCH"):
                self.register()

    def test_rename_escape_and_ancestor_scope_fail(self):
        for file in (
            dict(filename="games/arctic-leap/factory/readiness.py",status="renamed",
                 previous_filename="games/arctic-leap/assets/forbidden.glb"),
            dict(filename="games/arctic-leap/factory",status="modified"),
            dict(filename="games/arctic-leap/factory/other.py",status="modified")):
            self.api.files=[file]
            with self.assertRaisesRegex(ValueError,"PR_SCOPE_VIOLATION"):
                self.register()

    def test_broad_game_scope_never_covers_shipped_models(self):
        scope=["games/arctic-leap/game"]
        args=dict(now=100,session="a",scope=scope,**self.args)
        base=dict(self.args,kind="engineering-pr-observation-v1",observedAt=100,
                  branch=self.claim["branch"],openPRPathsComplete=True)
        source="games/arctic-leap/game/src/game.ts"
        self.assertEqual(validate_registration(dict(base,openPRPaths=[source]),**args),[source])
        with self.assertRaisesRegex(ValueError,"PRODUCTION_SCOPE"):
            validate_registration(dict(base,openPRPaths=[
                source,"games/arctic-leap/game/public/models/iceberg.glb"]),**args)

    def test_missing_files_drift_and_expiry(self):
        self.api.files=[]
        with self.assertRaisesRegex(ValueError,"INCOMPLETE_PR_FILES"):
            self.register()
        self.api.files=[dict(filename="games/arctic-leap/factory/readiness.py",status="modified")]
        self.now=110
        with self.assertRaisesRegex(ValueError,"STALE_FENCE"):
            self.register()

    def test_changed_head_during_observation(self):
        class Drift(API):
            def get(self,path):
                result=super().get(path)
                if self.calls==3:
                    result["updated_at"]="later"
                return result
        with self.assertRaisesRegex(ValueError,"PR_DRIFT"):
            observe_registration(Drift(self.claim["branch"]),"a",clock=lambda:100,**self.args)

    def test_cross_session_denied_and_no_forged_evidence(self):
        import json
        body=dict(action="register",request="reg",**self.args)
        with self.assertRaisesRegex(ValueError,"PR_BINDING_MISMATCH|STALE_FENCE"):
            self.svc.execute("b",json.dumps(body).encode())
        body["snapshot"]={"kind":"fake"}
        with self.assertRaisesRegex(ValueError,"INVALID_FIELDS"):
            self.svc.execute("a",json.dumps(body).encode())

if __name__=="__main__":
    unittest.main()
