"""Opt-in DEV digit rig extension; original aggregate joints stay authoritative."""
import numpy as np

VERSION = "1.1.0-dev.digits1"


def digit_layout(toes, paw_place):
    """Use actual sculpt landmarks, medial to lateral, in shifted author space."""
    result = {}
    for front, parent in ((True, "fingers"), (False, "toes")):
        for index, (knuckle, end, tip) in enumerate(toes(front), 1):
            for side, sign in (("L", 1), ("R", -1)):
                points = paw_place(np.array([[knuckle, .050, tip-.046],
                                              [end, .0265, tip]]), front, sign)
                name = ("fore" if front else "hind")+f".digit{index}.{side}"
                result[name] = (points[0], points[1], parent+"."+side)
    return result


def extend(bones, layout):
    if len(layout) != 20 or set(bones) & set(layout):
        raise ValueError("invalid DEV digit inventory")
    for name,(a,b,parent) in layout.items():
        if (parent not in bones or not np.isfinite([a,b]).all()
                or np.linalg.norm(b-a) <= 1e-8):
            raise ValueError(f"{name}: invalid digit landmark")
    return {**bones, **layout}


def smooth(a,b,x):
    t = np.clip((x-a)/(b-a),0.,1.)
    return t*t*(3.-2.*t)


def digit_weights(vertices, names, weights, layout, eligible):
    """Transfer aggregate toe mass to at most one digit per vertex.

    Fade ambiguous web boundaries and proximal roots; never remove a foreign
    influence or exceed four slots. Existing toe mass is conserved.
    """
    v,w = np.asarray(vertices,float),np.asarray(weights,float)
    eligible = np.asarray(eligible,bool)
    if (v.ndim != 2 or v.shape[1] != 3 or w.shape != (len(v),len(names))
            or eligible.shape != (len(v),) or len(set(names)) != len(names)
            or not np.isfinite(v).all() or not np.isfinite(w).all()
            or (w<0).any() or (np.count_nonzero(w,axis=1)>4).any()
            or not np.allclose(w.sum(axis=1),1.,atol=1e-6,rtol=0)):
        raise ValueError("invalid digit weights")
    all_names = list(names)+list(layout)
    if len(set(all_names)) != len(all_names):
        raise ValueError("duplicate digit names")
    out = np.pad(w,((0,0),(0,len(layout))))
    counts = np.count_nonzero(w,axis=1)
    report = {}
    for parent in ("fingers.L","fingers.R","toes.L","toes.R"):
        group = [n for n,(_,_,p) in layout.items() if p==parent]
        pi = names.index(parent)
        distances, progress = [], []
        for n in group:
            a,b,_ = layout[n]
            axis = b-a
            t = (v-a)@axis/(axis@axis)
            closest = a+np.clip(t,0.,1.)[:,None]*axis
            distances.append(np.linalg.norm(v-closest,axis=1))
            progress.append(t)
        d = np.stack(distances,axis=1)
        t = np.stack(progress,axis=1)
        order = np.argsort(d,axis=1,kind="stable")
        row = np.arange(len(v))
        best, second = order[:,0],order[:,1]
        confidence = smooth(.001,.010,d[row,second]-d[row,best])
        strength = (confidence*smooth(.031,.014,d[row,best])
                    *smooth(.05,.70,t[row,best]))
        side = 1 if parent.endswith(".L") else -1
        strength *= smooth(.005,.025,side*v[:,0])
        transfer = w[:,pi]*strength
        remaining = w[:,pi]-transfer
        # Avoid sub-threshold weights, including on the retained aggregate.
        valid = eligible & (transfer>=.004) & ((remaining==0)|(remaining>=.004))
        valid &= (counts<4)|(remaining==0)
        rows = np.flatnonzero(valid)
        targets = np.array([all_names.index(n) for n in group])
        out[rows,pi] = remaining[rows]
        out[rows,targets[best[rows]]] = transfer[rows]
        report[parent] = {"changed_vertices":int(len(rows)),
                          "transferred_mass":float(transfer[rows].sum())}
    return all_names,out,report


def rotation(axis, angle):
    axis = np.asarray(axis,float)
    axis /= np.linalg.norm(axis)
    x,y,z = axis
    k = np.array([[0.,-z,y],[z,0.,-x],[-y,x,0.]])
    return np.eye(3)+np.sin(angle)*k+(1-np.cos(angle))*(k@k)


def append_controls(pose, bones, layout, controls=None):
    """Append child transforms; all legacy transforms are left untouched.

    Controls are (flexion, outward splay) radians in anatomical paw frame.
    Limits are provisional DEV authoring guards, not physiological limits.
    """
    controls = {} if controls is None else controls
    if set(controls)-set(layout):
        raise ValueError("unknown digit control")
    pose.bones = bones
    for name,(a,b,parent) in layout.items():
        flex,splay = controls.get(name,(0.,0.))
        if not np.isfinite([flex,splay]).all() or abs(flex)>.35 or abs(splay)>.15:
            raise ValueError(f"{name}: control outside DEV range")
        forward = b-a
        forward = np.array([forward[0],0.,forward[2]])
        lateral = np.cross([0.,1.,0.],forward)
        sign = 1 if name.endswith(".L") else -1
        pose.set(name,local=rotation([0.,1.,0.],sign*splay)@rotation(lateral,flex))
    return pose
