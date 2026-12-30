"""VPT-01D native-pixel inspection crops; never replace the original PNGs."""
import argparse
import hashlib
import html
import json
import math
import os
from pathlib import Path
import re
from PIL import Image


def require(condition, message):
    if not condition:
        raise ValueError(message)


def project(point, camera, width, height):
    """Three.js perspective camera, local -Z forward, top-left image origin."""
    x, y, z = (p - q for p, q in zip(point, camera['position'], strict=True))
    qx, qy, qz, qw = camera['quaternion']
    require(abs(math.hypot(qx, qy, qz, qw) - 1) < 1e-6, 'invalid camera quaternion')
    # Rotate world displacement by the inverse unit camera quaternion.
    a, b, c = -qx, -qy, -qz
    tx, ty, tz = 2 * (b*z-c*y), 2 * (c*x-a*z), 2 * (a*y-b*x)
    vx = x + qw*tx + b*tz-c*ty
    vy = y + qw*ty + c*tx-a*tz
    vz = z + qw*tz + a*ty-b*tx
    if vz >= -1e-9:
        return None
    f = math.tan(math.radians(camera['fov']) / 2)
    require(0 < camera['fov'] < 180 and abs(camera['aspect']-width/height) < 1e-6, 'invalid camera projection')
    px = (1 + vx/(-vz*f*camera['aspect'])) * width/2
    py = (1 - vy/(-vz*f)) * height/2
    require(math.isfinite(px) and math.isfinite(py), 'nonfinite projection')
    return px, py


def crop_bounds(points, width, height):
    require(bool(points), 'no projected landmarks')
    x0, y0 = min(p[0] for p in points), min(p[1] for p in points)
    x1, y1 = max(p[0] for p in points), max(p[1] for p in points)
    pad = max(24, 0.4*max(x1-x0, y1-y0))
    raw = (math.floor(x0-pad), math.floor(y0-pad), math.ceil(x1+pad), math.ceil(y1+pad))
    rect = (max(0, raw[0]), max(0, raw[1]), min(width, raw[2]), min(height, raw[3]))
    require(rect[0] < rect[2] and rect[1] < rect[3], 'landmark crop outside frame')
    return rect, rect != raw


def digest(data):
    return hashlib.sha256(data).hexdigest()


def review(source, out):
    source, out = source.resolve(), out.resolve()
    require(not out.exists(), 'review output already exists')
    index = json.loads((source/'animation-index.json').read_text())
    plan = json.loads((source/'animation-plan.json').read_text())
    run = json.loads((source/'frames'/'capture-run.json').read_text())
    require(index['protocol'] == plan['protocol'] == 1 and run['status'] == 'captured' and
            index['checkout'] == run['checkout'] and index['backend'] == run['settings']['backend'] and
            index['model'] == run['settings']['model'] and index['groups'] == plan['groups'] and
            index['scenario'] == plan['scenario'] and index.get('profile', 'full') == plan.get('profile', 'full'), 'index identity mismatch')
    captures = {c['id']: c for c in run['captures']}
    require(0 < len(captures) == len(run['captures']) <= 64 and
            list(captures) == [c['id'] for c in plan['cases']], 'capture inventory mismatch')
    originals, points = {}, {}
    for c in run['captures']:
        key = c['id']
        require(re.fullmatch(r'animation-(locomotion|catch|recovery)-[0-9]{5}', key) and c['file'] == key+'.png', 'unsafe original name')
        path = source/'frames'/c['file']
        data = path.read_bytes()
        require(len(data) == c['bytes'] and digest(data) == c['sha256'], 'original hash/size mismatch: '+key)
        with Image.open(path) as im:
            require(im.format == 'PNG' and im.size == (c['width'], c['height']), 'original dimensions mismatch')
            im.load()
        animation, camera = c['frame']['animation'], c['frame']['camera']
        require(animation['tick'] == camera['tick'] == c['tick'], 'stale observation')
        joints = [j['world'] for j in animation['joints'] if j['world'] is not None]
        projected = [project(j, camera['resolved'], c['width'], c['height']) for j in joints]
        require(bool(projected) and all(p is not None for p in projected), 'missing or behind-camera landmarks: '+key)
        originals[key] = path
        points[key] = projected
    groups = index['groups']
    require(len({g['id'] for g in groups}) == len(groups) and set(k for g in groups for k in g['frames']) == set(captures), 'group inventory mismatch')
    require(all(re.fullmatch(r'[a-z0-9-]+',g['id']) and g['frames'] and len(set(g['frames'])) == len(g['frames']) for g in groups), 'unsafe or incomplete group')
    out.mkdir(parents=True)
    manifest = {'schema':1, 'checkout':run['checkout'], 'backend':index['backend'], 'model':index['model'],
                'scenario':index['scenario'], 'profile':index.get('profile','full'), 'groups':[],
                'limitations':['Native pixel crops of verified original PNGs; not additional rendering.',
                               'Projected rig origins are not mesh bounds or proof of visibility.',
                               'One fixed rectangle per group; margin may clip coat or limbs. No artistic acceptance.']}
    page = ['<!doctype html><meta charset="utf-8"><title>Animation crop review</title>',
            '<style>body{font:16px system-ui}figure{display:inline-block;margin:12px;vertical-align:top}img{display:block;max-width:none}</style>',
            '<h1>Native-pixel animation inspection crops</h1><p>Derived crops, not new screenshots. Open the original for full framing.</p>']
    for group in groups:
        ids = group['frames']
        dims = {(captures[k]['width'],captures[k]['height']) for k in ids}
        require(len(dims) == 1, 'mixed frame dimensions')
        width, height = dims.pop()
        rect, clipped = crop_bounds([p for k in ids for p in points[k]], width, height)
        result = {'id':group['id'],'rectangleXYXY':list(rect),'clippedToViewport':clipped,'frames':[]}
        page.append('<h2>'+html.escape(group['id'])+'</h2>')
        for k in ids:
            path = out/(group['id']+'--'+k+'.png')
            with Image.open(originals[k]) as im:
                im.crop(rect).save(path, format='PNG')
            result['frames'].append({'id':k,'tick':captures[k]['tick'],'originalSha256':captures[k]['sha256'],
                                     'crop':path.name,'cropSha256':digest(path.read_bytes())})
            link = html.escape(os.path.relpath(originals[k], out), quote=True)
            page.append(f'<figure><a href="{link}"><img src="{path.name}" alt="Derived crop {k}"></a><figcaption>{k} · <a href="{link}">original PNG</a></figcaption></figure>')
        manifest['groups'].append(result)
    (out/'crop-manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
    (out/'index.html').write_text('\n'.join(page))
    return manifest


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source',type=Path)
    parser.add_argument('out',type=Path)
    args = parser.parse_args()
    review(args.source,args.out)
