"""Synthetic aggregate contract tests; the existing VPT importer owns ZIP/PNG validation."""
import copy
import unittest
from unittest.mock import patch
from visual_capture_evidence import verify_capture, LANES, ENGINE, ANATOMY

GAME='a'*40
HEAD='b'*40
RESOLVED=dict(gameCommit=GAME, selectionCommit='c'*40, revision='d'*64,
              glbSha256='e'*64, levelsSha256='f'*64)
RUN=dict(id=42, run_attempt=2, head_sha=HEAD, event='workflow_dispatch', status='completed',
         conclusion='success', path='.github/workflows/arctic-leap-visual-playtesting.yml',
         repository={'full_name':'wvsever/IceCrisis'}, head_repository={'full_name':'wvsever/IceCrisis'})

def fixture():
    return [(backend,suite,'ignored.zip',{'id':i,'workflow_run':{'id':42,'head_sha':HEAD}})
            for i,(backend,suite) in enumerate(sorted(LANES),1)]

def reader(archive, artifact, backend, profile, suite, *, expected_checkout, expected_selection):
    assert expected_checkout==GAME and expected_selection==RESOLVED and profile=='comprehensive'
    cases=ENGINE if suite=='engine' else ANATOMY
    rows=[dict(session=session,caseId=case,actualBackend=backend) for session,case in sorted(cases)]
    return dict(runAttempt=2, workflowRun=42, checkout=GAME, workflowHead=HEAD,
                transportVerification={'catalogueSlice':'adult-dev-initial'},
                origin=dict(stage='DEV',selectionCommit=RESOLVED['selectionCommit'],
                            revision=RESOLVED['revision'],modelSha256=RESOLVED['glbSha256']),
                cases=rows), {str(i):b'not-real-evidence' for i in range(len(rows))}

class CaptureEvidenceTests(unittest.TestCase):
    def verify(self,bundles=None,run=None,run_id=42,read=reader):
        with patch('visual_capture_evidence.read_bundle',side_effect=read):
            return verify_capture(RESOLVED, RUN if run is None else run, run_id, 2, HEAD,
                                  fixture() if bundles is None else bundles)

    def test_exact_four_lanes_and_deterministic_digest(self):
        manifest,summary=self.verify()
        self.assertEqual(summary['verifiedCaseCount'],14)
        self.assertEqual(summary['backends'],['webgpu','webgl2'])
        self.assertEqual(manifest['visualInspection'],'NOT_ATTESTED_BY_TOOL')
        self.assertEqual(summary,self.verify(list(reversed(fixture())))[1])

    def test_missing_and_duplicate_lanes(self):
        for bundles in (fixture()[:-1],fixture()+[fixture()[0]]):
            with self.assertRaises(ValueError):
                self.verify(bundles)

    def test_wrong_run_or_attempt_or_failure(self):
        for run in (dict(RUN,conclusion='failure'),dict(RUN,run_attempt=1),dict(RUN,head_sha=GAME),
                    dict(RUN,event='push'),dict(RUN,path='.github/workflows/other.yml')):
            with self.assertRaises(ValueError):
                self.verify(run=run)
        with self.assertRaises(ValueError):
            self.verify(run_id=43)
        bundles=copy.deepcopy(fixture())
        bundles[0][3]['workflow_run']['id']=43
        with self.assertRaises(ValueError):
            self.verify(bundles)

    def test_wrong_case_backend_or_model_rejected(self):
        for fault in ('case','backend','stage','revision','slice','attempt','checkout'):
            def bad(*args,**kwargs):
                m,o=reader(*args,**kwargs)
                if fault=='case': m['cases'][0]['caseId']='substitution'
                if fault=='backend': m['cases'][0]['actualBackend']='fallback'
                if fault=='stage': m['origin']['stage']='legacy'
                if fault=='revision': m['origin']['revision']='0'*64
                if fault=='slice': m['transportVerification']['catalogueSlice']='all'
                if fault=='attempt': m['runAttempt']=1
                if fault=='checkout': m['checkout']=HEAD
                return m,o
            with self.subTest(fault=fault),self.assertRaises(ValueError):
                self.verify(read=bad)

if __name__=='__main__':
    unittest.main()
