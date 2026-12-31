"""Review-only nested complete-card index subsets of the verified v5 GLB."""
import argparse
from collections import defaultdict
import copy
import hashlib
import json
import math
from pathlib import Path
import struct

RUNTIME = "b3b39e10ae1f2d4c695dc1c630b4e252cf38fcc0c9c67dc1b531b3d4c7bb8a34"
CELL = .04
BUDGETS = {"half": 1725, "quarter": 862}


def sha(data):
    return hashlib.sha256(data).hexdigest()


def require(ok, message):
    if not ok:
        raise ValueError(message)


def parse(raw):
    magic, version, length = struct.unpack_from("<4sII", raw)
    require((magic, version, length) == (b"glTF", 2, len(raw)), "Invalid GLB")
    size, kind = struct.unpack_from("<I4s", raw, 12)
    require(kind == b"JSON", "Missing JSON")
    doc = json.loads(raw[20:20+size])
    count, kind = struct.unpack_from("<I4s", raw, 20+size)
    require(kind == b"BIN\x00" and len(raw) == 28+size+count, "Invalid BIN")
    return doc, raw[28+size:]


def accessor(doc, blob, index, kind, component):
    a = doc["accessors"][index]
    v = doc["bufferViews"][a["bufferView"]]
    require(a["type"] == kind and a["componentType"] == component and
            "sparse" not in a and v["buffer"] == 0, "Unsupported exact layout")
    fmt = struct.Struct("<"+{"SCALAR":"H","VEC2":"2f","VEC3":"3f"}[kind])
    offset = v.get("byteOffset",0)+a.get("byteOffset",0)
    stride = v.get("byteStride",fmt.size)
    require(stride >= fmt.size and a["count"] > 0 and
            offset+(a["count"]-1)*stride+fmt.size <= v.get("byteOffset",0)+v["byteLength"],
            "Accessor bounds")
    return [fmt.unpack_from(blob,offset+i*stride) for i in range(a["count"])]


def guard(doc):
    mesh, = [m for m in doc["meshes"] if m.get("name") == "Bear fur cards"]
    p, = mesh["primitives"]
    mat = doc["materials"][p["material"]]
    require(p.get("mode",4)==4 and mat["alphaMode"]=="MASK" and
            not mat.get("doubleSided",False), "Unexpected guard material")
    return p


def groups(doc, blob):
    p = guard(doc)
    positions = accessor(doc,blob,p["attributes"]["POSITION"],"VEC3",5126)
    normals = accessor(doc,blob,p["attributes"]["NORMAL"],"VEC3",5126)
    uv = accessor(doc,blob,p["attributes"]["TEXCOORD_0"],"VEC2",5126)
    indices = [x[0] for x in accessor(doc,blob,p["indices"],"SCALAR",5123)]
    require(len(indices)==41400 and len(positions)==len(normals)==len(uv)==20700,
            "Unexpected v5 inventory")
    cards, seen = [], set()
    for i in range(0,len(indices),12):
        corners = indices[i:i+12]
        ids = sorted(set(corners))
        require(len(ids)==6 and not seen.intersection(ids) and
                0<=ids[0]<=ids[-1]<len(positions), "Not an isolated complete card")
        seen.update(ids)
        rows = [sorted(ids,key=lambda k: uv[k][1],reverse=True)[j:j+2]
                for j in (0,2,4)]
        require(all(all(abs(uv[k][1]-v)<1e-5 for k in row)
                    for row,v in zip(rows,(.99,.5,.01))),"Unexpected root/tip UV rows")
        # Every face spans two adjacent rows; each segment has exactly two faces.
        row_of = {k:j for j,row in enumerate(rows) for k in row}
        segments = []
        for j in range(0,12,3):
            t = corners[j:j+3]
            rs = sorted({row_of[k] for k in t})
            require(len(set(t))==3 and len(rs)==2 and rs[1]==rs[0]+1,
                    "Unexpected card topology")
            segments.append(rs[0])
            a,b,c = (positions[k] for k in t)
            u,v = (tuple(x-y for x,y in zip(q,a)) for q in (b,c))
            cross = (u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])
            n = tuple(sum(normals[k][axis] for k in t)/3 for axis in range(3))
            den = math.hypot(*cross)*math.hypot(*n)
            require(den>1e-14 and sum(x*y for x,y in zip(cross,n))/den>1e-4,
                    "Nonpositive/ambiguous guard winding")
        require(sorted(segments)==[0,0,1,1],"Incomplete card segments")
        centre = lambda row: tuple(sum(positions[k][axis] for k in row)/2 for axis in range(3))
        root, tip = centre(rows[0]), centre(rows[-1])
        cell = tuple(math.floor(x/CELL) for x in root)
        cards.append({"id":i//12,"cell":cell,"length":math.dist(root,tip),"indices":corners})
    require(len(seen)==len(positions), "Unused guard vertices")
    return cards


def order_cards(cards):
    cells = defaultdict(list)
    for card in cards:
        cells[tuple(card["cell"])].append(card)
    # First retain the longest representative of every occupied spatial cell.
    # Remaining selections round-robin across cells with stable hash ordering.
    stable = lambda i: hashlib.sha256(f"fr2-08-v1:{i}".encode()).digest()
    queues = []
    for key in sorted(cells):
        group = cells[key]
        first = min(group,key=lambda c:(-c["length"],c["id"]))
        rest = sorted((c for c in group if c is not first),key=lambda c:stable(c["id"]))
        queues.append([first,*rest])
    ordered = []
    for rank in range(max(map(len,queues))):
        round_cards = [q[rank] for q in queues if rank<len(q)]
        ordered.extend(sorted(round_cards,key=lambda c:stable(c["id"])))
    return ordered, len(cells)


def encode(doc, blob):
    data = json.dumps(doc,separators=(",",":"),allow_nan=False).encode()
    data += b" "*(-len(data)%4)
    require(len(blob)%4==0,"Unaligned BIN")
    return (struct.pack("<4sII",b"glTF",2,28+len(data)+len(blob))+
            struct.pack("<I4s",len(data),b"JSON")+data+
            struct.pack("<I4s",len(blob),b"BIN\x00")+blob)


def variant(doc, blob, selected):
    # Keep every original vertex/texture/animation byte; append only a new
    # index buffer. Preserve original card/face ordering among retained cards.
    indices = [i for c in sorted(selected,key=lambda c:c["id"]) for i in c["indices"]]
    payload = struct.pack("<"+"H"*len(indices),*indices)
    out = copy.deepcopy(doc)
    view = len(out["bufferViews"])
    out["bufferViews"].append({"buffer":0,"byteOffset":len(blob),
                                "byteLength":len(payload),"target":34963})
    index = len(out["accessors"])
    out["accessors"].append({"bufferView":view,"componentType":5123,
                             "count":len(indices),"type":"SCALAR"})
    guard(out)["indices"] = index
    binary = blob+payload+b"\x00"*(-len(payload)%4)
    out["buffers"][0]["byteLength"] = len(binary)
    return encode(out,binary),sha(payload)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--model",type=Path,required=True)
    p.add_argument("--models",type=Path,required=True)
    p.add_argument("--out",type=Path,required=True)
    args = p.parse_args()
    raw = args.model.read_bytes()
    require(sha(raw)==RUNTIME,"Wrong v5 model")
    doc,blob = parse(raw)
    cards = groups(doc,blob)
    ordered,cells = order_cards(cards)
    require(len(ordered)==3450 and len({c["id"] for c in ordered})==3450,
            "Wrong card ordering")
    args.models.mkdir(parents=True,exist_ok=False)
    args.out.mkdir(parents=True,exist_ok=True)
    (args.models/"full.glb").write_bytes(raw)
    rows = {"full":{"cards":3450,"triangles":13800,"occupiedCells":cells,"sha256":RUNTIME}}
    for name,budget in BUDGETS.items():
        subset = ordered[:budget]
        require(len({c["cell"] for c in subset})==cells,"Lost spatial cell")
        generated,index_hash = variant(doc,blob,subset)
        after,after_blob = parse(generated)
        require(after_blob[:len(blob)]==blob,"Original BIN changed")
        # Undo the only permitted JSON changes and compare the entire document.
        check = copy.deepcopy(after)
        guard(check)["indices"]=guard(doc)["indices"]
        check["bufferViews"].pop()
        check["accessors"].pop()
        check["buffers"][0]["byteLength"]=doc["buffers"][0]["byteLength"]
        require(check==doc,"Non-index model change")
        actual = [v[0] for v in accessor(after,after_blob,guard(after)["indices"],"SCALAR",5123)]
        expected = [i for c in sorted(subset,key=lambda c:c["id"]) for i in c["indices"]]
        require(actual==expected,"Index payload mismatch")
        (args.models/(name+".glb")).write_bytes(generated)
        ids = [c["id"] for c in subset]
        (args.out/(name+"-cards.json")).write_text(json.dumps(ids)+"\n")
        rows[name] = {"cards":budget,"triangles":4*budget,"occupiedCells":cells,
                      "sha256":sha(generated),"indexSha256":index_hash,
                      "selectionSha256":sha((args.out/(name+"-cards.json")).read_bytes())}
    (args.out/"selection.json").write_text(json.dumps({
        "sourceRuntimeSha256":RUNTIME,"sourceArtifact":18282295608,"cellMetres":CELL,
        "rows":rows,"nested":True,"classification":"isolated offline index-subset experiment",
        "runtimeAcceptance":False,"artisticAcceptance":False},indent=2)+"\n")


if __name__=="__main__":
    main()
