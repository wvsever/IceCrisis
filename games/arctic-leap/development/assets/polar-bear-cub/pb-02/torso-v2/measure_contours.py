"""PB-02 rest-surface section measurements from the exported Bear body GLB.

These are authored-model witnesses, not animal dimensions or acceptance criteria.
"""
import argparse
import hashlib
import json
import math
from pathlib import Path
import struct

# GLB Y-up, +Z forward. Exclude lower limb contours from the lateral width.
STATIONS = (-.35, -.30, -.25, -.20, -.15, -.10, -.05, 0., .05, .10, .15, .20)
WIDTH_FLOOR = .33


def require(condition, message):
    if not condition:
        raise ValueError(message)


def load_body(path):
    data = path.read_bytes()
    require(len(data) >= 28 and struct.unpack_from('<4sII', data) == (b'glTF', 2, len(data)), 'Invalid GLB')
    length, kind = struct.unpack_from('<I4s', data, 12)
    require(kind == b'JSON' and 28 + length <= len(data), 'Missing JSON chunk')
    doc = json.loads(data[20:20+length])
    size, kind = struct.unpack_from('<I4s', data, 20+length)
    require(kind == b'BIN\x00' and 28+length+size == len(data), 'Invalid binary chunk')
    raw = memoryview(data)[28+length:]
    nodes = [node for node in doc['nodes'] if node.get('name') == 'Bear body']
    require(len(nodes) == 1, 'Expected one Bear body node')
    node = nodes[0]
    # The producer exports the skin mesh as a root, without a node transform.
    require(not any(k in node for k in ('matrix', 'translation', 'rotation', 'scale')) and
            doc['nodes'].index(node) in doc['scenes'][doc.get('scene', 0)]['nodes'], 'Unsupported body transform')
    prims = doc['meshes'][node['mesh']]['primitives']
    require(len(prims) == 1 and prims[0].get('mode', 4) == 4, 'Expected one triangle primitive')
    p = prims[0]

    def read(index, shape, types):
        a = doc['accessors'][index]
        require(a['type'] == shape and a['componentType'] in types and 'sparse' not in a and
                not a.get('normalized', False), 'Unsupported body accessor')
        fmt = {5126: '3f', 5125: 'I', 5123: 'H', 5121: 'B'}[a['componentType']]
        item = struct.Struct('<'+fmt)
        view = doc['bufferViews'][a['bufferView']]
        require(view.get('buffer', 0) == 0, 'External buffer unsupported')
        start = view.get('byteOffset', 0) + a.get('byteOffset', 0)
        stride = view.get('byteStride', item.size)
        count = a['count']
        end = start+(count-1)*stride+item.size
        require(count > 0 and stride >= item.size and 0 <= start < end <= len(raw) and
                end <= view.get('byteOffset', 0)+view['byteLength'], 'Invalid accessor extent')
        return [item.unpack_from(raw, start+i*stride) for i in range(count)]

    verts = read(p['attributes']['POSITION'], 'VEC3', (5126,))
    indices = [i[0] for i in read(p['indices'], 'SCALAR', (5121,5123,5125))]
    require(all(math.isfinite(x) for v in verts for x in v), 'Non-finite body position')
    require(len(indices)%3 == 0 and max(indices) < len(verts), 'Invalid triangle indices')
    triangles = [tuple(verts[i] for i in indices[k:k+3]) for k in range(0,len(indices),3)]
    return verts, triangles


def intersection(a, b, axis, plane):
    """Half-open crossing avoids duplicate endpoints on an exact station."""
    if (a[axis] < plane) == (b[axis] < plane):
        return None
    t = (plane-a[axis])/(b[axis]-a[axis])
    return tuple(x+t*(y-x) for x,y in zip(a,b))


def section(triangles, z):
    dorsal, lateral, midline = [], [], []
    for tri in triangles:
        pts = [p for a,b in zip(tri, tri[1:]+tri[:1])
               if (p := intersection(a,b,2,z)) is not None]
        if len(pts) != 2:
            continue
        dorsal.extend(p[1] for p in pts)
        lateral.extend(p[0] for p in pts if p[1] >= WIDTH_FLOOR)
        if (p := intersection(*pts,1,WIDTH_FLOOR)) is not None:
            lateral.append(p[0])
        midline.extend(p[1] for p in pts if p[0] == 0.)
        if (p := intersection(*pts,0,0.)) is not None:
            midline.append(p[1])
    require(dorsal and lateral and midline, f'Incomplete section at z={z}')
    return {'dorsal_y_m': max(dorsal), 'upper_width_m': max(lateral)-min(lateral),
            'midline_low_y_m': min(midline)}


def measure(path):
    verts, triangles = load_body(path)
    return {'sha256': hashlib.sha256(path.read_bytes()).hexdigest(),
            'exported_body_vertices': len(verts), 'body_triangles': len(triangles),
            'sections': {f'{z:.2f}': section(triangles,z) for z in STATIONS}}


def compare(baseline, candidate):
    b, c = measure(baseline), measure(candidate)
    deltas = {z: {key: c['sections'][z][key]-value for key,value in section.items()}
              for z, section in b['sections'].items()}
    # Directional checks only: no claim of an anatomically optimal dimension.
    witnesses = {'lower_croup': all(deltas[z]['dorsal_y_m'] < 0 for z in ('-0.30','-0.25')),
                 'wider_loin': all(deltas[z]['upper_width_m'] > 0 for z in ('-0.15','-0.10')),
                 'wider_thorax': all(deltas[z]['upper_width_m'] > 0 for z in ('0.05','0.10')),
                 'deeper_central_ventral_contour': deltas['0.00']['midline_low_y_m'] < 0}
    return {'scope':'rest-surface sections; not topology equivalence, deformation or artistic acceptance',
            'frame':'GLB Y-up, +Z forward, metres', 'width_floor_y_m': WIDTH_FLOOR,
            'baseline': b, 'candidate': c, 'candidate_minus_baseline_m': deltas,
            'directional_witnesses': witnesses}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--baseline', required=True, type=Path)
    parser.add_argument('--candidate', required=True, type=Path)
    parser.add_argument('--head', required=True)
    parser.add_argument('--out', required=True, type=Path)
    args = parser.parse_args()
    report = compare(args.baseline,args.candidate)
    report['head'] = args.head
    args.out.write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')
    require(all(report['directional_witnesses'].values()), 'One or more PB-02 contour directions were not realized')


if __name__ == '__main__':
    main()
