"""AR-04: inspect controlled PB-10 DEV lighting originals after FR2 verification.

Requires Pillow; use fr2_lighting_evidence.py and authenticate the archive first.
This is a display-code diagnostic, not a physical light decomposition.
"""
import argparse
import hashlib
import io
import json
from pathlib import Path

from PIL import Image


CASES = {
    'neutral-dry': ('neutral', 'dry', True, True, True, False),
    'daylight-dry': ('daylight', 'dry', True, True, True, False),
    'daylight-no-direct': ('daylight', 'no-direct', False, True, True, False),
    'daylight-direct-only': ('daylight', 'direct-only', True, False, False, False),
    'daylight-sky-only': ('daylight', 'sky-only', False, True, False, False),
    'daylight-bounce-only': ('daylight', 'bounce-only', False, False, True, False),
    'daylight-wet': ('daylight', 'wet', True, True, True, True),
    'overcast-dry': ('overcast', 'dry', True, True, True, False),
    'golden-hour-dry': ('golden-hour', 'dry', True, True, True, False),
    'polar-night-dry': ('polar-night', 'dry', True, True, True, False),
}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def inspect(receipt, read, regions):
    require(receipt['status'] == 'rendered' and receipt['model']['stage'] == 'DEV'
            and receipt['requested'] == receipt['actual'] in ('webgpu', 'webgl2')
            and not any(receipt[k] for k in ('errors', 'external', 'failedResources')),
            'Unqualified fixture receipt')
    require(isinstance(regions, dict) and 0 < len(regions) <= 16, 'Invalid regions')
    frames = {f['file']: f for f in receipt['frames']}
    require(len(frames) == len(receipt['frames']), 'Duplicate frame')
    base = frames['daylight-dry.png']
    patches, metrics = {}, {}
    for case, (profile, variant, direct, sky, bounce, wet) in CASES.items():
        name = case + '.png'
        f = frames[name]
        require(f['profile'] == profile and f['variant'] == variant
                and f['components'] == dict(direct=direct, sky=sky, bounce=bounce)
                and f['wetCoat'] is wet and f['stage'] == 'DEV'
                and f['backend'] == receipt['actual'], 'Unexpected case: ' + name)
        require(all(f[k] == base[k] for k in ('camera', 'projection', 'pose', 'quality',
                    'exposure', 'width', 'height', 'coat', 'calls', 'triangles'))
                and (f['width'], f['height']) == (640, 360), 'Unmatched fixture: ' + name)
        if profile == 'daylight':
            require(all(f['sun'][k] == base['sun'][k] for k in ('color', 'direction'))
                    and f['sun']['intensity'] == (base['sun']['intensity'] if direct else 0)
                    and f['environmentIntensity'] == (base['environmentIntensity'] if sky else 0)
                    and f['bounce']['strength'] == (base['bounce']['strength'] if bounce else 0)
                    and f['bounce']['snowCoverage'] == base['bounce']['snowCoverage']
                    and (not bounce or f['bounce']['ground'] == base['bounce']['ground']),
                    'Unexpected daylight component inputs: ' + name)
        data = read(name)
        require(hashlib.sha256(data).hexdigest() == f['pngSha256'], 'PNG hash mismatch: ' + name)
        with Image.open(io.BytesIO(data)) as im:
            require(im.format == 'PNG' and im.size == (640, 360), 'Unexpected PNG format')
            im.load()
            image = im.convert('RGBA')
        patches[case], metrics[case] = {}, {}
        for label, rect in regions.items():
            require(isinstance(label, str) and label and isinstance(rect, list)
                    and len(rect) == 4 and all(type(n) is int for n in rect),
                    'Invalid region')
            x0,y0,x1,y1 = rect
            require(0 <= x0 < x1 <= 640 and 0 <= y0 < y1 <= 360, 'Out-of-bounds region')
            pixels = list(image.crop(tuple(rect)).getdata())
            require(all(p[3] == 255 for p in pixels), 'Nonopaque region')
            codes = sorted(.2126*r + .7152*g + .0722*b for r,g,b,_ in pixels)
            count = len(codes)
            patches[case][label] = pixels
            metrics[case][label] = dict(count=count, mean=sum(codes)/count,
                p90MinusP10=codes[int(.9*(count-1))]-codes[int(.1*(count-1))])
    comparisons = {}
    for case in ('daylight-no-direct', 'daylight-wet'):
        comparisons[case] = {}
        for label in regions:
            a,b = patches['daylight-dry'][label], patches[case][label]
            comparisons[case][label] = dict(changedPixels=sum(x != y for x,y in zip(a,b)),
                count=len(a), deltaMean=metrics[case][label]['mean']-metrics['daylight-dry'][label]['mean'])
    return dict(head=receipt['head'], model=receipt['model'], backend=receipt['actual'],
                regions=regions, metrics=metrics, comparisons=comparisons,
                visualInspection='NOT_ATTESTED', limitations=[
                    'Manual rectangles, not segmentation; verify every original.',
                    'Display codes after film/exposure are not additive light energy or scene-linear radiance.',
                    'No shader revision comparison, physical GPU timing or artistic acceptance.'])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('receipt', type=Path)
    parser.add_argument('regions', type=Path)
    args = parser.parse_args()
    report = inspect(json.loads(args.receipt.read_text()),
        lambda name: (args.receipt.parent / name).read_bytes(),
        json.loads(args.regions.read_text()))
    print(json.dumps(report, indent=2, allow_nan=False))


if __name__ == '__main__':
    main()
