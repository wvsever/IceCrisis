"""Moved to tools/blender_archive.py. This file only forwards the command line.

Review workflows still call it here. Remove it when none of them names this path (AF-R01, step 7).
"""
from pathlib import Path
import runpy

if __name__ == "__main__":
    runpy.run_path(str(Path(__file__).resolve().parents[3] / "tools" / "blender_archive.py"), run_name="__main__")
