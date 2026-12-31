"""AR-04 read-only paired regional diagnostics; use after VPT provenance validation.
Display-code changes are not physical radiance, segmentation or artistic acceptance.
"""
import argparse
import json
from pathlib import Path

from fr2_lighting_regions import measure


def compare(before, after, before_png, after_png, case_id, regions, pairs):
    def require(ok, message):
        if not ok:
            raise ValueError(message)

    # Require the original shader-only comparison, never two different models.
    require(before['checkout'] != after['checkout'], 'Distinct shader checkouts required')
    require(before['settings'] == after['settings'], 'Capture settings differ')
    settings = before['settings']
    require(settings['model']['stage'] == 'DEV' and settings['backend'] == 'webgpu',
            'Explicit adult DEV native WebGPU pair required')
    require(settings['viewport'] == {'width': 1920, 'height': 1080} and settings['dpr'] == 1,
            'Full-review viewport required')
    for key in ('courseSha256', 'tapeSha256', 'browser', 'userAgent', 'host'):
        require(key in before and key in after and before[key] == after[key],
                'Capture identity differs: ' + key)
    require(before['runtimeAssets']['status'] == after['runtimeAssets']['status'] ==
            'response-bytes-matched', 'Runtime asset bytes not verified')
    def inventory(receipt):
        files = receipt['runtimeAssets']['sessions'][0]['files']
        by_path = {f['path']: (f['bytes'], f['sha256']) for f in files}
        require(len(by_path) == len(files) and 'models/polar-bear-cub.glb' in by_path
                and 'models/polar-bear-cub.levels' in by_path, 'Invalid asset inventory')
        require(by_path['models/polar-bear-cub.glb'][1] == settings['model']['sha256'],
                'Observed model differs')
        return by_path
    require(inventory(before) == inventory(after), 'Loaded asset bytes differ')
    def capture(receipt):
        cases = [c for c in receipt['captures'] if c['id'] == case_id]
        require(len(cases) == 1, 'Expected one captured case')
        return cases[0]
    a, b = capture(before), capture(after)
    for key in ('tick', 'hud', 'stateSha256'):
        require(a[key] == b[key], 'Case identity differs: ' + key)
    for key in ('camera', 'desiredCamera', 'aim'):
        require(key in a['frame'] and key in b['frame'] and a['frame'][key] == b['frame'][key],
                'Presentation identity differs: ' + key)
    for c in (a, b):
        require(c['frame']['graphics']['backend'] == c['frame']['context'] == 'webgpu',
                'Native WebGPU not observed')
    left = measure(before, case_id, before_png, regions, pairs)
    right = measure(after, case_id, after_png, regions, pairs)
    results = {}
    for name in regions:
        x, y = left['regions'][name], right['regions'][name]
        results[name] = dict(before=x, after=y,
            deltaRgbMean=[v-u for u,v in zip(x['rgbMean'], y['rgbMean'])],
            deltaLumaMean=y['lumaMean']-x['lumaMean'],
            deltaLumaP90=y['lumaP90']-x['lumaP90'],
            deltaChannel255Fraction=(y['channel255']-x['channel255'])/x['count'])
    return dict(status='matched-regional-diagnostics', before=left, after=right,
        regions=results, visualInspection='NOT_ATTESTED',
        limitations=['Requires independently authenticated VPT artifacts and matched provenance first.',
                     'Does not verify that only shader code changed; inspect exact Git diff.',
                     'Manual identical rectangles require visual confirmation in both frames.',
                     'Display-code statistics are not HDR clipping, energy conservation or GPU timing.'])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('before_receipt', 'after_receipt', 'before_png', 'after_png', 'case_id', 'regions'):
        parser.add_argument(name)
    args = parser.parse_args()
    def read_json(path):
        return json.loads(Path(path).read_text())
    spec = read_json(args.regions)
    result = compare(read_json(args.before_receipt), read_json(args.after_receipt),
                     Path(args.before_png).read_bytes(), Path(args.after_png).read_bytes(),
                     args.case_id, spec['regions'], spec.get('pairs', []))
    print(json.dumps(result, indent=2, allow_nan=False))


if __name__ == '__main__':
    main()
