import json
import tempfile
import unittest
from copy import deepcopy
from pathlib import Path
from ledger import Ledger
from service import EngineeringService,token_digest
from test_registration import API
from ci_evidence import observe_ci, read_ci_policy
from discovery import REPO

RULES=[dict(workflowId=42,path=".github/workflows/arctic-leap-engineering.yml"),
       dict(workflowId=43,path=".github/workflows/arctic-leap-readiness.yml")]

class Runs(API):
    def __init__(self,branch):
        super().__init__(branch)
        self.runs=[dict(id=i,workflow_id=rule["workflowId"],run_number=1,run_attempt=1,
                        head_sha="a"*40,head_branch=branch,event="pull_request",
                        repository={"full_name":REPO},head_repository={"full_name":REPO},
                        path=rule["path"],status="completed",conclusion="success",
                        updated_at="t",pull_requests=[])
                   for i,rule in enumerate(RULES,1)]
        self.list_calls=0
        self.drift=False
    def get(self,path):
        if path.startswith("actions/runs?"):
            self.list_calls+=1
            if self.drift and self.list_calls==2:
                self.runs[0]["run_attempt"]=2
            return dict(total_count=len(self.runs),workflow_runs=deepcopy(self.runs))
        if path.startswith("actions/runs/"):
            return deepcopy(next(r for r in self.runs if r["id"]==int(path.split("/")[-1])))
        return super().get(path)

class CIReceiptTests(unittest.TestCase):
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
        claim=self.ledger.operate("a","claim","claim",ttl=60,snapshot=snapshot,service_request=True)
        self.api=Runs(claim["branch"])
        self.policy={62:dict(scope=["games/arctic-leap/factory/readiness.py"],priority=1,dependencies=[])}
        self.svc=EngineeringService(self.ledger,{"a":token_digest("a"*64)},self.policy,
                                    lambda:self.api,ci_policy={62:RULES})
        self.args=dict(issue=62,fence=1,pr=155,head="a"*40,base="b"*40)
        self.svc.execute("a",json.dumps(dict(action="register",request="reg",**self.args)).encode())
    def check(self,request="ci",**changes):
        args=dict(self.args,registration_request="reg")
        args.update(changes)
        return self.svc.execute("a",json.dumps(dict(action="verify-ci",request=request,**args)).encode())

    def test_exact_head_receipt_and_historical_replay(self):
        result=self.check()
        self.assertTrue(result["ciVerified"])
        self.assertEqual(result["successfulCount"],2)
        self.assertFalse(result["allExplicitPRBase"])
        self.assertFalse(result["closureVerified"])
        self.assertEqual(len(result["evidenceDigest"]),64)
        self.api.runs[0]["conclusion"]="failure"
        self.now=161
        self.assertEqual(self.check(),dict(result,replayed=True))
        with self.assertRaisesRegex(ValueError,"STALE_FENCE"):
            self.check("fresh")

    def test_newest_pending_or_failed_run_blocks_old_success(self):
        latest=dict(self.api.runs[0],id=3,run_number=2,status="in_progress",conclusion=None)
        self.api.runs.append(latest)
        result=self.check()
        self.assertFalse(result["ciVerified"])
        self.assertEqual(result["successfulCount"],1)
        latest.update(status="completed",conclusion="failure")
        self.assertFalse(self.check("next")["ciVerified"])

    def test_missing_and_explicit_association_mismatch(self):
        self.api.runs.pop()
        self.assertFalse(self.check()["ciVerified"])
        self.api.runs[0]["pull_requests"]=[dict(number=999,head={"sha":"a"*40},
                                               base={"sha":"b"*40,"ref":"main"})]
        self.assertEqual(self.check("second")["successfulCount"],0)

    def test_explicit_association_and_wrong_head(self):
        for run in self.api.runs:
            run["pull_requests"]=[dict(number=155,head={"sha":"a"*40},
                                       base={"sha":"b"*40,"ref":"main"})]
        self.assertTrue(self.check()["allExplicitPRBase"])
        self.api.runs[0]["head_sha"]="c"*40
        with self.assertRaisesRegex(ValueError,"RUN_BINDING_MISMATCH"):
            self.check("next")

    def test_drift_and_registration_binding(self):
        self.api.drift=True
        with self.assertRaisesRegex(ValueError,"CI_INVENTORY_DRIFT"):
            self.check()
        with self.assertRaisesRegex(ValueError,"REGISTRATION_REQUIRED"):
            self.check(registration_request="missing")
        self.api.drift=False
        self.api.row["head"]["sha"]="c"*40
        with self.assertRaisesRegex(ValueError,"PR_BINDING_MISMATCH"):
            self.check()

    def test_policy_and_path_binding(self):
        with self.assertRaisesRegex(ValueError,"INVALID_CI_POLICY"):
            read_ci_policy({62:[]})
        self.api.runs[0]["path"]=".github/workflows/other.yml"
        with self.assertRaisesRegex(ValueError,"WORKFLOW_PATH_MISMATCH"):
            self.check()

if __name__=="__main__":
    unittest.main()
