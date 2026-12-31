"""Compare sampled linear skinning of a same-head pair of Frost mouth meshes.

Read-only numerical review, not a mouth-closure, intersection, artistic, or
runtime acceptance test. Requires NumPy and SciPy. Unsupported glTF features
fail closed instead of silently substituting approximations.
"""
import argparse
import hashlib
import json
from pathlib import Path
import struct

import numpy as np
from scipy.spatial.transform import Rotation, Slerp


def require(ok, message):
    if not ok:
        raise ValueError(message)


class Model:
    def __init__(self, path):
        data = Path(path).read_bytes()
        self.sha256 = hashlib.sha256(data).hexdigest()
        require(len(data) >= 28 and struct.unpack_from('<4sII', data) ==
                (b'glTF', 2, len(data)), 'Not a complete GLB 2.0')
        size, tag = struct.unpack_from('<I4s', data, 12)
        require(tag == b'JSON' and 28 + size <= len(data), 'Invalid JSON chunk')
        self.doc = json.loads(data[20:20+size])
        length, tag = struct.unpack_from('<I4s', data, 20+size)
        self.bin = data[28+size:]
        require(tag == b'BIN\0' and length == len(self.bin), 'Invalid BIN chunk')
        require(len(self.doc['buffers']) == 1 and not self.doc['buffers'][0].get('uri'),
                'External or multiple buffers unsupported')
        require(not self.doc.get('extensionsRequired'), 'Required extensions unsupported')
        matches = [(i, n) for i, n in enumerate(self.doc['nodes'])
                   if n.get('name') == 'Bear eyes and claws' and 'mesh' in n]
        require(len(matches) == 1, 'Expected one facial mesh node')
        self.node_id, node = matches[0]
        mesh = self.doc['meshes'][node['mesh']]
        prims = [p for p in mesh['primitives'] if self.doc['materials'][p['material']]['name'] == 'bear-mouth']
        require(len(prims) == 1, 'Expected one mouth primitive')
        self.prim = prims[0]
        require(self.prim.get('mode', 4) == 4 and not self.prim.get('targets')
                and not self.prim.get('extensions'), 'Only unextended skinned triangle geometry supported')
        self.skin = self.doc['skins'][node['skin']]
        attrs = self.prim['attributes']
        require('JOINTS_1' not in attrs and 'WEIGHTS_1' not in attrs,
                'More than four influences unsupported')
        self.positions = self.access(attrs['POSITION']).astype(float)
        self.uv = self.access(attrs['TEXCOORD_0'])
        self.joints = self.access(attrs['JOINTS_0'])
        self.weights = self.access(attrs['WEIGHTS_0']).astype(float)
        self.tri = self.access(self.prim['indices']).reshape(-1, 3)
        self.bind = self.access(self.skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
        n = len(self.positions)
        require(self.positions.shape == (n, 3) and self.uv.shape == (n, 2) and
                self.joints.shape == self.weights.shape == (n, 4) and
                np.issubdtype(self.joints.dtype, np.integer) and np.issubdtype(self.tri.dtype, np.integer) and
                len(self.tri) and int(self.tri.max()) < n and int(self.joints.max()) < len(self.skin['joints']) and
                np.all(self.weights >= 0) and np.allclose(self.weights.sum(axis=1), 1, atol=1e-5, rtol=0),
                'Invalid geometry or skin weights')
        require(self.bind.shape == (len(self.skin['joints']), 4, 4), 'Invalid inverse bind matrices')

    def access(self, idx):
        a = self.doc['accessors'][idx]
        v = self.doc['bufferViews'][a['bufferView']]
        require('sparse' not in a and not a.get('normalized') and 'byteStride' not in v and
                not v.get('extensions') and v.get('buffer', 0) == 0, 'Unsupported accessor representation')
        dtype = np.dtype({5126:'<f4', 5121:'u1', 5123:'<u2', 5125:'<u4'}[a['componentType']])
        dim = {'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']]
        offset = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        count = a['count'] * dim
        require(offset >= v.get('byteOffset', 0) and offset+count*dtype.itemsize <=
                min(len(self.bin), v.get('byteOffset', 0)+v['byteLength']), 'Accessor outside buffer view')
        out = np.frombuffer(self.bin, dtype=dtype, count=count, offset=offset).reshape(a['count'], dim)
        require(np.isfinite(out).all(), 'Nonfinite accessor')
        return out


def sample_pose(model, anim, times):
    nodes = model.doc['nodes']
    require(not any('matrix' in n for n in nodes), 'Matrix nodes unsupported')
    parents = {}
    for i, node in enumerate(nodes):
        for child in node.get('children', []):
            require(child not in parents, 'Multiple node parents')
            parents[child] = i
    m, n = len(times), len(nodes)
    tr = np.tile(np.array([a.get('translation', [0,0,0]) for a in nodes]), (m,1,1)).astype(float)
    ro = np.tile(np.array([a.get('rotation', [0,0,0,1]) for a in nodes]), (m,1,1)).astype(float)
    sc = np.tile(np.array([a.get('scale', [1,1,1]) for a in nodes]), (m,1,1)).astype(float)
    seen = set()
    for ch in anim['channels']:
        s = anim['samplers'][ch['sampler']]
        a = model.access(s['input']).ravel().astype(float)
        b = model.access(s['output']).astype(float)
        mode = s.get('interpolation', 'LINEAR')
        path, idx = ch['target']['path'], ch['target']['node']
        require(path in ('translation','rotation','scale') and mode in ('STEP','LINEAR') and
                (idx, path) not in seen and len(a) == len(b) and len(a) and np.all(np.diff(a)>0),
                'Unsupported or ambiguous animation sampler')
        seen.add((idx,path))
        tt = np.clip(times, a[0], a[-1])
        if mode == 'STEP' or len(a) == 1:
            vals = b[np.clip(np.searchsorted(a, tt, side='right')-1, 0, len(a)-1)]
        elif path == 'rotation':
            vals = Slerp(a, Rotation.from_quat(b))(tt).as_quat()
        else:
            vals = np.stack([np.interp(tt, a, b[:,i]) for i in range(b.shape[1])], 1)
        {'translation':tr,'rotation':ro,'scale':sc}[path][:,idx] = vals
    local = np.tile(np.eye(4), (m,n,1,1))
    local[:,:,:3,:3] = Rotation.from_quat(ro.reshape(-1,4)).as_matrix().reshape(m,n,3,3)*sc[:,:,None,:]
    local[:,:,:3,3] = tr
    world_cache, visiting = {}, set()

    def world(i):
        require(i not in visiting, 'Node cycle')
        if i not in world_cache:
            visiting.add(i)
            world_cache[i] = world(parents[i]) @ local[:,i] if i in parents else local[:,i]
            visiting.remove(i)
        return world_cache[i]
    # Global-space skinning: mesh-node transform cancels the inverse mesh
    # transform in the glTF skin equation. No runtime model transform applied.
    return np.stack([world(i) for i in model.skin['joints']], 1) @ model.bind


def skin(model, matrices):
    points = np.c_[model.positions, np.ones(len(model.positions))]
    out = np.zeros((len(matrices), len(points), 3))
    for k in range(4):
        out += np.einsum('mvij,vj->mvi', matrices[:,model.joints[:,k],:3,:],points)*model.weights[None,:,k,None]
    return out


def compare(base, candidate):
    require(base.sha256 != candidate.sha256, 'Identical GLBs')
    for field in ('nodes','skins','animations'):
        require(base.doc[field] == candidate.doc[field], f'Changed {field} contract')
    for field in ('uv','joints','tri','bind'):
        require(np.array_equal(getattr(base,field),getattr(candidate,field)), f'Changed {field} correspondence')
    require(base.node_id == candidate.node_id, 'Changed mesh node')
    changed = np.any(base.positions != candidate.positions,1) | np.any(base.weights != candidate.weights,1)
    tri = base.tri[changed[base.tri].any(1)]
    require(len(tri)>0, 'No affected mouth triangles')
    results = []
    for anim in base.doc['animations']:
        for s in anim['samplers']:
            for k in ('input','output'):
                require(np.array_equal(base.access(s[k]),candidate.access(s[k])), 'Changed animation samples')
        keys = np.unique(np.concatenate([base.access(s['input']).ravel() for s in anim['samplers']])).astype(float)
        require(len(keys)>0, 'Empty animation')
        times = np.sort(np.r_[keys,(keys[:-1]+keys[1:])/2])
        mx, mn, maxr, flip, collapse, omitted = 0.,float('inf'),0.,0,0,0
        for ts in np.array_split(times,max(1,int(np.ceil(len(times)/16)))):
            mat = sample_pose(base,anim,ts)
            pp = [skin(p,mat) for p in (base,candidate)]
            mx = max(mx,float(np.linalg.norm(pp[0]-pp[1],axis=2).max()))
            aa, bb = [np.cross(p[:,tri[:,1]]-p[:,tri[:,0]],p[:,tri[:,2]]-p[:,tri[:,0]]) for p in pp]
            an,bn = [np.linalg.norm(q,axis=2) for q in (aa,bb)]
            ok = an>1e-10
            omitted += int((~ok).sum())
            if ok.any():
                ratio = bn[ok]/an[ok]
                mn,maxr = min(mn,float(ratio.min())),max(maxr,float(ratio.max()))
            flip += int(np.sum((np.sum(aa*bb,axis=2)<=0)&ok))
            collapse += int(np.sum((bn<=1e-10)&ok))
        require(np.isfinite(mn), 'All affected triangles below baseline area threshold')
        results.append(dict(clip=anim['name'],samples=len(times),max_displacement_mm=mx*1000,
                            min_area_ratio=mn,max_area_ratio=maxr,normal_reversals=flip,
                            new_collapses=collapse,baseline_near_degenerate_samples=omitted))
    require(results, 'No animations')
    return dict(schemaVersion=1,baseSha256=base.sha256,candidateSha256=candidate.sha256,
                scope='sampled global-space mouth skinning; not collision or visual acceptance',
                changed_vertices=int(changed.sum()),mouth_vertices=len(base.positions),affected_triangles=len(tri),
                samples=sum(q['samples'] for q in results),results=results,
                noSampledReversalsOrCollapses=all(q['normal_reversals']==0 and q['new_collapses']==0 for q in results),
                mouthClosureVerified=False,runtimeAcceptance=False,artisticAcceptance=False)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--baseline',required=True,type=Path)
    p.add_argument('--candidate',required=True,type=Path)
    p.add_argument('--expected-baseline-sha256',required=True)
    p.add_argument('--expected-candidate-sha256',required=True)
    p.add_argument('--out',required=True,type=Path)
    args = p.parse_args()
    base, candidate = Model(args.baseline), Model(args.candidate)
    require(base.sha256 == args.expected_baseline_sha256 and candidate.sha256 == args.expected_candidate_sha256,
            'Input hash mismatch')
    report = compare(base,candidate)
    with args.out.open('x') as out:
        json.dump(report,out,indent=2,allow_nan=False)
        out.write('\n')
    if not report['noSampledReversalsOrCollapses']:
        raise SystemExit(2)


if __name__ == '__main__':
    main()
