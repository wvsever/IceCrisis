"""Evaluator for the JSON Schema 2020-12 subset used in contracts/schemas/.

The schema files are the single definition of document structure. A keyword this
module does not implement raises an error instead of being ignored.
"""

from __future__ import annotations

import functools
import re
from pathlib import Path
from typing import Any

from . import canonical
from .errors import ContractError

SCHEMA_DIRECTORY = Path(__file__).resolve().parent.parent / "schemas"
KINDS = ("asset", "scene", "source-receipt", "stage-receipt", "registry", "catalogue", "model", "engine-module", "qualification")
_ANNOTATIONS = {"$schema", "$id", "$defs", "title", "description"}
_KEYWORDS = {
    "$ref", "anyOf", "const", "enum", "type", "pattern", "minLength", "minimum", "maximum",
    "exclusiveMinimum", "exclusiveMaximum", "items", "minItems", "maxItems", "uniqueItems",
    "required", "properties", "additionalProperties",
}
_TYPES = {
    "null": lambda v: v is None,
    "boolean": lambda v: isinstance(v, bool),
    "number": lambda v: _is_number(v),
    "integer": lambda v: _is_number(v) and (isinstance(v, int) or v.is_integer()),
    "string": lambda v: isinstance(v, str),
    "array": lambda v: isinstance(v, list),
    "object": lambda v: isinstance(v, dict),
}


@functools.cache
def load_schema(kind: str) -> dict[str, Any]:
    if kind not in KINDS:
        raise ContractError(f"$.kind: unknown document kind {kind!a}")
    return canonical.read_json(SCHEMA_DIRECTORY / f"{kind}.schema.json")


def check_document(document: Any, kind: str) -> None:
    """Validate structure: canonical JSON values, known version, exact schema."""
    canonical.serialize(document)
    if not isinstance(document, dict):
        raise ContractError("$: must be an object")
    if document.get("kind") != kind:
        raise ContractError(f"$.kind: expected {kind!r}, got {document.get('kind')!a}")
    version = document.get("schemaVersion")
    if not _is_number(version) or version != 1:
        raise ContractError(f"$.schemaVersion: unknown version {version!a}; only 1 is supported")
    schema = load_schema(kind)
    check(document, schema, schema, "$")


def check(value: Any, schema: dict[str, Any], root: dict[str, Any], where: str) -> None:
    unknown = schema.keys() - _KEYWORDS - _ANNOTATIONS
    if unknown:
        raise ContractError(f"{where}: schema uses unsupported keywords {sorted(unknown)}")
    if "$ref" in schema:
        check(value, root["$defs"][schema["$ref"].removeprefix("#/$defs/")], root, where)
    if "anyOf" in schema:
        reasons = []
        for option in schema["anyOf"]:
            try:
                check(value, option, root, where)
                break
            except ContractError as error:
                reasons.append(str(error))
        else:
            raise ContractError(f"{where}: matches no allowed form ({'; '.join(reasons)})")
    if "type" in schema and not _TYPES[schema["type"]](value):
        raise ContractError(f"{where}: must be of type {schema['type']}, got {_type_name(value)}")
    if "const" in schema and not _equal(value, schema["const"]):
        raise ContractError(f"{where}: must be {schema['const']!r}, got {value!a}")
    if "enum" in schema and not any(_equal(value, option) for option in schema["enum"]):
        raise ContractError(f"{where}: {value!a} is not one of {schema['enum']}")
    if isinstance(value, str):
        if len(value) < schema.get("minLength", 0):
            raise ContractError(f"{where}: must not be empty")
        if "pattern" in schema and not _ecma_pattern(schema["pattern"]).search(value):
            raise ContractError(f"{where}: {value!a} does not match {schema['pattern']}")
    elif _is_number(value):
        _check_range(value, schema, where)
    elif isinstance(value, list):
        _check_array(value, schema, root, where)
    elif isinstance(value, dict):
        _check_object(value, schema, root, where)


def _check_range(value: float, schema: dict[str, Any], where: str) -> None:
    if "minimum" in schema and value < schema["minimum"]:
        raise ContractError(f"{where}: {value} is less than {schema['minimum']}")
    if "maximum" in schema and value > schema["maximum"]:
        raise ContractError(f"{where}: {value} is greater than {schema['maximum']}")
    if "exclusiveMinimum" in schema and value <= schema["exclusiveMinimum"]:
        raise ContractError(f"{where}: {value} must be greater than {schema['exclusiveMinimum']}")
    if "exclusiveMaximum" in schema and value >= schema["exclusiveMaximum"]:
        raise ContractError(f"{where}: {value} must be less than {schema['exclusiveMaximum']}")


def _check_array(value: list, schema: dict[str, Any], root: dict[str, Any], where: str) -> None:
    if len(value) < schema.get("minItems", 0):
        raise ContractError(f"{where}: needs at least {schema['minItems']} items, has {len(value)}")
    if "maxItems" in schema and len(value) > schema["maxItems"]:
        raise ContractError(f"{where}: allows at most {schema['maxItems']} items, has {len(value)}")
    if schema.get("uniqueItems") and len({canonical.serialize(item) for item in value}) != len(value):
        raise ContractError(f"{where}: items must be unique")
    if "items" in schema:
        for index, item in enumerate(value):
            check(item, schema["items"], root, f"{where}[{index}]")


def _check_object(value: dict, schema: dict[str, Any], root: dict[str, Any], where: str) -> None:
    properties = schema.get("properties", {})
    missing = [key for key in schema.get("required", []) if key not in value]
    if missing:
        raise ContractError(f"{where}: missing required fields {missing}")
    additional = schema.get("additionalProperties", True)
    for key, item in value.items():
        if key in properties:
            check(item, properties[key], root, f"{where}.{key}")
        elif additional is False:
            raise ContractError(f"{where}: unknown field {key!a}")
        elif additional is not True:
            check(item, additional, root, f"{where}.{key}")


@functools.cache
def _ecma_pattern(pattern: str) -> re.Pattern[str]:
    # ECMAScript "$" matches only at the end; Python's also matches before a final newline.
    if pattern.endswith("$"):
        pattern = pattern[:-1] + r"\Z"
    return re.compile(pattern)


def _equal(left: Any, right: Any) -> bool:
    return isinstance(left, bool) == isinstance(right, bool) and left == right


def _is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _type_name(value: Any) -> str:
    return next(name for name, matches in _TYPES.items() if matches(value))
