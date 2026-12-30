"""Scene composer: reviewed layout plus built assets in, immutable descriptors out."""
import sys
from pathlib import Path

_CONTRACTS = str(Path(__file__).resolve().parents[2] / "contracts")
if _CONTRACTS not in sys.path:
    sys.path.insert(0, _CONTRACTS)
