"""Validate the exact original PNG inventory of an isolated PB-10 DEV run."""
import argparse
import hashlib
import json
from pathlib import Path
import struct
import subprocess

PROFILES = ('neutral', 'daylight', 'overcast', 'golden-hour', 'polar-night')
CASES = {f'{p}-dry.png' for p in PROFILES} | {
    'neutral-hidden.png', 'golden-hour-snow-rich.png', 'polar-night-gameplay-exposure.png',
    *(f'daylight-{v}.png' for v in ('no-bounce', 'wet', 'no-direct', 'no-sky',
      'direct-only', 'sky-only', 'bounce-only', 'snow-rich', 'snow-rich-wet'))
}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def verify(directory, head, selection, revision, backend):
    receipts = list(directory.rglob('pb10-node-presentation.json'))
    require(len(receipts) == 1, 'Expected exactly one successful capture receipt')
    path = receipts[0]
    receipt = json.loads(path.read_text())
    require(receipt['head'] == head and receipt['model'] == {
        'stage': 'DEV', 'selectionCommit': selection, 'revision': revision
    }, 'Checkout or stage identity mismatch')
    require(receipt['requested'] == backend == receipt['actual'] and
            receipt['status'] == 'rendered', 'Actual backend or render status mismatch')
    require(not any(receipt[k] for k in ('errors', 'external', 'failedResources')),
            'Capture contains browser, external request or resource errors')
    # Independently bind the receipt to the committed pointer and asset record.
    base = 'games/arctic-leap/development/assets/polar-bear-cub/'
    def read_git(name):
        return json.loads(subprocess.check_output(['git', 'show', selection + ':' + name]))
    pointer = read_git(base + 'manifest.json')
    require(pointer == dict(schemaVersion=1, id='polar-bear-cub', stage='DEV', revision=revision),
            'Selected pointer mismatch')
    stage = read_git(base + 'integration/' + revision + '/stage.json')
    runtime = stage['runtime']
    levels = [d for d in stage['dependencies'] if d['commit'] == runtime['commit']
              and d['path'] == runtime['path'].removesuffix('.glb') + '.levels']
    require(stage['revision'] == revision and stage['stage'] == 'DEV' and len(levels) == 1,
            'Invalid selected stage or levels reference')
    assets = receipt['assets']
    require(len(assets) == 2 and {a['name']: a['sha256'] for a in assets} == {
        'polar-bear-cub.glb': runtime['sha256'], 'polar-bear-cub.levels': levels[0]['sha256']
    }, 'Model or levels response hash mismatch')
    frames = receipt['frames']
    require(len(frames) == len(CASES) and {f['file'] for f in frames} == CASES,
            'Incomplete or duplicate lighting case inventory')
    require({p.name for p in path.parent.glob('*.png')} == CASES, 'Original PNG inventory mismatch')
    for f in frames:
        gameplay_exposure = f['file'] == 'polar-night-gameplay-exposure.png'
        require(f['exposureMode'] == ('gameplay-night' if gameplay_exposure else 'fixed') and
                f['exposure'] == (5.5 if gameplay_exposure else 2.2), 'Unexpected exposure control')
        require(f['stage'] == 'DEV' and f['backend'] == backend and
                f['file'] == f["profile"] + '-' + f["variant"] + '.png',
                'Frame identity mismatch')
        require(f['width'] == 640 and f['height'] == 360 and not f['readback']['patches'],
                'Unexpected review dimensions or legacy regions')
        data = (path.parent / f['file']).read_bytes()
        require(hashlib.sha256(data).hexdigest() == f['pngSha256'],
                'Original PNG hash mismatch: ' + f['file'])
        require(data[:16] == b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR' and
                struct.unpack('>II', data[16:24]) == (640, 360), 'PNG header mismatch')
    indexed = {f['file']: f for f in frames}
    baseline, candidate = indexed['polar-night-dry.png'], indexed['polar-night-gameplay-exposure.png']
    for key in ('camera', 'projection', 'quality', 'pose', 'width', 'height', 'sun',
                'environmentIntensity', 'components', 'bounce', 'wetCoat', 'coat', 'calls', 'triangles'):
        require(baseline[key] == candidate[key], 'Exposure comparison changed ' + key)
    require(baseline['readback']['sha256'] != candidate['readback']['sha256'] and
            baseline['pngSha256'] != candidate['pngSha256'], 'No observed exposure response')
    print(f'Verified {len(frames)} original DEV lighting PNGs for {backend}, {revision}')
    print('Controlled fixture only; not visual acceptance or hardware qualification.')


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('directory', type=Path)
    p.add_argument('head')
    p.add_argument('selection')
    p.add_argument('revision')
    p.add_argument('backend', choices=['webgpu', 'webgl2'])
    a = p.parse_args()
    verify(a.directory, a.head, a.selection, a.revision, a.backend)
