"""Distinct RGBA atlas cells in an isolated synthetic scene fixture."""
import hashlib
import json
import struct
import subprocess
import sys
import zlib
from pathlib import Path
sys.path.append(str(Path(__file__).resolve().parent / "release"))  # dormant release code
from test_integrated_lifecycle import fixture

HERE=Path(__file__).resolve().parent

def effect_fixture(asset):
    _,files=fixture(asset)
    m=json.loads(files["candidate.json"])
    m["layout"]=dict(columns=2,rows=2,frames=4,fps=3)
    palette={"foam":((20,240,230),(40,180,255),(100,255,255),(30,130,220)),
             "snow-particles":((255,250,240),(255,210,120),(230,240,255),(180,210,255)),
             "splash":((255,30,30),(255,80,10),(220,40,130),(255,180,30))}[asset]
    def chunk(kind,data):
        return struct.pack(">I",len(data))+kind+data+struct.pack(">I",zlib.crc32(kind+data))
    scan=bytearray()
    for y in range(32):
        scan.append(0)
        for x in range(32):
            index=(y//16)*2+x//16
            dx,dy=x%16-7.5,y%16-7.5
            alpha=255 if dx*dx+dy*dy<=36 else 0
            scan.extend((*palette[index],alpha))
    data=(b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",32,32,8,6,0,0,0))
          +chunk(b"IDAT",zlib.compress(scan))+chunk(b"IEND",b""))
    for entry in m["files"]:
        for key in ("runtime","source"):
            path=entry[key]["path"]
            files[path]=data
            entry[key]["sha256"]=hashlib.sha256(data).hexdigest()
    m["revision"]=subprocess.check_output(["node","-e",
        "const fs=require('fs');process.stdout.write(require('./validate.cjs').revision(JSON.parse(fs.readFileSync(0,'utf8'))));"],
        cwd=HERE,input=json.dumps(m).encode()).decode()
    files["candidate.json"]=json.dumps(m).encode()
    return m["revision"],files
