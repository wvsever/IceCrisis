"""Verify the exact-head review artifact inventory and hashes."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import struct


def verify(root, head, load):
    root=Path(root)
    report=json.loads((root/"report.json").read_text())
    if report["head"]!=head or report["renderLoad"]!=load:
        raise ValueError("Incorrect evidence identity")
    names={"paw-load-review.blend"}
    names.update(f"{view}-{mode}.png" for view in
                 ("side","forelimbs","hindlimbs","front","rear","sole")
                 for mode in ("clay","coat"))
    if set(report["hashes"])!=names or {p.name for p in root.iterdir()}!=names|{"report.json"}:
        raise ValueError("Unexpected or incomplete evidence inventory")
    for name in names:
        path=root/name
        if not path.is_file() or path.is_symlink() or path.stat().st_size==0:
            raise ValueError("Missing or invalid evidence file "+name)
        if hashlib.sha256(path.read_bytes()).hexdigest()!=report["hashes"][name]:
            raise ValueError("Evidence hash mismatch "+name)
        if name.endswith(".png"):
            with path.open("rb") as f:
                h=f.read(24)
            if h[:8]!=b"\x89PNG\r\n\x1a\n" or h[12:16]!=b"IHDR" or struct.unpack(">II",h[16:24])!=(900,720):
                raise ValueError("Unexpected PNG header "+name)
        else:
            with path.open("rb") as f:
                if f.read(7)!=b"BLENDER":
                    raise ValueError("Expected uncompressed Blender source")
    stats=report["meshDisplacement"]
    if set(stats)!={"Bear body","Bear fur cards","Bear eyes and claws"}:
        raise ValueError("Incomplete mesh measurements")
    for obj, paws in stats.items():
        if set(paws)!={"fore.L","fore.R","hind.L","hind.R"}:
            raise ValueError("Incomplete per-paw measurements")
        for paw,row in paws.items():
            if not math.isfinite(row["maximumOffsetMetres"]) or not 0<=row["maximumOffsetMetres"]<=.015:
                raise ValueError("Unexpected displacement")
            if obj!="Bear fur cards" and row["affected"]<=0:
                raise ValueError("Missing paw deformation")
            if obj=="Bear eyes and claws" and row["clawsMatched"]!=5:
                raise ValueError("Missing claw matches")
            s=row["strainAtFullLoad"]
            if s["collapsedAfter"]!=0:
                raise ValueError("New collapsed triangles")
            if obj=="Bear eyes and claws" and (abs(s["minAreaRatio"]-1)>1e-6 or abs(s["maxAreaRatio"]-1)>1e-6):
                raise ValueError("Claw rigidity regression")
    return report


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root",type=Path,required=True)
    p.add_argument("--head",required=True)
    p.add_argument("--load",type=float,choices=(0.,1.),required=True)
    args=p.parse_args()
    verify(args.root,args.head,args.load)
    print("Verified exact-head evidence inventory and rest-space measurements")
