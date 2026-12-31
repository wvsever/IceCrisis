"""Offline regional display-code diagnostics for an original VPT PNG.

Requires Pillow. Upstream VPT provenance and matched-frame validation remain
mandatory; this tool checks the selected image, not the authenticity of receipts.
Rectangles are manually reviewed, half-open pixel bounds, not subject masks.
"""
import argparse
import hashlib
import io
import json
from pathlib import Path

from PIL import Image


def measure(receipt, case_id, png, regions, pairs):
    matches = [c for c in receipt['captures'] if c['id'] == case_id]
    if receipt['status'] != 'captured' or len(matches) != 1:
        raise ValueError('Expected exactly one captured case')
    c = matches[0]
    digest = hashlib.sha256(png).hexdigest()
    if len(png) != c['bytes'] or digest != c['sha256']:
        raise ValueError('Original PNG byte identity mismatch')
    if not isinstance(regions, dict) or not regions or len(regions) > 32:
        raise ValueError('Expected 1–32 named regions')
    settings = receipt['settings']
    with Image.open(io.BytesIO(png)) as image:
        if image.format != 'PNG' or image.size != (c['width'], c['height']):
            raise ValueError('Original PNG format or dimensions mismatch')
        if image.size != (settings['viewport']['width'], settings['viewport']['height']):
            raise ValueError('Viewport mismatch')
        image.load()
        rgba = image.convert('RGBA')
    results = {}
    for name, rect in regions.items():
        if (not isinstance(name, str) or not name or not isinstance(rect, list)
                or len(rect) != 4 or any(type(n) is not int for n in rect)):
            raise ValueError('Invalid named region')
        x0, y0, x1, y1 = rect
        if not (0 <= x0 < x1 <= rgba.width and 0 <= y0 < y1 <= rgba.height):
            raise ValueError('Region outside original: ' + name)
        pixels = list(rgba.crop(tuple(rect)).getdata())
        if any(a != 255 for _, _, _, a in pixels):
            raise ValueError('Non-opaque region: ' + name)
        count = len(pixels)
        codes = sorted(0.2126*r + 0.7152*g + 0.0722*b for r, g, b, _ in pixels)
        results[name] = dict(rect=rect, count=count,
            rgbMean=[sum(p[i] for p in pixels)/count for i in range(3)],
            lumaMean=sum(codes)/count, lumaP10=codes[int(.1*(count-1))],
            lumaP90=codes[int(.9*(count-1))],
            channel255=sum(max(p[:3]) == 255 for p in pixels),
            black=sum(max(p[:3]) == 0 for p in pixels))
    contrasts = []
    for pair in pairs:
        if (not isinstance(pair, list) or len(pair) != 2 or pair[0] == pair[1]
                or any(not isinstance(n, str) or n not in results for n in pair)):
            raise ValueError('Unknown or invalid comparison regions')
        a, b = pair
        contrasts.append(dict(first=a, second=b,
            signedLumaCodeDifference=results[a]['lumaMean']-results[b]['lumaMean']))
    return dict(checkout=receipt['checkout'], model=settings['model'],
        backend=c['frame']['graphics']['backend'], settings=settings, caseId=case_id,
        tick=c['tick'], stateSha256=c['stateSha256'], pngSha256=digest,
        dimensions=list(rgba.size), regions=results, contrasts=contrasts,
        visualInspection='NOT_ATTESTED',
        limitations=['Display-code measurements, not scene-linear radiance or HDR clipping.',
                     'Manual regions are not segmentation; verify region placement for every revision.',
                     'Upstream artifact provenance and matched camera/state are not verified here.'])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ('receipt', 'case_id', 'png', 'regions'):
        parser.add_argument(arg)
    args = parser.parse_args()
    spec = json.loads(Path(args.regions).read_text())
    report = measure(json.loads(Path(args.receipt).read_text()), args.case_id,
                     Path(args.png).read_bytes(), spec['regions'], spec.get('pairs', []))
    print(json.dumps(report, indent=2, allow_nan=False))


if __name__ == '__main__':
    main()
