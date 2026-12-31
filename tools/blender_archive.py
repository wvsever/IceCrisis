"""Bounded Blender archive acquisition; never extract or execute unverified bytes."""
import argparse
import hashlib
from pathlib import Path
import re
import subprocess
import tempfile

SOURCES = ("https://download.blender.org/release/Blender4.5",
           "https://mirror.blender.org/release/Blender4.5")

def sha256(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f,"sha256").hexdigest()

def download(url,path):
    subprocess.run(["curl","--fail","--location","--proto","=https",
                    "--proto-redir","=https","--connect-timeout","15",
                    "--max-time","180","--max-filesize","1000000000",
                    "--output",str(path),url],check=True,timeout=195)

def acquire(version,expected,output,fetch=download):
    if not re.fullmatch(r"4\.5\.[0-9]+",version) or not re.fullmatch(r"[a-f0-9]{64}",expected):
        raise ValueError("Invalid pinned Blender version or digest")
    output=Path(output)
    if output.exists():
        if sha256(output)!=expected:
            raise ValueError("Existing Blender archive checksum mismatch")
        return "verified-existing"
    archive=f"blender-{version}-linux-x64.tar.xz"
    for source in SOURCES:
        with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
            candidate=Path(tmp)/archive
            try:
                fetch(source+"/"+archive,candidate)
            except (subprocess.SubprocessError,OSError):
                print("Blender download failed from "+source,flush=True)
                continue
            if sha256(candidate)!=expected:
                # A successful download with wrong bytes is an integrity
                # incident, not permission to silently use another artifact.
                raise ValueError("Downloaded Blender archive checksum mismatch")
            candidate.replace(output)
            print("Verified Blender archive from "+source,flush=True)
            return source
    raise RuntimeError("All bounded Blender download sources unavailable")

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--version",required=True)
    parser.add_argument("--sha256",required=True)
    parser.add_argument("--output",required=True,type=Path)
    args=parser.parse_args()
    acquire(args.version,args.sha256,args.output)

if __name__=="__main__":
    main()
