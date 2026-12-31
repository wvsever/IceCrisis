"""Review the cumulative isolated v2 card and v3 regional length profiles."""
import argparse
import json
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
PROJECT = next(p for p in HERE.parents if p.name == "arctic-leap")
V1 = HERE.parent/"groom-review-v1"
V2 = HERE.parent/"finer-cards-v2"
sys.path.insert(0,str(V1))
sys.path.insert(0,str(V2))
sys.path.insert(0,str(PROJECT.parents[1]/"3d-factory/producer"))
sys.path.insert(0,str(HERE))
from card_profile import wrap as wrap_cards
from length_profile import wrap as wrap_lengths
from review_contract import require, sha, verify

VARIANT = "pb08-compact-regions-v3"


def variant_sources():
    paths = list(HERE.glob("*.py"))+[V2/"card_profile.py"]
    return {str(p.relative_to(PROJECT)): sha(p) for p in sorted(paths)}


def check(root, head):
    report = verify(root, head)
    require(report.get("variant") == VARIANT, "Wrong grooming variant")
    require(report.get("variantSources") == variant_sources(), "Variant source identity mismatch")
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
    bear_coat.card_rows = wrap_cards(bear_coat.card_rows)
    bear_coat.fur_length = wrap_lengths(bear_coat.fur_length,bear_coat.regions)
    # That script is kept as it was run, with the old place of the factory.
    build_review.PRODUCER = PROJECT.parents[1]/"3d-factory/producer"
    build_review.main()
    path = args.out/"report.json"
    report = json.loads(path.read_text())
    report["variant"] = VARIANT
    report["variantSources"] = variant_sources()
    path.write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
    check(args.out,args.expected_head)


if __name__ == "__main__":
    main()
