"""REF-05 aggregate verifier; consumes REF-04's already correlated run, never dispatches."""
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'games/arctic-leap/game/ci'))
from vpt_evidence import read_bundle

LANES = {(backend, suite) for backend in ('webgpu', 'webgl2') for suite in ('engine', 'anatomy')}
ENGINE = {(session, case) for session in ('first', 'second') for case in ('engine-spawn', 'engine-tick-2')}
ANATOMY = {('anatomy', case) for case in ('pb-preview-left', 'pb-preview-face', 'pb-gameplay-steady')}

def require(ok, message):
    if not ok:
        raise ValueError(message)

def verify_capture(resolved, run, run_id, attempt, workflow_head, bundles):
    """Run and artifact metadata MUST be authenticated GitHub API results.
    REF-04 must bind run ID/attempt to request before invoking; no latest-run lookup.
    bundles: iterable of (backend, suite, archive Path, artifact metadata).
    """
    require(re.fullmatch(r'[0-9a-f]{40}', workflow_head) and run['head_sha'] == workflow_head
            and run['event'] == 'workflow_dispatch' and run['status'] == 'completed'
            and run['conclusion'] == 'success' and run['run_attempt'] == attempt
            and run['path'] == '.github/workflows/arctic-leap-visual-playtesting.yml'
            and run['repository']['full_name'] == run['head_repository']['full_name'] == 'wvsever/IceCrisis',
            'wrong correlated workflow or failed/unsupported capture')
    require(type(run_id) is int and run_id > 0 and run['id'] == run_id
            and type(attempt) is int and attempt > 0,
            'invalid run identity')
    manifests = {}
    artifact_ids = set()
    for backend, suite, archive, artifact in bundles:
        lane = (backend, suite)
        require(lane in LANES and lane not in manifests, 'duplicate or unexpected capture lane')
        require(artifact['workflow_run']['id'] == run['id'] and
                artifact['workflow_run']['head_sha'] == workflow_head and
                artifact['id'] not in artifact_ids, 'wrong artifact run or duplicate ID')
        manifest, originals = read_bundle(Path(archive), artifact, backend, 'comprehensive', suite,
                                          expected_checkout=resolved['gameCommit'], expected_selection=resolved)
        require(manifest['runAttempt'] == attempt and manifest['workflowRun'] == run_id
                and manifest['checkout'] == resolved['gameCommit']
                and manifest['workflowHead'] == workflow_head, 'wrong artifact attempt or checkout')
        require(manifest['transportVerification'].get('catalogueSlice') == 'adult-dev-initial',
                'wrong capture catalogue slice')
        origin = manifest['origin']
        require(origin['stage'] == 'DEV' and origin['selectionCommit'] == resolved['selectionCommit']
                and origin['revision'] == resolved['revision'] and origin['modelSha256'] == resolved['glbSha256'],
                'wrong admitted model identity')
        rows = manifest['cases']
        expected = ENGINE if suite == 'engine' else ANATOMY
        require(len(rows) == len(expected) and {(r['session'], r['caseId']) for r in rows} == expected
                and len(originals) == len(expected) and all(r['actualBackend'] == backend for r in rows),
                'incomplete case inventory or wrong actual backend')
        manifests[lane] = manifest
        artifact_ids.add(artifact['id'])
    require(set(manifests) == LANES, 'missing backend or capture suite')
    return summarize_verified_lanes(resolved, run_id, attempt, workflow_head, manifests)


def summarize_verified_lanes(resolved, run_id, attempt, workflow_head, manifests):
    """Single canonical projection of already verified VPT lanes; not a verification boundary."""
    require(set(manifests) == LANES, 'missing backend or capture suite')
    ordered = [manifests[lane] for lane in sorted(LANES)]
    count = sum(len(m['cases']) for m in ordered)
    require(count == 14, 'wrong original count')
    result = {'schemaVersion': 1, 'resolved': resolved, 'runId': run_id, 'attempt': attempt,
              'workflowHead': workflow_head, 'lanes': ordered, 'verifiedCaseCount': count,
              'backends': ['webgpu', 'webgl2'], 'visualInspection': 'NOT_ATTESTED_BY_TOOL'}
    raw = json.dumps(result, sort_keys=True, separators=(',', ':'), allow_nan=False).encode('utf-8')
    return result, {'manifestSha256': hashlib.sha256(raw).hexdigest(),
                    'verifiedCaseCount': count, 'backends': ['webgpu', 'webgl2']}
