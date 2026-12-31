"""REF-06 offline inspection of an exact staged master; reuse PB-11 rendering."""
import argparse
import hashlib
import json
from pathlib import Path
import struct
import sys
import bpy

ROOT = Path(__file__).resolve().parents[3]
FACTORY = ROOT / "games/arctic-leap/factory"
sys.path.insert(0, str(FACTORY))
import pb11_assemble as producer

def require(ok, message):
    if not ok:
        raise ValueError(message)

def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--input", type=Path, required=True)
    args = p.parse_args(sys.argv[sys.argv.index("--")+1:])
    folder = args.input.resolve()
    require(not folder.is_relative_to(ROOT), "External review folder required")
    identity = json.loads((folder/"identity.json").read_text())
    revision = identity["candidateRevision"]
    require(len(revision)==64 and all(c in "0123456789abcdef" for c in revision), "Invalid revision")
    source = folder/revision/"master.blend"
    runtime = folder/revision/"model.glb"
    require(source.is_file() and not source.is_symlink() and source.resolve()==source, "Unsafe source")
    require(sha(source)==identity["source"]["sha256"] and sha(runtime)==identity["runtime"]["sha256"], "Input hash mismatch")
    require(tuple(bpy.app.version)==(4,5,14), "Use pinned Blender")
    require(bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False, use_scripts=False)=={"FINISHED"}, "Master open failed")
    producer.RENDER_MODES = ("cards-on","cards-off","clay")
    result = producer.render_matched(folder)
    names = {f"{view}-{mode}.png" for view in producer.RENDER_FILES for mode in producer.RENDER_MODES}
    require(set(result["files"])==names, "Incomplete original render set")
    for name in names:
        image=folder/"renders"/name
        with image.open("rb") as stream:
            prefix=stream.read(24)
        require(prefix[:8]==b"\x89PNG\r\n\x1a\n" and prefix[12:16]==b"IHDR" and struct.unpack(">II",prefix[16:24])==(512,512), "Invalid PNG")
        require(sha(image)==result["files"][name]["sha256"], "Render hash mismatch")
    require(sha(source)==identity["source"]["sha256"] and sha(runtime)==identity["runtime"]["sha256"], "Original changed")
    result.update(identity=identity, blender=bpy.app.version_string, sourceKind="original registered editable DEV master",
                  artisticAcceptance=False,runtimeAcceptance=False,published=False)
    with (folder/"render-evidence.json").open("x") as stream:
        json.dump(result,stream,indent=2,allow_nan=False)

if __name__=="__main__":
    main()
