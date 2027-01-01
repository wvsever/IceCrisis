import copy
import json
import unittest
from vpt_transport import sha, verify_transport, verify_provenance, verify_rig_extension


class TransportTests(unittest.TestCase):
    def setUp(self):
        self.files = {'ci-build.sha256': b'inventory', 'case/vpt/first.png': b'original'}
        self.origin = dict(head='a'*40, stage='legacy', revision='b'*64, modelSha256='b'*64,
                           producerRun='123', producerAttempt='1', inventoryDigest=sha(b'inventory'))
        self.index = dict(schemaVersion=1, type='VPT_CI_TRANSPORT_INDEX', qualification='TRANSPORT_ONLY',
                          repository='owner/repo', head=self.origin['head'], stage='legacy',
                          revision=self.origin['revision'], modelSha256=self.origin['modelSha256'],
                          requestedBackend='webgpu', runId='123', runAttempt='1',
                          buildInventorySha256=self.origin['inventoryDigest'], profile='targeted',
                          files=[dict(path=k, bytes=len(v), sha256=sha(v)) for k,v in self.files.items()],
                          deduplicatedAttachments=[dict(path='case/attachments/copy.png', bytes=8,
                                                        sha256=sha(b'original'), identicalOriginals=['case/vpt/first.png'])],
                          limitations=[])

    def verify(self):
        self.files['ci-evidence-index.json'] = json.dumps(self.index).encode()
        return verify_transport(self.files, self.origin, 'webgpu', 'owner/repo')

    def test_valid(self):
        self.assertEqual(self.verify()['omittedAttachments'], 1)

    def test_wrong_backend(self):
        self.index['requestedBackend'] = 'webgl2'
        with self.assertRaises(ValueError):
            self.verify()

    def test_modified_bytes(self):
        self.files['case/vpt/first.png'] = b'changed!'
        with self.assertRaises(ValueError):
            self.verify()

    def test_unlisted_file(self):
        self.files['unexpected.png'] = b'extra'
        with self.assertRaises(ValueError):
            self.verify()

    def test_invalid_mapping(self):
        self.index['deduplicatedAttachments'][0]['identicalOriginals'] = ['ci-build.sha256']
        with self.assertRaises(ValueError):
            self.verify()

    def test_comprehensive_scope_binding(self):
        self.index.update(profile='comprehensive', suite='anatomy', case='slice',
                          catalogueSlice='orchestration-qualification')
        self.files['ci-evidence-index.json'] = json.dumps(self.index).encode()
        with self.assertRaises(ValueError):
            verify_transport(self.files, self.origin, 'webgpu', 'owner/repo')
        result = verify_transport(self.files, self.origin, 'webgpu', 'owner/repo',
                                  'comprehensive', 'anatomy', 'slice')
        self.assertEqual(result['catalogueSlice'], 'orchestration-qualification')
        with self.assertRaises(ValueError):
            verify_transport(self.files, self.origin, 'webgpu', 'owner/repo',
                             'comprehensive', 'engine', 'witness')

    def test_comprehensive_cannot_use_historical_fallback(self):
        self.files.pop('ci-build.sha256')
        with self.assertRaises(ValueError):
            verify_transport(self.files, self.origin, 'webgpu', 'owner/repo',
                             'comprehensive', 'engine', 'witness')

    def test_partial_index(self):
        with self.assertRaises(ValueError):
            verify_transport(self.files, self.origin, 'webgpu', 'owner/repo')

    def test_legacy_index_unavailable(self):
        self.files.pop('ci-build.sha256')
        self.assertEqual(verify_transport(self.files, self.origin, 'webgpu', 'owner/repo')['status'],
                         'historical-index-unavailable')


class ProvenanceTests(unittest.TestCase):
    def setUp(self):
        self.origin = dict(head='a'*40, modelSha256='b'*64)
        model = dict(sha256='b'*64, stage='legacy-approved', revision='b'*64)
        startup = {'requested': 'webgpu', 'selected': 'webgpu'}
        frame = dict(id='test', tick=0, pngSha256='c'*64, requestedBackend='webgpu',
                     actualBackend='webgpu', context='webgpu', quality='low', startup=startup)
        self.receipt = dict(settings=dict(model=model, quality='low'), browser='browser', userAgent='agent',
                            build={'digest': 'd'*64}, runtimeAssets={'sessions': [{'files': [
                                {'path': 'models/polar-bear-cub.glb', 'sha256': 'b'*64}]}]},
                            captures=[dict(id='test', tick=0, sha256='c'*64,
                                           frame={'graphics': {'startup': startup}})],
                            provenance=dict(schemaVersion=1, status='verified-transport-and-backend',
                                            checkout='a'*40, buildInventorySha256='d'*64, browser='browser',
                                            userAgent='agent', model=dict(model, observedGlbSha256='b'*64),
                                            frames=[frame]))

    def verify(self):
        return verify_provenance(self.receipt, 'webgpu', self.origin)

    def test_valid(self):
        self.assertEqual(self.verify()['status'], 'verified-transport-and-backend')

    def test_wrong_observed_model(self):
        self.receipt['runtimeAssets']['sessions'][0]['files'][0]['sha256'] = 'e'*64
        with self.assertRaises(ValueError):
            self.verify()

    def test_wrong_backend(self):
        self.receipt['provenance']['frames'][0]['actualBackend'] = 'webgl2'
        with self.assertRaises(ValueError):
            self.verify()

    def test_wrong_png_digest(self):
        self.receipt['provenance']['frames'][0]['pngSha256'] = 'e'*64
        with self.assertRaises(ValueError):
            self.verify()

    def test_missing_provenance(self):
        self.receipt.pop('provenance')
        self.assertEqual(self.verify()['status'], 'historical-provenance-unavailable')

    def test_decoded_schema_2(self):
        p = self.receipt['provenance']
        p.update(schemaVersion=2, status='verified-decoded-instance-and-backend')
        witness = dict(tick=0, instance=dict(source=dict(glbSha256='b'*64)))
        p['frames'][0]['bearInstance'] = witness
        self.receipt['captures'][0]['frame']['bearProvenance'] = copy.deepcopy(witness)
        self.assertEqual(self.verify()['schemaVersion'], 2)
        witness['tick'] = 1
        with self.assertRaises(ValueError):
            self.verify()

    def test_served_schema_3(self):
        p = self.receipt['provenance']
        p.update(schemaVersion=3, status='verified-served-build-decoded-instance-and-backend')
        witness = dict(tick=0, instance=dict(source=dict(glbSha256='b'*64)))
        p['frames'][0]['bearInstance'] = witness
        self.receipt['captures'][0]['frame']['bearProvenance'] = copy.deepcopy(witness)
        rows = [dict(path=path, type=kind, status=200, bytes=42, sha256='e'*64)
                for path, kind in [('index.html', 'document'), ('assets/main.js', 'script'), ('assets/main.css', 'stylesheet')]]
        self.receipt['build']['files'] = [{k: row[k] for k in ('path', 'bytes', 'sha256')} for row in rows]
        p['servedBuild'] = dict(schemaVersion=1, status='verified-before-delivery', buildInventorySha256='d'*64,
                                responseCount=len(rows), responses=rows,
                                responseLedgerSha256=sha(json.dumps(rows, separators=(',', ':')).encode()))
        self.assertEqual(self.verify()['schemaVersion'], 3)
        rows[1]['sha256'] = 'f'*64
        with self.assertRaises(ValueError):
            self.verify()

    def test_material_schema_4(self):
        p = self.receipt['provenance']
        p.update(schemaVersion=4, status='verified-served-build-decoded-material-bindings-and-backend')
        witness = dict(tick=0, instance=dict(schemaVersion=2, source=dict(glbSha256='b'*64)))
        p['frames'][0].update(bearInstance=witness,
                             materialVariantIdentity='authorized-source-or-presentation-variant',
                             textureVariantIdentity='decoded-source-pixel-digests-and-live-slot-identity')
        self.receipt['captures'][0]['frame']['bearProvenance'] = copy.deepcopy(witness)
        rows = [dict(path=path, type=kind, status=200, bytes=42, sha256='e'*64)
                for path, kind in [('index.html', 'document'), ('assets/main.js', 'script'), ('assets/main.css', 'stylesheet')]]
        self.receipt['build']['files'] = [{k: row[k] for k in ('path', 'bytes', 'sha256')} for row in rows]
        p['servedBuild'] = dict(schemaVersion=1, status='verified-before-delivery', buildInventorySha256='d'*64,
                                responseCount=len(rows), responses=rows,
                                responseLedgerSha256=sha(json.dumps(rows, separators=(',', ':')).encode()))
        self.assertEqual(self.verify()['schemaVersion'], 4)
        p['frames'][0]['textureVariantIdentity'] = 'unverified'
        with self.assertRaises(ValueError):
            self.verify()

    def test_fur_schema_5(self):
        p = self.receipt['provenance']
        p.update(schemaVersion=5, status='verified-served-build-decoded-fur-pipeline-and-backend')
        witness = dict(tick=0, instance=dict(schemaVersion=3, source=dict(glbSha256='b'*64)))
        p['frames'][0].update(bearInstance=witness,
                             materialVariantIdentity='authorized-source-or-presentation-variant',
                             textureVariantIdentity='decoded-source-pixel-digests-and-live-slot-identity',
                             furPipelineIdentity='procedural-volume-digest-and-registered-shader-configuration')
        self.receipt['captures'][0]['frame']['bearProvenance'] = copy.deepcopy(witness)
        rows = [dict(path=path, type=kind, status=200, bytes=42, sha256='e'*64)
                for path, kind in [('index.html', 'document'), ('assets/main.js', 'script'), ('assets/main.css', 'stylesheet')]]
        self.receipt['build']['files'] = [{k: row[k] for k in ('path', 'bytes', 'sha256')} for row in rows]
        p['servedBuild'] = dict(schemaVersion=1, status='verified-before-delivery', buildInventorySha256='d'*64,
                                responseCount=len(rows), responses=rows,
                                responseLedgerSha256=sha(json.dumps(rows, separators=(',', ':')).encode()))
        self.assertEqual(self.verify()['schemaVersion'], 5)
        p['frames'][0]['furPipelineIdentity'] = 'unverified'
        with self.assertRaises(ValueError):
            self.verify()

    def test_scene_asset_schema_6(self):
        p = self.receipt['provenance']
        p.update(schemaVersion=6, status='verified-served-build-scene-assets-fur-and-backend')
        files = self.receipt['runtimeAssets']['sessions'][0]['files']
        files.extend(dict(path='models/' + path, sha256='b'*64) for path in
                     ['polar-bear-cub.levels', 'ice-floe-a.glb', 'ice-floe-a.levels'])
        assets = [dict(index=i, id=id, meshes=1, glbSha256='b'*64, levelsSha256='b'*64)
                  for i, id in enumerate(['polar-bear-cub', 'ice-floe-a'])]
        witness = dict(tick=0, instance=dict(schemaVersion=3, source=dict(glbSha256='b'*64)),
                       sceneAssets=assets, readiness=dict(backend='webgpu', stage='presented', completedFrames=1))
        p['frames'][0].update(bearInstance=witness,
                             materialVariantIdentity='authorized-source-or-presentation-variant',
                             textureVariantIdentity='decoded-source-pixel-digests-and-live-slot-identity',
                             furPipelineIdentity='procedural-volume-digest-and-registered-shader-configuration',
                             sceneAssetIdentity='decoded-attached-source-geometry-and-backend-readiness')
        frame = self.receipt['captures'][0]['frame']
        frame['bearProvenance'] = copy.deepcopy(witness)
        frame['graphics']['nodePresentedFrames'] = 1
        rows = [dict(path=path, type=kind, status=200, bytes=42, sha256='e'*64)
                for path, kind in [('index.html', 'document'), ('assets/main.js', 'script'), ('assets/main.css', 'stylesheet')]]
        self.receipt['build']['files'] = [{k: row[k] for k in ('path', 'bytes', 'sha256')} for row in rows]
        p['servedBuild'] = dict(schemaVersion=1, status='verified-before-delivery', buildInventorySha256='d'*64,
                                responseCount=len(rows), responses=rows,
                                responseLedgerSha256=sha(json.dumps(rows, separators=(',', ':')).encode()))
        self.assertEqual(self.verify()['schemaVersion'], 6)
        witness['sceneAssets'][1]['glbSha256'] = 'f'*64
        frame['bearProvenance'] = copy.deepcopy(witness)
        with self.assertRaisesRegex(ValueError, 'scene asset witness'):
            self.verify()
        witness['sceneAssets'][1]['glbSha256'] = 'b'*64
        witness['readiness']['completedFrames'] = 0
        frame['bearProvenance'] = copy.deepcopy(witness)
        with self.assertRaisesRegex(ValueError, 'native readiness'):
            self.verify()

    def test_crossbound_schema_7(self):
        p = self.receipt['provenance']
        p.update(schemaVersion=7, status='verified-crossbound-scene-asset-provenance')
        def digest(value):
            return sha(json.dumps(value, separators=(',', ':'), ensure_ascii=False).encode())
        models = [dict(path='models/' + id + '.' + ext, bytes=42, sha256='b'*64)
                  for id in ['ice-floe-a', 'polar-bear-cub'] for ext in ['glb', 'levels']]
        ids = ['polar-bear-cub', 'ice-floe-a']
        assets = [dict(index=i, id=id, meshes=1, glbSha256='b'*64, levelsSha256='b'*64)
                  for i, id in enumerate(ids)]
        witness = dict(tick=0, instance=dict(schemaVersion=3, source=dict(glbSha256='b'*64)),
                       sceneAssets=assets, readiness=dict(backend='webgpu', stage='presented', completedFrames=1))
        p['frames'][0].update(bearInstance=witness,
                             materialVariantIdentity='authorized-source-or-presentation-variant',
                             textureVariantIdentity='decoded-source-pixel-digests-and-live-slot-identity',
                             furPipelineIdentity='procedural-volume-digest-and-registered-shader-configuration',
                             sceneAssetIdentity='decoded-attached-source-geometry-and-backend-readiness')
        frame = self.receipt['captures'][0]['frame']
        frame['bearProvenance'] = copy.deepcopy(witness)
        frame['graphics']['nodePresentedFrames'] = 1
        rows = [dict(path=path, type=kind, status=200, bytes=42, sha256='e'*64)
                for path, kind in [('index.html', 'document'), ('assets/main.js', 'script'), ('assets/main.css', 'stylesheet')]]
        rows.extend(dict(path=f['path'], type='fetch', status=200, bytes=f['bytes'], sha256=f['sha256']) for f in models)
        rows.sort(key=lambda f: f['path'])
        build_files = [{k: row[k] for k in ('path', 'bytes', 'sha256')} for row in rows]
        build_digest, runtime_digest = digest(build_files), digest(models)
        self.receipt['build'].update(files=build_files, digest=build_digest)
        self.receipt['assets'] = dict(files=copy.deepcopy(models), count=len(models), digest=runtime_digest)
        self.receipt['runtimeAssets']['sessions'][0].update(files=models, count=len(models), digest=runtime_digest)
        p.update(buildInventorySha256=build_digest, runtimeAssetInventorySha256=runtime_digest,
                 scenePlan=dict(ids=ids, sha256=digest(ids)))
        p['servedBuild'] = dict(schemaVersion=1, status='verified-before-delivery', buildInventorySha256=build_digest,
                                responseCount=len(rows), responses=rows, responseLedgerSha256=digest(rows))
        self.assertEqual(self.verify()['schemaVersion'], 7)
        # A current staged build includes the full backdrop inventory even
        # when only some of those files are requested in this capture.
        original = copy.deepcopy(self.receipt)
        backdrop_files = [dict(path='backdrops/' + path, bytes=42, sha256='c'*64) for path in
                          ['fjord-daylight.webp', 'fjord-overcast.webp', 'fjord-golden-hour.webp',
                           'fjord-aurora.webp', 'fjord-land.png']]
        packaged = models + backdrop_files
        build_files = sorted(build_files + backdrop_files, key=lambda row: row['path'])
        build_digest = digest(build_files)
        self.receipt['build'].update(files=build_files, digest=build_digest)
        self.receipt['settings']['model']['stage'] = p['model']['stage'] = 'DEV'
        p['buildInventorySha256'] = p['servedBuild']['buildInventorySha256'] = build_digest
        self.receipt['stageManifest'] = dict(assets={row['path']: row['sha256'] for row in packaged})
        self.assertEqual(self.verify()['schemaVersion'], 7)
        self.receipt['stageManifest']['assets'].pop('backdrops/fjord-land.png')
        with self.assertRaisesRegex(ValueError, 'stage inventory'):
            self.verify()
        self.receipt = original
        p = self.receipt['provenance']
        p['scenePlan']['ids'] = ['polar-bear-cub', 'arctic-fish']
        p['scenePlan']['sha256'] = digest(p['scenePlan']['ids'])
        with self.assertRaisesRegex(ValueError, 'scene roster'):
            self.verify()
        p['scenePlan'] = dict(ids=ids, sha256=digest(ids))
        self.receipt['assets']['digest'] = 'f'*64
        with self.assertRaisesRegex(ValueError, 'runtime inventory'):
            self.verify()


class RigExtensionTests(unittest.TestCase):
    def setUp(self):
        names = ['idle', 'walk', 'run', 'crouch', 'launch', 'airborne', 'land', 'catch', 'swim', 'climb']
        rig = dict(schemaVersion=1, skeletons=[dict(index=0, bones=[dict(name='root', parent=-1)])],
                   meshBindings=[dict(index=0, skeleton=0)], shellSkeleton=0,
                   clips=[dict(name=name, duration=1, tracks=1, targets=1, keys=2) for name in names])
        self.frame = dict(bearProvenance=dict(instance=dict(rig=rig, meshes=[{}], animationClips=names)),
                          animation=dict(schema=1, tick=0, clips=[dict(name=name, duration=1, time=0,
                                          weight=int(i == 0)) for i, name in enumerate(names)]))
        self.projection = dict(schemaVersion=1, status='decoded-rig-and-presented-clips-matched',
                               skeletonCount=1, skinnedMeshCount=1, clipCount=len(names))
    def test_valid(self):
        verify_rig_extension(self.frame, self.projection, 0, 'coat')
    def test_missing_projection(self):
        with self.assertRaisesRegex(ValueError, 'projection mismatch'):
            verify_rig_extension(self.frame, None, 0, 'coat')
    def test_wrong_mixer(self):
        self.frame['animation']['clips'][0]['weight'] = 0
        with self.assertRaisesRegex(ValueError, 'mixer mismatch'):
            verify_rig_extension(self.frame, self.projection, 0, 'coat')
    def test_wrong_shell(self):
        self.frame['bearProvenance']['instance']['rig']['shellSkeleton'] = 9
        with self.assertRaisesRegex(ValueError, 'coat binding'):
            verify_rig_extension(self.frame, self.projection, 0, 'coat')
    def engine_coat(self, **coat):
        self.frame['bearProvenance'].update(wears='engine', coat=dict(dict(shellLayers=0, locks=51200), **coat))
        self.frame['bearProvenance']['instance'].update(shell=None)
        self.frame['bearProvenance']['instance']['rig']['shellSkeleton'] = None
    def test_engine_coat(self):
        self.engine_coat()
        verify_rig_extension(self.frame, self.projection, 0, 'coat')
    def test_engine_coat_that_is_not_drawn(self):
        self.engine_coat(locks=0)
        with self.assertRaisesRegex(ValueError, 'engine coat'):
            verify_rig_extension(self.frame, self.projection, 0, 'coat')
    def test_engine_coat_with_a_shell_binding(self):
        self.engine_coat()
        self.frame['bearProvenance']['instance']['rig']['shellSkeleton'] = 0
        with self.assertRaisesRegex(ValueError, 'coat binding'):
            verify_rig_extension(self.frame, self.projection, 0, 'coat')
    def test_missing_shell_without_engine_coat(self):
        self.frame['bearProvenance']['instance']['rig']['shellSkeleton'] = None
        with self.assertRaisesRegex(ValueError, 'coat binding'):
            verify_rig_extension(self.frame, self.projection, 0, 'coat')
