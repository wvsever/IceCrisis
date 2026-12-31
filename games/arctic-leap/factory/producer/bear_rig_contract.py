"""Moved to 3d-factory/producer/bear_rig_contract.py. This file only forwards old review scripts to it (AF-R01)."""
import importlib.util
from pathlib import Path
import runpy
import sys

HERE = Path(__file__).resolve()
NEW = HERE.parents[4] / "3d-factory/producer/bear_rig_contract.py"
# After the folders of the caller, so that its own modules keep winning.
sys.path.append(str(NEW.parent))
if __name__ == "__main__":
    runpy.run_path(str(NEW), run_name="__main__")
else:
    spec = importlib.util.spec_from_file_location(__name__, NEW)
    sys.modules[__name__] = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(sys.modules[__name__])
