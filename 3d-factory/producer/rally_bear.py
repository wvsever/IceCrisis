"""Seats the adult polar bear of the factory behind the wheel of the rally car, and writes it as plain points: `rally_bear.npz`, which rally_car.py reads.

    python 3d-factory/producer/rally_bear.py [--out FILE]

Needs NumPy and Pillow, which reads the painted coat; rally_car.py needs neither this script nor Pillow. Run it again only when the bear or its seat changes.
It takes the registered bear at its simpler level, bends its skeleton until it sits upright with both paws on the steering wheel, and keeps what shows above
the doors. Metres of the car, for a driver whose middle lies at X = 0; rally_car.py moves it to its seat.

Arrays: `p`, `n` places and normals; `hair` the way and the length of the hair in metres, 0 on bare skin and on the suit; `colour` linear; `kind`, 0 coat and
skin, 1 suit, 2 eyes, 3 claws; `goes` how far a point turns with the steering wheel, 0 to 1; `t` triangles.
"""
import argparse, io, json, struct
from pathlib import Path
import numpy as np
from bear_rig import export_skeleton
from rig import Pose, align, rx, two_bone

ROOT = Path(__file__).resolve().parents[2]
BEAR = ROOT / "3d-factory/development/assets/polar-bear-cub/adfb15c9786f644c9d24afaec5959d491d88ba716cce2241a1bf509448fc18b8/polar-bear-cub"
OUT = Path(__file__).with_name("rally_bear.npz")
SIZE, CHEST, UPRIGHT, DOWN = 1.18, np.array([0, .870, -.365]), 1.32, .10  # times the bear; where the foot of its neck comes; how far it has stood up; how far it looks down, to the road ahead
WHEEL, LEAN, RIM = np.array([0, .930, .27]), .45, .165                   # as STEER and LEAN in rally_car.py, and the radius of the steering wheel
CUFF, COLLAR, LAP, UNDER, SHORT = .165, .165, .56, .030, .050                                      # of the bear at rest: height at which a sleeve ends, Z at which the suit does; the height in the car below which nothing shows; how far the coat goes on under the suit; and from how far before its edge the hair gets shorter


def read():
    """The surfaces of the bear with the triangles of its second simpler level."""
    raw = BEAR.with_suffix(".glb").read_bytes(); n = struct.unpack("<I", raw[12:16])[0]; doc, data = json.loads(raw[20:20 + n]), raw[28 + n:]; wide = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
    def get(k):
        a = doc["accessors"][k]; v = doc["bufferViews"][a["bufferView"]]; kind = {5121: "u1", 5123: "<u2", 5125: "<u4", 5126: "<f4"}[a["componentType"]]; size = wide[a["type"]]; step = v.get("byteStride", np.dtype(kind).itemsize * size)
        rows = np.ndarray((a["count"], step), "u1", data, v.get("byteOffset", 0) + a.get("byteOffset", 0))[:, :np.dtype(kind).itemsize * size]; return np.frombuffer(rows.tobytes(), kind).reshape(a["count"], size)
    from PIL import Image
    def picture(k):
        v = doc["bufferViews"][doc["images"][doc["textures"][k]["source"]]["bufferView"]]; o = v.get("byteOffset", 0); return np.asarray(Image.open(io.BytesIO(data[o:o + v["byteLength"]])).convert("RGB"), float) / 255
    low = BEAR.with_suffix(".levels").read_bytes(); m = struct.unpack("<I", low[:4])[0]; parts = json.loads(low[4:4 + m]); index = np.frombuffer(low[4 + m:], "<u4"); order = []
    for node in doc["nodes"]:
        if "mesh" in node:
            order += [(p, node["skin"]) for p in doc["meshes"][node["mesh"]]["primitives"]]
    found = {}
    for p, skin in order:
        name = doc["materials"][p["material"]]["name"]; a = {k: get(v) for k, v in p["attributes"].items()}; part = next(q for q in parts if q["vertices"] == len(a["POSITION"])); level = part["levels"][min(1, len(part["levels"]) - 1)] if part["levels"] else None
        a["t"] = index[level["start"]:level["start"] + level["count"]].reshape(-1, 3).astype(int) if level else get(p["indices"]).reshape(-1, 3).astype(int); a["bones"] = [doc["nodes"][j]["name"] for j in doc["skins"][skin]["joints"]]
        pic = picture(doc["materials"][p["material"]]["pbrMetallicRoughness"]["baseColorTexture"]["index"]); u = a["TEXCOORD_0"] % 1; h, w = pic.shape[:2]; x, y = (u[:, 0] * w).astype(int) % w, (u[:, 1] * h).astype(int) % h
        c = np.mean([pic[(y + j) % h, (x + i) % w] for i in (-2, 0, 2) for j in (-2, 0, 2)], 0); a["colour"] = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4); found[name] = a
    return found


def seated(bones):
    """The pose: upright, its head level, the forelegs bent at the elbow, and the soles of its paws on the rim."""
    p = Pose(bones); body = rx(-UPRIGHT); p.set("root"); p.set("body", body); p.set("chest", local=rx(.12)); back = UPRIGHT - .12                       # what its neck has to bend back to look ahead
    p.set("neck1", local=rx(back * .22)); p.set("neck2", local=rx(back * .30)); p.set("head", local=rx(back * .46 + DOWN))
    shift = CHEST - p.point("chest", bones["neck1"][0]) * SIZE; lean = rx(LEAN); at = lambda q: (np.asarray(q) - shift) / SIZE
    for side, e in (("L", 1), ("R", -1)):
        sole, up = lean @ (0, 0, 1), lean @ np.array([-e * .50, .866, 0]); turn = np.stack([np.cross(-sole, up), -sole, up], 1); rim = WHEEL + lean @ (e * RIM * .985, RIM * .17, 0)
        ball = at(rim - sole * .020) - sole * .022 - up * .004; wrist = ball - turn @ (bones["fingers." + side][0] - bones["paw." + side][0]); p.set("scapula." + side, local=rx(-.30)); p.set("upperarm." + side); root, parent = p.pos["upperarm." + side], p.rot["scapula." + side]
        a, b, c = (bones[k + side][0] for k in ("upperarm.", "forearm.", "paw.")); elbow, end = two_bone(root, wrist, np.linalg.norm(b - a), np.linalg.norm(c - b), (e * .75, -1, -.15))
        p.set("upperarm." + side, rot=align(parent @ (b - a), elbow - root) @ parent); p.set("forearm." + side, rot=align(p.rot["upperarm." + side] @ (c - b), end - elbow) @ p.rot["upperarm." + side]); p.set("paw." + side, rot=turn); p.set("fingers." + side, rot=turn @ rx(.95))
    return p.finish(), shift


def cut(a, t, f):
    """The side of a surface where `f` is above 0, cut clean through its triangles. `a` holds the arrays of its points."""
    a = {**a, "f": f}; above = f[t] > 0; kept, new, seen = [t[above.all(1)]], [], {}; n = len(f)
    def edge(i, j):
        key = (min(i, j), max(i, j))
        if key not in seen:
            seen[key] = n + len(new); new.append(key)
        return seen[key]
    for q, up in zip(t[above.any(1) & ~above.all(1)], above[above.any(1) & ~above.all(1)]):
        k = int(np.argmax(up if up.sum() == 1 else ~up)); i, j, l = (int(q[(k + o) % 3]) for o in range(3)); x, y = edge(i, j), edge(l, i); kept.append([[i, x, y]] if up.sum() == 1 else [[x, j, l], [x, l, y]])
    if new:
        i, j = np.array(new).T; w = f[i] / (f[i] - f[j]); a = {k: np.concatenate([v, v[i] + (v[j] - v[i]) * w.reshape(-1, *[1] * (v.ndim - 1))]) for k, v in a.items()}
    return a, np.concatenate(kept)


def build():
    bones = export_skeleton(); pose, shift = seated(bones); out = {k: [] for k in ("p", "n", "hair", "colour", "kind", "goes", "t")}; base = 0
    for name, kind in (("bear-coat", 0), ("bear-eye", 2), ("bear-claw", 3)):
        a = SURFACES[name]; rest, normal = a["POSITION"].astype(float), a["NORMAL"].astype(float); J, W = a["JOINTS_0"].astype(int), a["WEIGHTS_0"].astype(float); W = W / W.sum(1, keepdims=True); names = np.array(a["bones"]); R = np.array([pose.rot[k] for k in names]); O = np.array([pose.pos[k] - pose.rot[k] @ bones[k][0] for k in names])
        rot = np.einsum("ij,ijkl->ikl", W, R[J]); move = np.einsum("ij,ijk->ik", W, O[J]); turn = lambda v: np.einsum("ijk,ik->ij", rot, v); share = lambda *what: (W * np.isin(names[J], what)).sum(1)
        arm = share(*(k + "." + s for k in ("upperarm", "forearm", "paw", "fingers") for s in "LR")); head = share("head", "jaw", "ear.L", "ear.R", "lid.L", "lid.R", "lidlow.L", "lidlow.R"); hind = share(*(k + "." + s for k in ("thigh", "shin", "foot", "toes", "ham") for s in "LR"), "tail")
        n = turn(normal); n /= np.linalg.norm(n, axis=1, keepdims=True); p = (turn(rest) + move) * SIZE + shift; hair = np.zeros_like(rest); tall = np.zeros(len(rest))
        if kind == 0:
            hair = np.concatenate([a["TEXCOORD_1"], a["TEXCOORD_2"][:, :1]], 1).astype(float); tall = np.maximum((hair * normal).sum(1), 0); hair = turn(hair) * SIZE
        seat = -.440 - (p[:, 1] - .78) * .2; soft = .035; back = seat + soft * np.logaddexp(0, (p[:, 2] - seat) / soft); p[:, 2] += (back - p[:, 2]) * np.clip(1 - head - arm, 0, 1)      # the seat flattens its back
        goes = np.clip((.455 - rest[:, 1]) / (.455 - .088), 0, 1) ** 1.3 * np.clip(arm * 1.2 - .1, 0, 1); goes[share("paw.L", "paw.R", "fingers.L", "fingers.R") > .5] = 1
        sleeve = np.clip((arm - .25) / .4, 0, 1); suit = (rest[:, 1] - CUFF) * sleeve + (COLLAR + (.60 - rest[:, 1]) * .5 - rest[:, 2]) * (1 - sleeve) if kind == 0 else np.full(len(rest), -1.); suit = np.where(head > .9, -1, suit)
        low = np.minimum(p[:, 1] - LAP, (.6 - hind) * .1); fold = .0035 * np.sin(rest[:, 1] * 95 + 3 * np.sin(rest[:, 2] * 40) + rest[:, 0] * 25) * np.clip(arm * 1.5, .35, 1)
        every = {"p": p, "n": n, "hair": hair, "colour": a["colour"], "goes": goes, "suit": suit, "low": low, "out": .005 + (np.minimum(tall * .55 * SIZE, .012) + .004 + fold) * np.clip(suit / .07, 0, 1)}
        for cloth in (False, True):                                      # the suit and the coat share no point, as they differ in colour
            if cloth and kind:
                continue
            v, t = cut(every, a["t"], suit if cloth else UNDER - suit); v, t = cut(v, t, v["low"])
            used, where = np.unique(t, return_inverse=True); v = {k: x[used] for k, x in v.items()}; v["n"] /= np.linalg.norm(v["n"], axis=1, keepdims=True)
            if cloth:
                v["p"] = v["p"] + v["n"] * v["out"][:, None]; v["hair"] = v["hair"] * 0
            else:
                v["hair"] = v["hair"] * np.clip(-v["suit"] / SHORT, 0, 1)[:, None]      # its tips end at the edge of the cloth and do not come through it
            for k in ("p", "n", "hair", "colour", "goes"):
                out[k].append(v[k])
            out["kind"].append(np.full(len(used), 1 if cloth else kind)); out["t"].append(where.reshape(-1, 3) + base); base += len(used)
    return {k: np.concatenate(v) for k, v in out.items()}, pose, shift


def main():
    global SURFACES
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0]); parser.add_argument("--out", type=Path, default=OUT); out = parser.parse_args().out; SURFACES = read(); got, pose, shift = build()
    small = {"p": np.round(got["p"] * 1e4).astype("<i2"), "n": np.round(got["n"] * 127).astype("i1"), "hair": np.round(got["hair"] * 2e3).astype("i1"), "colour": np.round(got["colour"] * 255).astype("u1"), "kind": got["kind"].astype("u1"), "goes": np.round(got["goes"] * 255).astype("u1"), "t": got["t"].astype("<u2")}
    spots = {k: (pose.pos[k] * SIZE + shift).round(4).tolist() for k in ("head", "neck1", "ear.L", "lid.L", "paw.L", "forearm.L", "upperarm.L")}; small["head"] = np.concatenate([pose.rot["head"].ravel(), pose.pos["head"] * SIZE + shift]).round(6)
    for s in "LR":
        small["arm" + s] = np.array([pose.pos["forearm." + s] * SIZE + shift, pose.pos["paw." + s] * SIZE + shift]).round(6)
    np.savez_compressed(out, **small); k = got["kind"][got["t"][:, 0]]; print(json.dumps({"bytes": out.stat().st_size, "points": len(got["p"]), "triangles": [int((k == i).sum()) for i in range(4)], "low": got["p"].min(0).round(3).tolist(), "high": got["p"].max(0).round(3).tolist(), **spots}))


if __name__ == "__main__":
    main()
