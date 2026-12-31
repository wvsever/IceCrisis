"""Build the isolated DEV variant using the unchanged v1 diagnostic profile."""
import argparse
import json
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
PROJECT = next(p for p in HERE.parents if p.name == "arctic-leap")
V1 = HERE.parent/"groom-review-v1"
sys.path.insert(0,str(V1))
sys.path.insert(0,str(PROJECT.parents[1]/"3d-factory/producer"))
# Blender -P does not automatically add the script directory to sys.path.
sys.path.insert(0,str(HERE))
from card_profile import wrap
from review_contract import require, sha, verify

VARIANT = "pb08-finer-cards-v2"


def check(root, head):
    report = verify(root, head)
    require(report.get("variant") == VARIANT, "Wrong grooming variant")
    require(report.get("variantSources") == {
        p.name: sha(p) for p in sorted(HERE.glob("*.py"))
    }, "Variant source identity mismatch")
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expected-head",required=True)
    parser.add_argument("--out",required=True,type=Path)
    parser.add_argument("--verify",action="store_true")
    args = parser.parse_args(sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else sys.argv[1:])
    if args.verify:
        check(args.out,args.expected_head)
        return
    import bear_coat
    import build_review
    bear_coat.card_rows = wrap(bear_coat.card_rows)
    # That script is kept as it was run, with the old place of the factory.
    build_review.PRODUCER = PROJECT.parents[1]/"3d-factory/producer"
    build_review.main()
    path = args.out/"report.json"
    report = json.loads(path.read_text())
    report["variant"] = VARIANT
    report["variantSources"] = {p.name:sha(p) for p in sorted(HERE.glob("*.py"))}
    path.write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
    check(args.out,args.expected_head)


if __name__ == "__main__":
    main()
