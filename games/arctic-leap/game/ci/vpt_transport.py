"""Consumer validation of the VPT-01A transport index and VPT-01F receipt."""
import hashlib
import json
from pathlib import PurePosixPath


def require(ok, message):
    if not ok:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def verify_transport(files, origin, backend, repository, profile='targeted', suite='engine', case='witness'):
    if 'ci-evidence-index.json' not in files:
        require(profile == 'targeted' and suite == 'engine' and case == 'witness' and
                'ci-build.sha256' not in files, 'missing or partial transport index')
        return {'status': 'historical-index-unavailable'}
    index = json.loads(files['ci-evidence-index.json'])
    expected = dict(schemaVersion=1, type='VPT_CI_TRANSPORT_INDEX',
                    qualification='TRANSPORT_ONLY', repository=repository,
                    head=origin['head'], stage=origin['stage'], revision=origin['revision'],
                    modelSha256=origin['modelSha256'], requestedBackend=backend,
                    runId=origin['producerRun'], runAttempt=origin['producerAttempt'],
                    buildInventorySha256=origin['inventoryDigest'], profile=profile)
    require(all(index.get(k) == v for k, v in expected.items()), 'transport index identity mismatch')
    require(sha(files['ci-build.sha256']) == origin['inventoryDigest'], 'build inventory digest mismatch')
    require(index.get('suite', 'engine' if profile == 'targeted' else None) == suite and
            index.get('case', 'witness' if profile == 'targeted' else None) == case,
            'transport catalogue scope mismatch')
    rows = index['files']
    paths = [r['path'] for r in rows]
    require(len(paths) == len(set(paths)) and set(paths) == set(files) - {'ci-evidence-index.json'},
            'transport file set mismatch')
    for r in rows:
        data = files[r['path']]
        require(r['bytes'] == len(data) and r['sha256'] == sha(data), 'transport file digest mismatch')
    removed = set()
    for r in index['deduplicatedAttachments']:
        p = PurePosixPath(r['path'])
        require(not p.is_absolute() and '..' not in p.parts and '\\' not in str(p) and
                p.as_posix() == r['path'] and p.parent.name == 'attachments' and
                r['path'] not in files and r['path'] not in removed, 'invalid omitted attachment')
        removed.add(r['path'])
        originals = r['identicalOriginals']
        require(originals and len(originals) == len(set(originals)), 'missing original mapping')
        for original in originals:
            op = PurePosixPath(original)
            require(op.is_relative_to(p.parent.parent / 'vpt') and original in files and
                    len(files[original]) == r['bytes'] and sha(files[original]) == r['sha256'],
                    'omitted attachment does not match retained original')
    return {'status': 'verified', 'indexSha256': sha(files['ci-evidence-index.json']),
            'omittedAttachments': len(removed), 'limitations': index['limitations'],
            'profile': profile, 'suite': suite, 'case': case, 'catalogueSlice': index.get('catalogueSlice')}


def verify_provenance(receipt, backend, origin):
    model = receipt['settings']['model']
    sessions = receipt['runtimeAssets']['sessions']
    require(len(sessions) == 1, 'ambiguous runtime response session')
    observed = [f for f in sessions[0]['files'] if f['path'] == 'models/polar-bear-cub.glb']
    require(len(observed) == 1 and observed[0]['sha256'] == origin['modelSha256'],
            'missing or wrong observed GLB response')
    p = receipt.get('provenance')
    if p is None:
        return {'status': 'historical-provenance-unavailable'}
    versions = {1: 'verified-transport-and-backend', 2: 'verified-decoded-instance-and-backend',
                3: 'verified-served-build-decoded-instance-and-backend',
                4: 'verified-served-build-decoded-material-bindings-and-backend',
                5: 'verified-served-build-decoded-fur-pipeline-and-backend',
                6: 'verified-served-build-scene-assets-fur-and-backend',
                7: 'verified-crossbound-scene-asset-provenance'}
    version = p.get('schemaVersion')
    require(version in versions and p.get('status') == versions[version] and
            p['checkout'] == origin['head'] and p['buildInventorySha256'] == receipt['build']['digest'] and
            p['browser'] == receipt['browser'] and p['userAgent'] == receipt['userAgent'],
            'provenance header mismatch')
    require(all(p['model'].get(k) == v for k, v in model.items()) and
            p['model']['observedGlbSha256'] == observed[0]['sha256'], 'provenance model mismatch')
    if version >= 3:
        served = p.get('servedBuild', {})
        rows = served.get('responses', [])
        files = {f['path']: f for f in receipt['build']['files']}
        require(served.get('schemaVersion') == 1 and served.get('status') == 'verified-before-delivery' and
                served.get('buildInventorySha256') == receipt['build']['digest'] and
                served.get('responseCount') == len(rows) and 0 < len(rows) <= 512 and
                served.get('responseLedgerSha256') == sha(json.dumps(rows, separators=(',', ':'), ensure_ascii=False).encode()),
                'served response ledger mismatch')
        for row in rows:
            file = files.get(row['path'], {})
            require(row['status'] == 200 and row['bytes'] == file.get('bytes') and row['sha256'] == file.get('sha256'),
                    'served resource differs from build')
        require(sum(r['type'] == 'document' for r in rows) == 1 and
                any(r['type'] == 'document' and r['path'] == 'index.html' for r in rows) and
                any(r['type'] == 'script' and r['path'].endswith(('.js', '.mjs')) for r in rows) and
                any(r['type'] == 'stylesheet' and r['path'].endswith('.css') for r in rows), 'incomplete served resource ledger')
    frames = {f['id']: f for f in p['frames']}
    require(len(frames) == len(p['frames']) == len(receipt['captures']) and
            set(frames) == {c['id'] for c in receipt['captures']}, 'provenance case set mismatch')
    for c in receipt['captures']:
        f = frames[c['id']]
        require(f['tick'] == c['tick'] and f['pngSha256'] == c['sha256'] and
                f['requestedBackend'] == f['actualBackend'] == f['context'] == backend and
                f['quality'] == receipt['settings']['quality'] and
                f['startup'] == c['frame']['graphics']['startup'], 'provenance frame mismatch')
        if version >= 2:
            witness = f.get('bearInstance')
            require(isinstance(witness, dict) and witness == c['frame'].get('bearProvenance') and
                    witness.get('tick') == c['tick'] and
                    witness.get('instance', {}).get('source', {}).get('glbSha256') == observed[0]['sha256'],
                    'decoded bear witness mismatch')
            if version >= 4:
                instance = witness['instance']
                require(instance.get('schemaVersion') == (3 if version >= 5 else 2) and f.get('materialVariantIdentity') == 'authorized-source-or-presentation-variant' and
                        f.get('textureVariantIdentity') == 'decoded-source-pixel-digests-and-live-slot-identity', 'material provenance mismatch')
                if version >= 5:
                    require(f.get('furPipelineIdentity') == 'procedural-volume-digest-and-registered-shader-configuration', 'fur pipeline provenance mismatch')
                if version >= 6:
                    require(f.get('sceneAssetIdentity') == 'decoded-attached-source-geometry-and-backend-readiness', 'scene asset provenance mismatch')
                    assets = witness.get('sceneAssets', [])
                    loaded = {row['path']: row['sha256'] for row in sessions[0]['files']}
                    require(len(assets) > 1 and assets[0].get('id') == 'polar-bear-cub' and
                            sum(a.get('id') == 'polar-bear-cub' for a in assets) == 1 and
                            all(a.get('index') == i and isinstance(a.get('meshes'), int) and a['meshes'] > 0 and
                                a.get('glbSha256') == loaded.get('models/' + a['id'] + '.glb') and
                                a.get('levelsSha256') == loaded.get('models/' + a['id'] + '.levels') and
                                a.get('glbSha256') and a.get('levelsSha256') for i, a in enumerate(assets)), 'scene asset witness mismatch')
                    ready = witness.get('readiness', {})
                    require(ready.get('backend') == backend, 'backend readiness mismatch')
                    if backend == 'webgpu':
                        require(ready.get('stage') == 'presented' and ready.get('completedFrames', 0) > 0 and
                                ready['completedFrames'] == c['frame']['graphics'].get('nodePresentedFrames'), 'native readiness mismatch')
                    else:
                        textures, programs = ready.get('texturePreparation') or {}, ready.get('programs') or {}
                        require(textures.get('interrupted') is False and textures.get('distinctTextures', 0) > 0 and
                                textures['distinctTextures'] == textures.get('initialized') and programs.get('count', 0) > 0 and
                                programs['count'] == programs.get('ready'), 'legacy readiness mismatch')
    if version == 7:
        # New receipts must cross-bind all three resource ledgers and the
        # exact ordered scene roster. Historical evidence retains its scope.
        def canonical(rows):
            return [dict(path=row['path'], bytes=row['bytes'], sha256=row['sha256'])
                    for row in sorted(rows, key=lambda row: row['path'])]
        def digest(value):
            return sha(json.dumps(value, separators=(',', ':'), ensure_ascii=False).encode())
        build_rows = canonical(receipt['build']['files'])
        require(len({row['path'] for row in build_rows}) == len(build_rows) and
                digest(build_rows) == receipt['build']['digest'], 'static inventory digest mismatch')
        runtime_rows = canonical(sessions[0]['files'])
        require(len({row['path'] for row in runtime_rows}) == len(runtime_rows) and
                digest(runtime_rows) == sessions[0]['digest'] == p.get('runtimeAssetInventorySha256') ==
                receipt['assets']['digest'] and len(runtime_rows) == receipt['assets']['count'] == sessions[0]['count'] and
                runtime_rows == canonical(receipt['assets']['files']), 'runtime inventory digest mismatch')
        served_models = canonical(row for row in p['servedBuild']['responses']
                                  if row['path'].startswith('models/') and row['path'].endswith(('.glb', '.levels')))
        require(served_models == runtime_rows, 'served and runtime asset ledgers disagree')
        if model['stage'] != 'legacy-approved':
            packaged = {row['path']: row['sha256'] for row in build_rows
                        if row['path'].startswith('models/') and row['path'].endswith(('.glb', '.levels'))}
            require(receipt['stageManifest']['assets'] == packaged, 'stage inventory mismatch')
        plan = p.get('scenePlan', {})
        ids = plan.get('ids', [])
        require(len(ids) > 1 and plan.get('sha256') == digest(ids) and
                all([a['id'] for a in f['bearInstance']['sceneAssets']] == ids for f in p['frames']),
                'scene roster mismatch')
    return p
