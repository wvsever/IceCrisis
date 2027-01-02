"""What a generator declares and what it receives. Python says how a structure is built, YAML says what it looks like.

    @component("bollard", height=Number(.2, 1.2, .5), finish=Material("steel"))
    def bollard(k, c, materials):                    # drawn in the frame of the component
        k.cylinder((0, 0, 0), (0, c.height, 0), .15, *c.finish)

    @generator("quay", parameters=dict(length=Number(4, 80), roof=Group(pitch=Number(10, 60, 35))),
               materials=dict(steel=Finish("metal", (.6, .6, .6), .3)), components=("bollard",), hosts=("front", "back"), check=fits)
    def quay(k, parameters, components, materials):  # once for each level of detail, always with the same design
        k.box((0, 0, 0), (parameters.length, 2, 6), *materials.steel)
        place(k, components, materials)

Generators live in generators/, one module for a family; definitions.py finds them there. A field without a default must be given
by the definition. `check(parameters, components, materials)` yields a sentence for everything that does not fit together.
"""
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any, Callable, NamedTuple
import numpy as np
from .families import COLOUR, PALETTE, USES
from .kit import MATERIAL, Part
from .surfaces import INDEX

NEEDED = object()                                               # no default: the definition must give it
COMMON = ("id", "type", "host", "position", "rotation", "repeat", "present", "components", "assembly", "definition")     # fields of every component


class Finish(NamedTuple):
    """Goes into any Kit call as `*finish`."""
    surface: str
    tint: tuple = (1.0, 1.0, 1.0)
    wear: float = .2


class Settings(Mapping):
    """Read-only mapping whose names are attributes too."""
    __slots__ = ("_values",)

    def __init__(self, values):
        object.__setattr__(self, "_values", dict(values))

    def __getattr__(self, name):
        try:
            return self._values[name]
        except KeyError:
            raise AttributeError(f"no {name!r}; there is {', '.join(self._values)}") from None

    def __setattr__(self, name, value):
        raise AttributeError("a design does not change while it is drawn")

    def __getitem__(self, name): return self._values[name]
    def __iter__(self): return iter(self._values)
    def __len__(self): return len(self._values)
    def __repr__(self): return f"{type(self).__name__}({self._values})"
    def __hash__(self): return hash(tuple(self._values.items()))
    def __reduce__(self): return type(self), (self._values,)


class Component(Settings):
    """`id`, `type`, `host` (or None), `position` in metres, `rotation` (yaw, pitch, roll) in degrees, and the settings of its type."""


# ---- fields ----------------------------------------------------------------------------------------------------------------
@dataclass(frozen=True)
class Number:
    """A float, whatever way the YAML writes it: 24 arrives as 24.0."""
    low: float
    high: float
    default: Any = NEEDED
    unit: str = "metres"

    def schema(self): return {"type": "number", "minimum": self.low, "maximum": self.high, "description": self.unit}
    def read(self, value, finish): return float(value)


@dataclass(frozen=True)
class Whole:
    low: int
    high: int
    default: Any = NEEDED

    def schema(self): return {"type": "integer", "minimum": self.low, "maximum": self.high}
    def read(self, value, finish): return int(value)


@dataclass(frozen=True)
class Flag:
    default: Any = NEEDED

    def schema(self): return {"type": "boolean"}
    def read(self, value, finish): return value


class Choice:
    def __init__(self, *names, default=NEEDED):
        self.names, self.default = names, default

    def schema(self): return {"enum": list(self.names)}
    def read(self, value, finish): return value


@dataclass(frozen=True)
class Text:
    default: Any = NEEDED
    pattern: str = r"^[^\n]{0,200}$"

    def schema(self): return {"type": "string", "pattern": self.pattern}
    def read(self, value, finish): return value


@dataclass(frozen=True)
class Colour:
    """A name from PALETTE or an sRGB triple from 0 to 1; arrives as a triple."""
    default: Any = NEEDED

    def schema(self): return {"anyOf": [{"enum": list(PALETTE)}, {"type": "array", "minItems": 3, "maxItems": 3, "items": {"type": "number", "minimum": 0, "maximum": 1}}]}
    def read(self, value, finish): return tuple(float(x) for x in (PALETTE[value] if isinstance(value, str) else value))


@dataclass(frozen=True)
class Material:
    """A finish of one component: a material slot of the generator, a named finish, or a mapping of FINISH_SCHEMA. `default` names a slot."""
    default: Any = NEEDED

    def schema(self): return FINISH_SCHEMA
    def read(self, value, finish): return finish(value)


@dataclass(frozen=True)
class List:
    """A tuple of `item`, also of lists or groups: points, sizes per level of detail, joint lines."""
    item: Any
    least: int = 0
    most: int = 500
    default: Any = NEEDED

    def schema(self): return {"type": "array", "minItems": self.least, "maxItems": self.most, "items": self.item.schema()}
    def read(self, value, finish): return tuple(self.item.read(x, finish) for x in value)


class Group:
    """Nested settings. They merge one by one when a definition extends another; lists are replaced whole.

    `optional=True`: the group is None when it is left out or switched off with `false`."""
    def __init__(self, optional=False, **fields):
        self.fields, self.optional, self.default = fields, optional, None if optional else {}

    def schema(self):
        full = object_schema(self.fields)
        return {"anyOf": [{"const": False}, full]} if self.optional else full

    def read(self, value, finish): return None if value is False else read_fields(self.fields, value, finish)


def Point(default=NEEDED, size=3, reach=1000.0):
    return List(Number(-reach, reach), size, size, default)


SHIFTS = dict(hue=Number(-180, 180, 0.0, "degrees around the colour circle"), saturation=Number(0, 3, 1.0, "factor"), brightness=Number(.2, 3, 1.0, "factor"))
FINISH_SCHEMA = {"anyOf": [{"type": "string", "pattern": "^[a-z][a-z0-9-]*$"},
                           {"type": "object", "additionalProperties": False, "properties": {
                               "finish": {"type": "string", "pattern": "^[a-z][a-z0-9-]*$"}, "surface": {"enum": list(INDEX)},
                               "tint": Colour().schema(), "wear": {"type": "number", "minimum": 0, "maximum": 1}, **{n: f.schema() for n, f in SHIFTS.items()}}}]}

# What every structure can set beside its parameters, whatever its generator. Both work on the finished geometry: see reshaped and recoloured.
SHAPE = dict(scale=Number(.5, 2, 1.0, "factor"), stretch=List(Number(.5, 2, unit="factor"), 3, 3, (1.0, 1.0, 1.0)), mirror=Flag(False),
             lean=Number(0, 30, 0.0, "degrees"), leanTowards=Number(-360, 360, 0.0, "degrees"))
LOOK = dict(**SHIFTS, wear=Number(-1, 1, 0.0, "added"), snow=Number(0, 3, 1.0, "factor"))
UNPAINTED = tuple(INDEX[n] for n in ("glass", "snow", "ice", "solar"))


def shifted(rgb, hue=0.0, saturation=1.0, brightness=1.0):
    """sRGB colours (..., 3) moved around the colour circle, then made more or less vivid and light. Grey stays grey."""
    rgb = np.asarray(rgb, np.float64); high, low = rgb.max(-1, keepdims=True), rgb.min(-1, keepdims=True); span = high - low
    safe = np.where(span > 0, span, 1); red, green, blue = np.split((high - rgb) / safe, 3, -1); r, g, _ = np.split(rgb, 3, -1)
    h = np.where(r == high, blue - green, np.where(g == high, 2 + red - blue, 4 + green - red)) / 6 + hue / 360
    s = np.clip(span / np.where(high > 0, high, 1) * saturation, 0, 1); v = np.clip(high * brightness, 0, 1)
    wave = np.clip(np.abs((h + np.array([0, 2, 1]) / 3) % 1 * 6 - 3) - 1, 0, 1)
    return v * (1 - s + s * wave)


def reshaped(chunks, shape, frame):
    """Kit chunks scaled, stretched, mirrored and leant, in this order, about the origin of `frame`. What is straight stays straight."""
    size = np.diag(shape.scale * np.asarray(shape.stretch) * ((-1 if shape.mirror else 1), 1, 1))
    lean, way = np.tan(np.radians(shape.lean)), np.radians(shape.leanTowards); slope = np.eye(3)
    slope[0, 1], slope[2, 1] = -lean * np.sin(way), -lean * np.cos(way)     # 0 is the front, -Z, and it turns like yaw
    a = frame[:3, :3] @ slope @ size @ np.linalg.inv(frame[:3, :3]); origin = frame[:3, 3]; back = np.linalg.inv(a)
    made = []
    for p, n, uv, tint, surface, snow, tri in chunks:
        q = (p - origin) @ a.T + origin; n = n @ back; n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
        made.append((q, n, uv * _spread(p, q, uv, tri), tint, surface, snow, tri[:, ::-1] if shape.mirror else tri))
    return made


def _spread(old, new, uv, tri):
    """How much longer the surface got along U and along V, so that boards and bricks keep their size."""
    (u1, v1), (u2, v2) = (uv[tri[:, 1]] - uv[tri[:, 0]]).T, (uv[tri[:, 2]] - uv[tri[:, 0]]).T
    det = u1 * v2 - u2 * v1; safe = np.where(np.abs(det) > 1e-12, det, np.inf)[:, None]; length = []
    area = np.linalg.norm(np.cross(old[tri[:, 1]] - old[tri[:, 0]], old[tri[:, 2]] - old[tri[:, 0]]), axis=1)
    for p in (old, new):
        e1, e2 = p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]]
        length.append([(np.linalg.norm(x / safe, axis=1) * area).sum() for x in (e1 * v2[:, None] - e2 * v1[:, None], e2 * u1[:, None] - e1 * u2[:, None])])
    before, after = length
    return np.array([b / a if a > 0 else 1.0 for a, b in zip(before, after)])


def recoloured(chunks, look, paint=True):
    """Kit chunks with all paint shifted. Glass, ice, snow and solar cells keep their colour; without `paint` only the snow changes."""
    made = []
    for p, n, uv, tint, surface, snow, tri in chunks:
        if paint and surface[0] not in UNPAINTED:
            tint = np.column_stack([shifted(tint[:, :3], look.hue, look.saturation, look.brightness), np.clip(tint[:, 3] + look.wear, 0, 1)])
        made.append((p, n, uv, tint, surface, snow * look.snow, tri))
    return made


def object_schema(fields, **more):
    return {"type": "object", "additionalProperties": False, "properties": {**more, **{n: f.schema() for n, f in fields.items()}},
            "required": [n for n, f in fields.items() if f.default is NEEDED]}


def read_fields(fields, values, finish):
    """Checked values in the order in which the fields were declared, with defaults where the definition is silent."""
    made = {}
    for name, field in fields.items():
        value = values.get(name, field.default)
        made[name] = None if value is None else field.read(value, finish)
    return Settings(made)


# ---- registry --------------------------------------------------------------------------------------------------------------
@dataclass(frozen=True)
class ComponentType:
    name: str
    fields: dict
    draw: Callable | None = None    # draw(kit, component, materials); None if only its generator can draw it
    hosts: tuple = ()               # places on it that carry others, such as "front": they say host: ID.front
    coarsest: int = 2               # not drawn by `place` at coarser levels of detail than this


@dataclass(frozen=True)
class Generator:
    name: str
    make: Callable                  # make(kit, parameters, components, materials)
    fields: dict
    materials: dict                 # slot: its Finish unless the definition says otherwise, or the name of a slot before it that it then follows
    components: dict                # type name: ComponentType
    hosts: Any                      # names, or hosts(parameters) that returns them
    check: Callable | None
    version: int                    # raise it when the same design is to look different
    part: dict                      # kind, snow, material, rests, dry of the Part; a definition may set them as well
    uses: tuple
    module: str


COMPONENTS, GENERATORS = {}, {}


def component(name, *, hosts=(), coarsest=2, **fields):
    """Register a reusable component. Without a drawing function of its own: component_type."""
    def register(draw):
        if name in COMPONENTS:
            raise TypeError(f"component {name} is registered twice")
        COMPONENTS[name] = component_type(name, draw, hosts=hosts, coarsest=coarsest, **fields)
        return draw
    return register


def component_type(name, draw=None, *, hosts=(), coarsest=2, **fields):
    """A component that only the generator listing it knows; another generator may have another one of that name."""
    if set(fields) & set(COMMON) or name in ("group", "structure"):
        raise TypeError(f"component {name}: reserved name among {sorted(fields)}")
    return ComponentType(name, fields, draw, tuple(hosts), coarsest)


def generator(name, *, parameters, materials=None, components=(), hosts=(), check=None, version=1, uses=(),
              kind="land", snow=1.0, material=MATERIAL, rests=False, dry=False):
    def register(make):
        if name in GENERATORS or not set(uses) <= set(USES):
            raise TypeError(f"generator {name} is registered twice, or has an unknown use")
        slots = list(materials or {})
        for i, slot in enumerate(slots):
            if isinstance(materials[slot], str) and materials[slot] not in slots[:i]:
                raise TypeError(f"generator {name}: material {slot} follows {materials[slot]!r}, which is no slot before it")
        types = [COMPONENTS[c] if isinstance(c, str) else c for c in components]
        GENERATORS[name] = Generator(name, make, parameters, dict(materials or {}), {t.name: t for t in types}, hosts, check, version,
                                     dict(kind=kind, snow=snow, material=material, rests=rests, dry=dry), tuple(uses), make.__module__)
        return make
    return register


def from_family(f):
    """A family of items.json as the generator `family-NAME`, so that definitions can extend and vary it: its options are the parameters."""
    def field(allowed, default):
        if allowed is bool:
            return Flag(default)
        if allowed == COLOUR or isinstance(allowed[0], str):    # a family takes the name of a colour
            return Choice(*(PALETTE if allowed == COLOUR else allowed), default=default)
        return (Whole if all(isinstance(x, int) for x in allowed) else Number)(*allowed, default)
    name = f"family-{f.name.replace('_', '-')}"
    GENERATORS[name] = Generator(name, lambda k, parameters, components, materials: f.make(k, **parameters), {n: field(*option) for n, option in f.options.items()},
                                 {}, {}, (), None, 1, dict(kind=f.kind, snow=f.snow, material=f.material, rests=f.rests, dry=f.dry), f.uses, f.make.__module__)


class Defined(str):
    """Stands in PARTS of a generator module for a part that a YAML definition makes now, so that the order of parts stays."""
    @property
    def name(self): return str(self)


@dataclass(frozen=True)
class Design:
    """A resolved definition: complete, checked, and the same for all levels of detail."""
    id: str
    title: str
    generator: Generator
    parameters: Settings
    components: tuple               # of Component, in drawing order
    materials: Settings
    asset: str
    part: str
    options: dict                   # of Part
    record: dict                    # canonical data: what the cache key and the provenance hold
    sources: tuple = ()             # files it was resolved from, relative to definitions/
    inner: tuple = ()               # (Component, Design) of every `structure` component
    shape: Settings | None = None   # SHAPE and LOOK, if they change anything
    look: Settings | None = None

    def draw(self, k):
        first = len(k.chunks)
        self._draw(k)
        if self.shape:
            k.chunks[first:] = reshaped(k.chunks[first:], self.shape, k.m)
        if self.look:
            k.chunks[first:] = recoloured(k.chunks[first:], self.look, self.options["material"] == MATERIAL)

    def _draw(self, k):
        types = self.generator.components
        k.types = types
        self.generator.make(k, self.parameters, self.components, self.materials)
        for c, design in self.inner:
            name, k.name = k.name, f"{k.name}/{c.id}"           # its chance differs from that of its neighbours
            try:
                with at(k, c):
                    design.draw(k)
            finally:
                k.name, k.types = name, types

    def modules(self):
        return {self.generator.module}.union(*(d.modules() for _, d in self.inner))

    def as_part(self):
        return Part(self.part, self.title, make=self.draw, design=self, **self.options)


READING = []                                                    # what the part that is being drawn said it reads; see definitions.resolve


def at(k, c):
    """The frame of a component: `with at(k, c): ...`."""
    return k.at(c.position, *c.rotation)


def place(k, components, materials, types=None):
    """Draw components with the functions of their types, each in its own frame, in the order of the definition."""
    types = types or k.types
    for c in components:
        t = types[c.type]
        if t.draw is None:
            raise TypeError(f"component type {c.type} has no drawing function; its generator must draw it")
        if k.detail <= t.coarsest:
            with at(k, c):
                t.draw(k, c, materials)
