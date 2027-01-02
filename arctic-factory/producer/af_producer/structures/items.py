"""Items: the objects that items.json makes from the families. To add one, add an entry there; no code is needed.

    "cone": {"family": "cone", "title": "Traffic cone", "height": 0.5, "each": {"colour": ["orange", "blue"]}},
    "boulder": {"family": "boulder", "title": "Boulder", "size": 1.8, "variants": 3}

`each` makes one item for every value of one option (cone_orange, cone_blue), `variants` makes that many of different
chance (boulder_a, boulder_b, boulder_c); together they multiply. All other keys but `family` and `title` are options of the family.

    python -m af_producer.structures.items [--use racing] [--family boulder] [--families]
"""
import argparse
import json
import re
from functools import lru_cache, partial
from pathlib import Path
from . import camp, course, icework, plants, roads, rocks, ruins, station  # noqa: F401  they register their families
from .design import Defined
from .families import FAMILIES, USES, check
from .kit import Part

FILE = Path(__file__).with_name("items.json")
SLUG = re.compile(r"[a-z][a-z0-9_]*")


def expand(table):
    """{asset: {item: entry}} to {asset: [(Part, Family, options)]}; refuses whatever a family cannot draw."""
    result, taken = {}, set()
    for asset, entries in table.items():
        made = result[asset] = []
        for name, entry in entries.items():
            entry = dict(entry); where = f"{asset}/{name}"
            if entry == {"defined": True}:                      # a YAML definition makes it, and it keeps its place in the order
                taken.add(name); made.append((Defined(name), None, {}))
                continue
            try:
                f, title = FAMILIES[entry.pop("family")], entry.pop("title")
            except KeyError as missing:
                raise ValueError(f"{where}: no family or title {missing}") from None
            each, count = entry.pop("each", {}), entry.pop("variants", 1)
            if len(each) > 1 or set(each) & set(entry) or not all(each.values()) or type(count) is not int or not 1 <= count <= 26:
                raise ValueError(f"{where}: each takes one option that is not set elsewhere, with its values, and variants a number from 1 to 26")
            (option, values), = each.items() or ((None, [None]),)
            for value in values:
                options = {**entry, **({option: value} if option else {})}
                for n, v in options.items():
                    try:
                        check(f, n, v)
                    except ValueError as error:
                        raise ValueError(f"{where}: {error}") from None
                for i in range(count):
                    slug = name + (f"_{value}".replace(".", "p").lower() if option else "") + (f"_{chr(97 + i)}" if count > 1 else "")
                    if not SLUG.fullmatch(slug) or slug in taken:
                        raise ValueError(f"{where}: {slug} is taken or not a name of a-z, 0-9 and _")
                    taken.add(slug)
                    full = title + (f", {option} {value}" if option else "") + (f", {chr(97 + i)}" if count > 1 else "")
                    made.append((Part(slug, full, f.kind, partial(f.make, **options), f.snow, f.material, f.rests, f.dry), f, options))
    return result


@lru_cache(1)
def _expanded():
    return expand(json.loads(FILE.read_text(encoding="utf-8")))


@lru_cache(1)
def all_items():
    return {asset: [item for item in made if item[1]] for asset, made in _expanded().items()}


def parts(asset):
    """With a Defined where a YAML definition makes the part; assets.parts_of fills those in."""
    return tuple(part for part, _, _ in _expanded()[asset])


def main(argv=None):
    ap = argparse.ArgumentParser(prog="af_producer.structures.items", description="List the items of the Factory, or the families they are made from.")
    ap.add_argument("--use", choices=USES, help="only what suits this kind of game")
    ap.add_argument("--family", choices=sorted(FAMILIES))
    ap.add_argument("--families", action="store_true", help="families and their options instead of items")
    a = ap.parse_args(argv)
    fits = lambda f: (not a.use or a.use in f.uses) and (not a.family or f.name == a.family)
    if a.families:
        for f in filter(fits, FAMILIES.values()):
            print(f"{f.name}: {f.title} ({', '.join(f.uses)})")
            for n, (allowed, default) in f.options.items():
                print(f"    {n} = {json.dumps(default)}: {allowed if allowed == 'colour' else 'true or false' if allowed is bool else ' | '.join(allowed) if isinstance(allowed[0], str) else f'{allowed[0]} to {allowed[1]}'}")
        return 0
    count = 0
    for asset, made in all_items().items():
        for part, f, _ in made:
            if fits(f):
                count += 1; print(f"{asset}/{part.name}: {part.title} ({', '.join(f.uses)})")
    print(f"{count} items")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
