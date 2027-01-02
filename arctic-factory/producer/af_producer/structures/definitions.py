"""Structure definitions: from the YAML files in definitions/ to designs that the generators draw.

    python -m af_producer.structures.definitions list [--asset AF-HOUSE-001] | check [--levels] | show ID | dependents ID-OR-FILE | generators [NAME]

Order of precedence, later wins: defaults of the generator, then for each definition from the base down its style and its own
values, then the sampled fields of a variant. Mappings merge, everything else is replaced. docs/structure-definitions.md has the rules.
"""
import argparse
import copy
import functools
import hashlib
import importlib
import json
import marshal
import math
import sys
from pathlib import Path
import numpy as np
from . import design as d
from .families import PALETTE
from .kit import LEVELS, Kit, _samples
from .surfaces import INDEX
from ..yaml_safe import DefinitionError, load

FACTORY = Path(__file__).resolve().parents[3]
if str(FACTORY / "contracts") not in sys.path:
    sys.path.append(str(FACTORY / "contracts"))
from af_contracts import canonical, schema  # noqa: E402
from af_contracts.errors import ContractError  # noqa: E402

ROOT = FACTORY / "definitions"                                  # not written as one path, or every cached part would depend on every file
LONGEST_CHAIN, MOST_COMPONENTS, ATTEMPTS = 8, 2000, 50
LAYER = ("parameters", "materials", "components", "changes")
WHOLE = ("materials", "parameters", "shape", "look")
LOOSE = (INDEX["snow"], INDEX["ice"])                       # drifts and icicles may end elsewhere at another level of detail
BUILT_IN = ("group", "structure")


class Misfit(DefinitionError):
    """The check of a generator refused a design whose single values are all allowed."""


@functools.cache
def _schema():
    return canonical.read_json(ROOT / "structure-definition.schema.json")


def _check(value, form, where, root=None):
    try:
        canonical.serialize(value)
        schema.check(value, form, root or form, "$")
    except ContractError as error:
        raise DefinitionError(f"{where}: {str(error).replace('$.', '').replace('$: ', '')}") from None


@functools.lru_cache(1024)
def _read(data, name):
    """One checked file, marshalled: reading YAML is slow, every library of a process reads the same files, and each must get its own copy."""
    raw = load(data, name)
    kind = raw.get("kind", "structure") if isinstance(raw, dict) else None
    if kind not in ("structure", "style", "assembly", "finishes", "palette", "collection"):
        raise DefinitionError(f"{name}: not a definition; kind is structure, style, assembly, finishes, palette or collection")
    _check(raw, _schema()["$defs"][kind], name, _schema())
    return marshal.dumps(raw)


@functools.cache
def generators():
    """All generators, by name. Every module in generators/ is loaded; each registers its own."""
    for path in sorted(Path(__file__).with_name("generators").glob("*.py")):
        if path.stem != "__init__":
            importlib.import_module(f"{__package__}.generators.{path.stem}")
    return d.GENERATORS


def merged(old, new):
    """Mappings merge key by key; anything else in `new` replaces what was there."""
    if not (isinstance(old, dict) and isinstance(new, dict)):
        return copy.deepcopy(new)
    return {**old, **{k: merged(old[k], v) if k in old else copy.deepcopy(v) for k, v in new.items()}}


def painted(old, new):
    """Materials merge like other mappings, and {wear: 0.5} over the name of a finish changes that finish."""
    named = {slot: {"finish": old[slot]} for slot, value in new.items() if isinstance(value, dict) and isinstance(old.get(slot), str)}
    return merged({**old, **named}, new)


def _find(components, path, where):
    """(list, index) of the component with this ID; those in an inline group are GROUP.ID."""
    for i, c in enumerate(components):
        if c["id"] == path:
            return components, i
        if path.startswith(c["id"] + ".") and "components" in c:
            return _find(c["components"], path[len(c["id"]) + 1:], where)
    raise DefinitionError(f"{where}: there is no component {path!r}; there is {', '.join(c['id'] for c in components) or 'none'}")


def changed(components, changes, where):
    """The inherited components after `changes`; order stays, and added ones go last or next to `before` or `after`."""
    components = copy.deepcopy(components)
    for path in changes.get("remove", []):
        items, i = _find(components, path, where)
        del items[i]
    for path, settings in changes.get("set", {}).items():
        items, i = _find(components, path, where)
        if {"id", "type"} & set(settings):
            raise DefinitionError(f"{where}: changes.set.{path}: id and type cannot change; remove the component and add another")
        items[i] = merged(items[i], settings)
    for item in changes.get("add", []):
        item = copy.deepcopy(item); places = [(side, item.pop(side)) for side in ("before", "after") if side in item]
        if len(places) > 1:
            raise DefinitionError(f"{where}: changes.add.{item['id']}: before or after, not both")
        items, i = components, len(components)
        for side, path in places:
            items, i = _find(components, path, where); i += side == "after"
        items.insert(i, item)
    return components


def _unit(*key):
    """Number in [0, 1) that depends on the key only: another field or a higher count leaves every other number as it was."""
    return int.from_bytes(hashlib.sha256("|".join(map(str, key)).encode()).digest()[:6], "big") / 2 ** 48


def _plain(value):
    if isinstance(value, d.Settings):
        return {k: _plain(v) for k, v in value.items()}
    return [_plain(v) for v in value] if isinstance(value, tuple) else value


class Library:
    """All definitions below one directory."""
    def __init__(self, root=ROOT):
        self.root, self.raw, self.file, self.finishes = Path(root), {}, {}, {}
        for path in sorted(self.root.rglob("*.y*ml")):
            name = path.relative_to(self.root).as_posix()
            if path.suffix != ".yaml":
                raise DefinitionError(f"{name}: definitions end in .yaml")
            raw = marshal.loads(_read(path.read_bytes(), name)); kind = raw.get("kind", "structure")
            self._add({"kind": kind, **raw}, name)
            for label, body in raw.get("variations", {}).items():       # a named variation is a definition that extends this one
                title = {"title": f"{raw['title']}, {label}"} if "title" in raw else {}
                own = {"kind": kind, "id": f"{raw['id']}-{label}", "extends": raw["id"], **title, **body}
                _check(own["id"], {"$ref": "#/$defs/id"}, name, _schema()); self._add(own, name)
            for label, value in raw.get("finishes", {}).items():
                if label in self.finishes:
                    raise DefinitionError(f"{name}: finish {label} exists already in {self.finishes[label][1]}")
                self.finishes[label] = value, name

    def _add(self, raw, name):
        if raw["id"] in self.raw:
            raise DefinitionError(f"{name}: id {raw['id']} exists already in {self.file[raw['id']]}")
        self.raw[raw["id"]], self.file[raw["id"]] = raw, name

    def get(self, name, kind, where):
        raw = self.raw.get(name)
        if raw is None or raw["kind"] != kind:
            raise DefinitionError(f"{where}: there is no {kind} {name!r}")
        return raw

    # ---- inheritance ---------------------------------------------------------------------------------------------------
    def chain(self, name):
        """The definition and its bases, the root first."""
        found = []
        while name:
            where = f"{self.file[found[-1]['id']]}: extends" if found else "definitions"
            raw = self.get(name, "structure", where)
            if raw in found or len(found) == LONGEST_CHAIN:
                raise DefinitionError(f"{self.file[name]}: {name} extends itself, or more than {LONGEST_CHAIN - 1} bases")
            found.append(raw); name = raw.get("extends")
        return found[::-1]

    def generator(self, name):
        named = {raw["generator"] for raw in self.chain(name) if "generator" in raw}
        where = f"{self.file[name]}: {name}"
        if len(named) != 1:
            raise DefinitionError(f"{where}: {'a base uses another generator' if named else 'no generator'}")
        made = generators().get(*named)
        if made is None:
            raise DefinitionError(f"{where}: there is no generator {named.pop()!r}; there is {', '.join(sorted(generators())) or 'none'}")
        return made

    def part(self, name):
        """Merged `part` of a definition. The name of a part is never inherited."""
        made = {}
        for raw in self.chain(name):
            made = {**made, "name": name.replace("-", "_"), **raw.get("part", {})}
        return made

    def _state(self, name, style=None):
        """Parameters, materials and components after inheritance, and the files they came from."""
        state, files = {"parameters": {}, "materials": {}, "shape": {}, "look": {}, "components": []}, set()
        chain = self.chain(name)
        for raw in chain:
            where = f"{self.file[raw['id']]}: {raw['id']}"
            layers, chosen = [(raw, where)], (style if raw is chain[-1] else None) or raw.get("style")
            files.add(self.file[raw["id"]])
            if chosen:
                look = self.get(chosen, "style", where)
                if look["generator"] != self.generator(name).name:
                    raise DefinitionError(f"{where}: style {chosen} is for generator {look['generator']}")
                layers.insert(0, (look, f"{self.file[chosen]}: {chosen}")); files.add(self.file[chosen])
            for layer, here in layers:
                if "components" in layer and "changes" in layer:
                    raise DefinitionError(f"{here}: components replaces the inherited ones and changes edits them; give one of the two")
                for key in ("parameters", "shape", "look"):
                    state[key] = merged(state[key], layer.get(key, {}))
                state["materials"] = painted(state["materials"], layer.get("materials", {}))
                if "components" in layer:
                    state["components"] = copy.deepcopy(layer["components"])
                state["components"] = changed(state["components"], layer.get("changes", {}), here)
        return state, files

    # ---- from merged data to a design ----------------------------------------------------------------------------------
    def _flat(self, components, files, where, prefix="", host=None, origin=None, inside=()):
        """Components one after another: absent ones dropped, repeats written out, groups and assemblies opened."""
        seen, made = set(), []
        names = {c["id"] for c in components}
        for c in components:
            if c["id"] in seen:
                raise DefinitionError(f"{where}: component {prefix}{c['id']} is there twice")
            seen.add(c["id"])
            if not c.get("present", True):
                continue
            repeat, start = c.get("repeat"), c.get("position", [0, 0, 0])
            for i in range(repeat["count"]) if repeat else (None,):
                one = {k: v for k, v in c.items() if k not in ("present", "repeat")}
                one["id"] = prefix + c["id"] + (f"-{i + 1}" if repeat else "")
                position = [a + b * i for a, b in zip(start, repeat["step"])] if repeat else list(start)
                turn = {"yaw": 0, "pitch": 0, "roll": 0, **c.get("rotation", {})}
                if origin:                                      # in the frame of the group
                    (x0, y0, z0), yaw = origin; cos, sin = math.cos(math.radians(yaw)), math.sin(math.radians(yaw)); x, y, z = position
                    position = [x0 + x * cos + z * sin, y0 + y, z0 - x * sin + z * cos] if yaw else [x0 + x, y0 + y, z0 + z]
                    turn["yaw"] += yaw
                if "host" in c and prefix and c["host"].split(".")[0] in names:
                    one["host"] = prefix + c["host"]            # a neighbour in the same group
                elif "host" not in c and host:
                    one["host"] = host
                one["position"], one["rotation"] = position, turn
                if c["type"] != "group":
                    made.append(one); continue
                if set(c) - {"id", "type", "host", "position", "rotation", "present", "repeat", "components", "assembly"} or ("components" in c) == ("assembly" in c):
                    raise DefinitionError(f"{where}: group {one['id']} takes components or assembly, a place and a host, and nothing else")
                if turn["pitch"] or turn["roll"]:
                    raise DefinitionError(f"{where}: group {one['id']} can turn about the vertical only")
                inner = c.get("components")
                if inner is None:
                    if c["assembly"] in inside:
                        raise DefinitionError(f"{where}: assembly {c['assembly']} contains itself")
                    inner = self.get(c["assembly"], "assembly", where)["components"]; files.add(self.file[c["assembly"]])
                made += self._flat(inner, files, where, one["id"] + ".", one.get("host"), (position, turn["yaw"]), (*inside, c.get("assembly")))
                if len(made) > MOST_COMPONENTS:
                    raise DefinitionError(f"{where}: more than {MOST_COMPONENTS} components")
        return made

    def _finisher(self, slots, files, where):
        """Reader of finishes: a slot, a name from a finishes file, or a mapping that changes one of those."""
        def finish(value, base=None, inside=()):
            if isinstance(value, str):
                if slots is not None and value in slots:
                    return slots[value]
                if value not in self.finishes:
                    raise DefinitionError(f"{where}: there is no finish {value!r}")
                if value in inside:
                    raise DefinitionError(f"{where}: finish {value} refers to itself")
                raw, file = self.finishes[value]; files.add(file)
                _check(raw, d.FINISH_SCHEMA, f"{file}: {value}")
                return finish(raw, None, (*inside, value))
            if "finish" in value:
                base = finish(value["finish"], None, inside)
            if base is None and "surface" not in value:
                raise DefinitionError(f"{where}: a finish needs a surface, or the name of another finish")
            base = base or d.Finish(value["surface"])
            tint = value.get("tint", base.tint)
            tint = tuple(float(x) for x in (PALETTE[tint] if isinstance(tint, str) else tint))
            if shift := {k: value[k] for k in d.SHIFTS if k in value}:
                tint = tuple(round(float(x), 6) for x in d.shifted(tint, **shift))
            return d.Finish(value.get("surface", base.surface), tint, float(value.get("wear", base.wear)))
        return finish

    def _design(self, name, title, part, state, files, inside=()):
        """Check merged data against what the generator declares, and freeze it."""
        g, where, files = self.generator(name), f"{self.file[name]}: {title[0]}", set(files)
        _check({k: v for k, v in state.items() if k != "components"}, {"type": "object", "properties": {
            "parameters": d.object_schema(g.fields), "shape": d.object_schema(d.SHAPE), "look": d.object_schema(d.LOOK),
            "materials": {"type": "object", "additionalProperties": False, "properties": {n: d.FINISH_SCHEMA for n in g.materials}}}}, where)
        slots = {}
        for slot, default in g.materials.items():
            value, default = state["materials"].get(slot), slots[default] if isinstance(default, str) else default
            slots[slot] = default if value is None else self._finisher(None, files, f"{where}: materials.{slot}")(value, default)
        finish = self._finisher(slots, files, where)
        parameters = d.read_fields(g.fields, state["parameters"], finish)
        made, inner, hosts = [], [], set(g.hosts(parameters) if callable(g.hosts) else g.hosts)
        common = {k: v for k, v in _schema()["$defs"]["component"]["properties"].items() if k in ("id", "host", "position", "rotation", "type")}
        common["id"] = {"type": "string"}                       # with the IDs of its groups in front
        for c in self._flat(state["components"], files, where):
            here = f"{where}: components.{c['id']}"
            fixed = {"id": c["id"], "type": c["type"], "host": c.get("host"), "position": tuple(map(float, c["position"])),
                     "rotation": tuple(float(c["rotation"][k]) for k in ("yaw", "pitch", "roll"))}
            if c["type"] == "structure":
                _check(c, {"type": "object", "additionalProperties": False, "properties": {**common, "definition": {"type": "string"}}, "required": ["definition"]}, here, _schema())
                if c["definition"] in (name, *inside):
                    raise DefinitionError(f"{here}: {c['definition']} contains itself")
                other = self.resolve(c["definition"], (name, *inside)); files |= set(other.sources)
                inner.append((d.Component(fixed), other)); hosts.add(c["id"])
                continue
            if c["type"] not in g.components:
                raise DefinitionError(f"{here}: {g.name} has no component type {c['type']!r}; it has {', '.join((*g.components, *BUILT_IN))}")
            t = g.components[c["type"]]
            _check(c, d.object_schema(t.fields, **common), here, _schema())
            own = d.read_fields(t.fields, c, self._finisher(slots, files, here))
            made.append(d.Component({**fixed, **own})); hosts |= {c["id"], *(f"{c['id']}.{h}" for h in t.hosts)}
        carried = {c.id: c.host for c in (*made, *(c for c, _ in inner))}
        for start, host in carried.items():
            if host is not None and host not in hosts:
                raise DefinitionError(f"{where}: components.{start}: there is no host {host!r}; there is {', '.join(sorted(hosts - {start})) or 'none'}")
            seen = {start}
            while host is not None:                             # up from host to host: main.front belongs to main
                owner = host if host in carried else host.rpartition(".")[0]
                if owner in seen:
                    raise DefinitionError(f"{where}: components.{start}: its hosts carry each other")
                seen.add(owner); host = carried.get(owner)
        materials = d.Settings(slots); made = tuple(made)
        problems = list(g.check(parameters, made, materials) or ()) if g.check else []
        if problems:
            raise Misfit(f"{where}: {'; '.join(problems)}")
        options = {**g.part, **{k: v for k, v in part.items() if k not in ("asset", "name")}}
        record = {"generator": g.name, "version": g.version, "parameters": _plain(parameters), "materials": _plain(materials),
                  "components": [_plain(c) for c in made], "options": options,
                  "structures": [{**_plain(c), "design": other.record} for c, other in inner]}
        extra = {}
        for key, fields in (("shape", d.SHAPE), ("look", d.LOOK)):
            value = d.read_fields(fields, state[key], None)
            if value != d.read_fields(fields, {}, None):        # in the record only if it changes something
                extra[key] = value; record[key] = _plain(value)
        return d.Design(title[0], title[1], g, parameters, made, materials, part.get("asset"), part["name"], options, record, tuple(sorted(files)), tuple(inner), **extra)

    def resolve(self, name, inside=()):
        """The design of one structure definition by ID, or of one variant such as village-house-007."""
        if name not in self.raw and name in self._generated():
            return self._generated()[name]()
        raw = self.get(name, "structure", "definitions")
        state, files = self._state(name)
        return self._design(name, (name, self.title(name)), self.part(name), state, files, inside)

    def title(self, name):
        return next((raw["title"] for raw in self.chain(name)[::-1] if "title" in raw), name)

    # ---- variants ------------------------------------------------------------------------------------------------------
    def _choices(self, spec, files, where):
        """A field as written, or the choices of the palette it names."""
        if "palette" not in spec:
            return spec
        raw = self.get(spec["palette"], "palette", where); files.add(self.file[raw["id"]])
        return {k: raw[k] for k in ("choices", "weights") if k in raw}

    def _whole(self, head, value, g, state, where):
        """Set a whole mapping at once, such as the scheme {facade: falu-red, trim: white}."""
        if not isinstance(value, dict):
            raise DefinitionError(f"{where}: every choice is a mapping")
        if head == "materials":                                 # a scheme is for many generators: each takes the slots it has
            known = {slot for other in generators().values() for slot in other.materials}
            if set(value) - known or not set(value) & set(g.materials):
                raise DefinitionError(f"{where}: {', '.join(sorted(set(value) - known)) or 'none of ' + ', '.join(value)} is a material of {'any generator' if set(value) - known else g.name}")
            state[head] = {**state[head], **{slot: finish for slot, finish in value.items() if slot in g.materials}}
        else:
            state[head] = merged(state[head], value)

    def _sample(self, name, where, variants, label, index, attempt, state, files):
        """Set the fields of one variant in `state`, whole mappings first, so that a field for one setting has the last word."""
        g = self.generator(name)
        for path, spec in sorted(variants["fields"].items(), key=lambda x: x[0].count(".")):
            if path == "style":
                continue
            spec = self._choices(spec, files, f"{where}: variants.fields.{path}")
            value, number = self._draw(spec, (variants["seed"], label, path, index, attempt), f"{where}: variants.fields.{path}")
            head, _, rest = path.partition(".")
            if path in WHOLE:
                if number:
                    raise DefinitionError(f"{where}: variants.fields.{path} takes choices or a palette")
                self._whole(path, value, g, state, f"{where}: variants.fields.{path}"); continue
            if head == "materials" and rest in g.materials:
                if number:
                    raise DefinitionError(f"{where}: variants.fields.{path}: a material takes choices; min and max are for its wear")
                state["materials"][rest] = value; continue
            if head == "materials" and rest.rpartition(".")[0] in g.materials:
                slot, _, last = rest.rpartition("."); old = state["materials"].get(slot, {})
                target, keys, fields = state["materials"], [slot, last], {slot: d.Group(wear=d.Number(0, 1), tint=d.Colour(), surface=d.Choice(*INDEX), **d.SHIFTS)}
                state["materials"][slot] = {"finish": old} if isinstance(old, str) else old
            elif head == "parameters" and rest:
                target, keys, fields = state["parameters"], rest.split("."), g.fields
            elif head in ("shape", "look") and rest:
                target, keys, fields = state[head], rest.split("."), {"shape": d.SHAPE, "look": d.LOOK}[head]
            elif head == "components" and rest:
                target, keys, fields = self._component_field(state["components"], rest, g, f"{where}: variants.fields")
            else:
                raise DefinitionError(f"{where}: variants.fields.{path}: a field is style, materials, materials.SLOT, materials.SLOT.wear, parameters, parameters.NAME, shape, shape.NAME, look, look.NAME or components.ID.SETTING")
            field = None
            for i, key in enumerate(keys):
                known = fields.get(key) if isinstance(fields, dict) else fields if key.isdecimal() else None
                if known is None:
                    raise DefinitionError(f"{where}: variants.fields.{path}: there is no {key!r}")
                field, last = known, i == len(keys) - 1
                fields = field.fields if isinstance(field, d.Group) else field.item if isinstance(field, d.List) else {}
                slot = int(key) if isinstance(target, list) else key
                if last:
                    if number:
                        if not isinstance(field, (d.Number, d.Whole)):
                            raise DefinitionError(f"{where}: variants.fields.{path}: min and max are for numbers; use choices")
                        value = self._within(spec, number[0], isinstance(field, d.Whole), f"{where}: variants.fields.{path}")
                    if isinstance(target, list) and slot >= len(target):
                        raise DefinitionError(f"{where}: variants.fields.{path}: the list is shorter")
                    target[slot] = value
                else:
                    if isinstance(target, dict) and not isinstance(target.get(slot), (dict, list)):
                        default = field.default                 # start from what the generator would use
                        target[slot] = json.loads(json.dumps(default)) if isinstance(default, (dict, list, tuple)) else {}
                    target = target[slot]

    def _component_field(self, components, rest, g, where):
        names = rest.split(".")
        for n in range(len(names) - 1, 0, -1):                  # the longest ID that exists: groups have dots
            try:
                items, i = _find(components, ".".join(names[:n]), where)
            except DefinitionError:
                continue
            c = items[i]; t = g.components.get(c["type"])
            place = {"position": d.Point(), "rotation": d.Group(**{k: d.Number(-360, 360, 0) for k in ("yaw", "pitch", "roll")}), "present": d.Flag(True),
                     "repeat": d.Group(count=d.Whole(0, 200), step=d.Point()), "host": d.Text(), "assembly": d.Text(), "definition": d.Text()}
            if names[n] == "position":
                c.setdefault("position", [0, 0, 0])
            return c, names[n:], {**place, **(t.fields if t else {})}
        raise DefinitionError(f"{where}: there is no component in {rest!r}")

    def _draw(self, spec, key, where):
        u = _unit(*key)
        if "choices" not in spec:
            if spec["min"] > spec["max"]:
                raise DefinitionError(f"{where}: min is above max")
            return None, (u,)
        choices, weights = spec["choices"], spec.get("weights") or [1] * len(spec["choices"])
        if len(weights) != len(choices) or not sum(weights):
            raise DefinitionError(f"{where}: give one weight for each choice, not all zero")
        u *= sum(weights)
        for value, weight in zip(choices, weights):
            if u < weight:
                return copy.deepcopy(value), None
            u -= weight
        return copy.deepcopy([c for c, w in zip(choices, weights) if w][-1]), None

    @staticmethod
    def _within(spec, u, whole, where):
        low, high, step = spec["min"], spec["max"], spec.get("step", 1 if whole else .001)     # to the millimetre
        if whole and not all(float(x).is_integer() for x in (low, high, step)):
            raise DefinitionError(f"{where}: min, max and step must be whole numbers")
        value = low + step * int(u * (int((high - low) / step + 1e-6) + 1))
        return int(value) if whole else round(min(value, high), 6)

    def _variant(self, name, label, variants, part, index):
        where = f"{self.file[name]}: {label}"
        if any(raw.get("exact") for raw in self.chain(name)):
            raise DefinitionError(f"{where}: {name} is, or extends, an exact reconstruction, which is never randomized")
        ident = f"{label}-{index + 1:03d}"; title = (ident, f"{self.title(name)}, {index + 1}")
        part = {**part, "name": f"{part['name']}_{index + 1:03d}"}
        for attempt in range(ATTEMPTS):                         # values that do not go together are drawn again
            palettes = set(); style = variants["fields"].get("style")
            style = style and self._choices(style, palettes, where)
            if style and "choices" not in style:
                raise DefinitionError(f"{where}: variants.fields.style takes choices")
            style = self._draw(style, (variants["seed"], label, "style", index, attempt), where)[0] if style else None
            state, files = self._state(name, style)
            files |= palettes; self._sample(name, where, variants, label, index, attempt, state, files)
            try:
                return self._design(name, title, part, state, files)
            except Misfit as error:
                last = error
        raise Misfit(f"no fitting variant in {ATTEMPTS} attempts; narrow the fields. Last: {last}")

    @functools.cached_property
    def sets(self):
        """{collection or definition with variants: IDs of its members}; the generated IDs also have a maker."""
        sets, makers = {}, {}

        def add(owner, label, name, variants, part):
            for i in range(variants["count"]):
                ident = f"{label}-{i + 1:03d}"
                if ident in self.raw or ident in makers:
                    raise DefinitionError(f"{self.file[owner]}: {ident} exists already")
                makers[ident] = (part.get("asset"), functools.cache(functools.partial(self._variant, name, label, variants, part, i)))
                sets.setdefault(owner, []).append(ident)
        for name, raw in self.raw.items():
            if "variants" in raw:
                add(name, name, name, raw["variants"], self.part(name))
        for name, raw in self.raw.items():
            if raw["kind"] == "collection":
                for member in raw["members"]:
                    of = member["definition"]; self.get(of, "structure", self.file[name])
                    if "variants" in member:
                        label = member.get("id") or f"{name}-{of}"
                        add(name, label, of, member["variants"], {**self.part(of), **raw.get("part", {}), "name": label.replace("-", "_")})
                    elif self.raw[of].get("abstract"):
                        raise DefinitionError(f"{self.file[name]}: {of} is abstract; give the member variants")
                    else:
                        sets.setdefault(name, []).extend(sets.get(of, [of]))
        self._makers = makers
        return sets

    def _generated(self):
        self.sets
        return {ident: make for ident, (_, make) in self._makers.items()}

    def made(self, asset=None):
        """{ID: asset} of everything that becomes a part: not what is abstract, and instead of a definition with variants those."""
        plain = {name: self.part(name).get("asset") for name, raw in self.raw.items()
                 if raw["kind"] == "structure" and not raw.get("abstract") and "variants" not in raw}
        self.sets
        found = {**plain, **{ident: where for ident, (where, _) in self._makers.items()}}
        for name, where in found.items():
            if where is None:
                raise DefinitionError(f"{name}: give part.asset, or abstract: true if it is only a base")
        return {name: where for name, where in found.items() if asset in (None, where)}

    def parts(self, asset, legacy):
        """The parts of an asset: those of its module, with a definition in place of every Defined, then the other definitions by ID."""
        names = self.made(asset)
        designs = {x.part: x for x in (self.resolve(name) for name in sorted(names))}
        if len(designs) != len(names):
            raise DefinitionError(f"{asset}: two definitions make a part of the same name")
        result = []
        for part in legacy:
            if isinstance(part, d.Defined):
                if part.name not in designs:
                    raise DefinitionError(f"{asset}: no definition makes the part {part.name}")
                result.append(designs.pop(part.name).as_part())
            elif part.name in designs:
                raise DefinitionError(f"{asset}: {part.name} is made by Python and by the definition {designs[part.name].id}; put Defined({part.name!r}) in its place")
            else:
                result.append(part)
        return (*result, *(x.as_part() for x in designs.values()))

    def provenance(self, design):
        """What a built part says about its definition."""
        return {"id": design.id, "generator": design.generator.name, "generatorVersion": design.generator.version,
                "sha256": digest(design), "sources": {name: hashlib.sha256((self.root / name).read_bytes()).hexdigest() for name in design.sources}}


def digest(design):
    """Identity of a resolved design: what it looks like, not how its files are written."""
    return canonical.sha256_hex(canonical.serialize(design.record))


def levels(design, seed=11):
    """What is wrong with the levels of detail of a design: each must be lighter than the one before and keep its outline.

    The outline is where all but 2% of the surface lies at either end, so an aerial or a railing may go. What goes is in the measured error."""
    boxes, counts, problems = [], [], []
    for detail in range(LEVELS):
        k = Kit(seed, detail, design.part); design.draw(k)
        solid = [c[0][c[6]] for c in k.chunks if c[4][0] not in LOOSE] or [c[0][c[6]] for c in k.chunks]
        if not solid:
            return [f"nothing is drawn at level {detail}"]
        corners = np.concatenate(solid).reshape(-1, 3)
        if not np.isfinite(corners).all():
            return [f"level {detail} has points that are not finite"]
        surface = _samples(corners, np.arange(len(corners)).reshape(-1, 3), 20_000)[0]
        boxes.append(np.quantile(surface, (.02, .98), axis=0)); counts.append(sum(len(c[6]) for c in k.chunks))
    if sorted(counts, reverse=True) != counts:
        problems.append(f"triangles do not go down: {counts}")
    for detail in range(1, LEVELS):
        least, share = ((.5, .08), (1.8, .12))[detail - 1]      # the last level is for hundreds of metres, where steps may go
        off, allowed = np.abs(boxes[detail] - boxes[0]), np.maximum(least, share * np.ptp(boxes[0], 0))
        if (off > allowed).any():
            problems.append(f"the outline of level {detail} is {off.max():.2f} m off")
    return problems


@functools.cache
def library():
    return Library()


@functools.cache
def _resolved(name):
    return library().resolve(name)


def resolve(name):
    """The design of a definition, for code that needs its numbers. A part whose drawing calls this says so in Part.reads."""
    if d.READING and name not in d.READING[-1]:
        raise DefinitionError(f"the part that is being drawn reads the definition {name}; add it to Part(reads=...), or its cache goes stale")
    return _resolved(name)


def parts(asset, legacy=()):
    if not any(isinstance(p, d.Defined) for p in legacy) and not library().made(asset):
        return tuple(legacy)
    return library().parts(asset, legacy)


def main(argv=None):
    ap = argparse.ArgumentParser(prog="af_producer.structures.definitions", description=__doc__.splitlines()[0])
    ap.add_argument("--root", type=Path, default=ROOT)
    todo = ap.add_subparsers(dest="do", required=True)
    todo.add_parser("list", help="every part made from a definition").add_argument("--asset")
    check = todo.add_parser("check", help="resolve everything and say what is wrong")
    check.add_argument("--asset"); check.add_argument("--levels", action="store_true", help="also draw every level of detail and compare them")
    todo.add_parser("show", help="one resolved design as JSON").add_argument("id")
    todo.add_parser("dependents", help="what a definition, style, assembly or file goes into").add_argument("name")
    todo.add_parser("generators", help="what a definition can set, as JSON Schema").add_argument("name", nargs="?")
    a = ap.parse_args(argv)
    try:
        lib = Library(a.root)
        if a.do == "generators":
            for name, g in sorted(generators().items()):
                if a.name == name:
                    print(json.dumps({"parameters": d.object_schema(g.fields), "materials": {n: f if isinstance(f, str) else f._asdict() for n, f in g.materials.items()},
                                      "components": {n: d.object_schema(t.fields) for n, t in g.components.items()}}, indent=2))
                elif not a.name:
                    print(f"{name} {g.version}: {', '.join(g.fields)}; components {', '.join(g.components) or 'none'}; materials {', '.join(g.materials) or 'none'}")
            return 0
        if a.do == "show":
            x = lib.resolve(a.id)
            print(json.dumps({"id": x.id, "title": x.title, "part": f"{x.asset}/{x.part}", "sha256": digest(x), "sources": x.sources, **x.record}, indent=2, ensure_ascii=False))
            return 0
        bad = 0
        for name, asset in lib.made(getattr(a, "asset", None)).items():
            try:
                x = lib.resolve(name)
            except DefinitionError as error:
                if a.do != "check":
                    raise
                print(f"error: {error}", file=sys.stderr); bad += 1; continue
            if a.do == "check" and a.levels:
                for problem in levels(x):
                    print(f"error: {name}: {problem}", file=sys.stderr); bad += 1
            if a.do == "list":
                print(f"{asset}/{x.part}: {x.title} ({x.id}, {x.generator.name})")
            elif a.do == "dependents" and (a.name in x.sources or lib.file.get(a.name) in x.sources):
                print(f"{asset}/{x.part}")
        if a.do == "check":
            for name, raw in lib.raw.items():                   # a base that nobody can use is worth knowing
                if raw["kind"] == "structure":
                    lib.generator(name); lib._state(name)
            print(f"{len(lib.made(a.asset))} parts, {len(set(lib.file.values()))} files, {bad} problems")
        return bool(bad)
    except DefinitionError as error:
        print(f"error: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    from af_producer.structures import definitions              # the generators register with that module, not with __main__
    raise SystemExit(definitions.main())
