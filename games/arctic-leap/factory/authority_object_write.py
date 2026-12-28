#!/usr/bin/env python3
"""Trusted operator-only immutable object creation/read child; no ref mutation."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
from authority_object_remote import main
if __name__=="__main__":
    main(allow_write=True)
