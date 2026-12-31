"""Moved to 3d-factory/pb11_qualify_assembly.py. This file only forwards old review scripts to it (AF-R01)."""
import importlib.util
import os
from pathlib import Path
import runpy
import sys

HERE = Path(__file__).resolve()
NEW = HERE.parents[3] / "3d-factory/pb11_qualify_assembly.py"
# After the folders of the caller, so that its own modules keep winning.
sys.path.append(str(NEW.parent))
# The old review workflows install the glTF validator next to this file.
os.environ["NODE_PATH"] = os.pathsep.join(filter(None, (str(HERE.parent / "node_modules"), os.environ.get("NODE_PATH"))))
if __name__ == "__main__":
    runpy.run_path(str(NEW), run_name="__main__")
else:
    spec = importlib.util.spec_from_file_location(__name__, NEW)
    sys.modules[__name__] = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(sys.modules[__name__])
