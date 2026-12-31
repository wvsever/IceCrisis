"""FR2-03 rest-body contour diagnostics; GLB Y-up, +Z forward, metres."""
import argparse
import hashlib
import json
from pathlib import Path
import sys

# Reuse the PB-02 GLB parser and half-open plane intersection contract.
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'torso-v2'))
from measure_contours import load_body, intersection

STATIONS = tuple(i / 100 for i in range(-30, 21, 5))
HEIGHT = .33


def measure_section(triangles, z):
    dorsal, ventral, lateral = [], [], []
    for tri in triangles:
        pts = [p for a, b in zip(tri, tri[1:] + tri[:1])
               if (p := intersection(a, b, 2, z)) is not None]
        if len(pts) != 2:
            continue
        dorsal.extend(p[1] for p in pts)
        lateral.extend(p[0] for p in pts if p[1] >= HEIGHT)
        if (p := intersection(*pts, 1, HEIGHT)) is not None:
            lateral.append(p[0])
        ventral.extend(p[1] for p in pts if p[0] == 0)
        if (p := intersection(*pts, 0, 0.)) is not None:
            ventral.append(p[1])
    if not dorsal or not ventral or not lateral or min(lateral) >= 0 or max(lateral) <= 0:
        raise ValueError(f'Incomplete bilateral section at {z}')
    left, right = -min(lateral), max(lateral)
    top, bottom = max(dorsal), min(ventral)
    return {'dorsal_m': top, 'ventral_midline_m': bottom,
            'section_depth_m': top-bottom, 'left_half_width_m': left,
            'right_half_width_m': right, 'upper_width_m': left+right,
            'signed_width_imbalance_m': right-left}


def measure(path):
    verts, triangles = load_body(path)
    sections = {f'{z:.2f}': measure_section(triangles, z) for z in STATIONS}
    # Finite differences on a fixed longitudinal interval, not surface curvature.
    rows = list(sections.values())
    slopes = {f'{a:.2f}:{b:.2f}': {
        k: (rows[i+1][k]-rows[i][k])/(b-a)
        for k in ('dorsal_m', 'ventral_midline_m', 'upper_width_m')}
        for i, (a, b) in enumerate(zip(STATIONS, STATIONS[1:]))}
    return {'sha256': hashlib.sha256(path.read_bytes()).hexdigest(),
            'body_vertices': len(verts), 'body_triangles': len(triangles),
            'sections': sections, 'longitudinal_slopes': slopes}


def compare(baseline, candidate):
    if baseline['sha256'] == candidate['sha256']:
        raise ValueError('Identical model bytes are not a new candidate')
    return {group: {station: {k: candidate[group][station][k]-v
                              for k, v in values.items()}
                    for station, values in baseline[group].items()}
            for group in ('sections', 'longitudinal_slopes')}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--baseline', required=True, type=Path)
    p.add_argument('--candidate', type=Path)
    p.add_argument('--out', required=True, type=Path)
    args = p.parse_args()
    result = {'schemaVersion': 1, 'frame': 'GLB Y-up, +Z forward, metres',
              'width_floor_m': HEIGHT,
              'scope': 'rest body only; not zoological targets, topology, or acceptance',
              'baseline': measure(args.baseline)}
    if args.candidate is not None:
        result['candidate'] = measure(args.candidate)
        result['candidate_minus_baseline'] = compare(result['baseline'], result['candidate'])
    with args.out.open('x') as out:
        out.write(json.dumps(result, indent=2, allow_nan=False)+'\n')


if __name__ == '__main__':
    main()
