"""Families: one generator for a whole kind of object. items.json turns them into items.

    @family("Traffic cone", ("racing",), rests=True, height=(.3, 1.2), colour=COLOUR)
    def cone(k, height=.75, colour="orange"):
        ...

An option is a range (low, high), a tuple of names, a bool, or COLOUR: a name from PALETTE. Its default is that of the
function. Anything else, or a value outside the range, is refused when the items are read.
"""
import inspect
from dataclasses import dataclass
from typing import Any, Callable
from .kit import MATERIAL

COLOUR = "colour"
PALETTE = {
    "red": (.56, .11, .08), "orange": (.82, .31, .07), "yellow": (.82, .61, .12), "green": (.13, .34, .20), "teal": (.06, .31, .36),
    "blue": (.09, .22, .42), "navy": (.06, .10, .19), "white": (.84, .85, .84), "grey": (.44, .46, .48), "black": (.06, .06, .065),
    "sand": (.66, .58, .42), "olive": (.30, .32, .21), "pink": (.74, .26, .40),
}
# What a game may look for. An item lists those of its family.
USES = ("racing", "platformer", "adventure", "puzzle", "survival", "exploration", "settlement", "sports", "boating", "driving")
FAMILIES = {}


@dataclass(frozen=True)
class Family:
    name: str
    title: str
    uses: tuple
    make: Callable                  # make(kit, **options)
    options: dict                   # name: (what is allowed, default)
    kind: str = "land"
    snow: float = 1.0
    material: str = MATERIAL
    rests: bool = False             # lies on the surface instead of reaching into the ground
    dry: bool = False               # on the water, but its top stays dry: see Part


def family(title, uses, *, kind="land", snow=1.0, material=MATERIAL, rests=False, dry=False, **allowed):
    def register(make):
        defaults = {n: p.default for n, p in list(inspect.signature(make).parameters.items())[1:]}
        if defaults.keys() != allowed.keys() or make.__name__ in FAMILIES or not set(uses) <= set(USES):
            raise TypeError(f"family {make.__name__}: options {sorted(defaults)} and {sorted(allowed)}, or a name or use, do not fit")
        FAMILIES[make.__name__] = f = Family(make.__name__, title, tuple(uses), make, {n: (allowed[n], defaults[n]) for n in allowed}, kind, snow, material, rests, dry)
        for n, value in defaults.items():
            check(f, n, value)
        return make
    return register


def check(f: Family, name: str, value: Any) -> None:
    """Refuse an option that the family does not have or cannot draw."""
    if name not in f.options:
        raise ValueError(f"{f.name} has no option {name!r}; it has {', '.join(f.options) or 'none'}")
    allowed = f.options[name][0]
    if allowed is bool:
        good, what = isinstance(value, bool), "true or false"
    elif allowed == COLOUR:
        good, what = isinstance(value, str) and value in PALETTE, "one of " + ", ".join(PALETTE)
    elif isinstance(allowed[0], str):
        good, what = value in allowed, "one of " + ", ".join(allowed)
    else:
        whole = all(isinstance(x, int) for x in allowed)
        good = isinstance(value, int if whole else (int, float)) and not isinstance(value, bool) and allowed[0] <= value <= allowed[1]
        what = f"{'a whole number ' if whole else ''}from {allowed[0]} to {allowed[1]}"
    if not good:
        raise ValueError(f"{f.name}: {name} must be {what}, not {value!r}")
