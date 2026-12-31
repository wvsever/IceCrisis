"""Canonical JSON and revision identity (contracts/INTERFACES.md, "Canonical serialization")."""

from __future__ import annotations

import hashlib
import json
import math
import unicodedata
from pathlib import Path
from typing import Any

from .errors import ContractError

MAX_SAFE_INTEGER = 2**53 - 1
REPOSITORY_KINDS = ("model", "engine-module")  # their files are in Git, see repository.py
IDENTITY_EXCLUDED = frozenset({"revision", "stage", "stageReceipt"})
MAX_DEPTH = 100


def parse(data: bytes | str) -> Any:
    """Parse strict JSON: UTF-8 without BOM, no duplicate keys, no NaN or infinity."""
    if isinstance(data, bytes):
        try:
            data = data.decode("utf-8")
        except UnicodeDecodeError as error:
            raise ContractError(f"not valid UTF-8: {error}") from None
    if data.startswith("\ufeff"):
        raise ContractError("byte order mark is not allowed")
    try:
        value = json.loads(data, object_pairs_hook=_unique_object, parse_constant=_reject_constant)
    except ContractError:
        raise
    except RecursionError:
        raise ContractError("JSON is nested too deeply") from None
    except ValueError as error:
        raise ContractError(f"invalid JSON: {error}") from None
    serialize(value)  # rejects everything that has no canonical form
    return value


def read_json(path: Path) -> Any:
    try:
        data = Path(path).read_bytes()
    except OSError as error:
        raise ContractError(f"{path}: cannot read: {error.strerror}") from None
    try:
        return parse(data)
    except ContractError as error:
        raise ContractError(f"{path}: {error}") from None


def serialize(value: Any) -> bytes:
    """Return the canonical UTF-8 bytes of a JSON value."""
    parts: list[str] = []
    _write(value, "$", 0, parts)
    return "".join(parts).encode("utf-8")


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def content_sha256(descriptor: dict[str, Any]) -> str:
    """SHA-256 of the canonical descriptor without revision, stage and stageReceipt."""
    if not isinstance(descriptor, dict):
        raise ContractError("$: a descriptor must be an object")
    return sha256_hex(serialize({k: v for k, v in descriptor.items() if k not in IDENTITY_EXCLUDED}))


def revision_of(descriptor: dict[str, Any]) -> str:
    content_hash = content_sha256(descriptor)
    return content_hash if descriptor.get("kind") in REPOSITORY_KINDS else revision_from_hash(content_hash)


def revision_from_hash(content_hash: str) -> str:
    return "r-" + content_hash[:32]


def format_number(value: int | float) -> str:
    """ECMAScript shortest round-trip form; integral values print as integers."""
    if isinstance(value, float):
        if not math.isfinite(value):
            raise ContractError("NaN and infinity are not allowed")
        if value.is_integer():
            value = int(value)
    if isinstance(value, int):
        if abs(value) > MAX_SAFE_INTEGER:
            raise ContractError("integral number is beyond ±(2^53−1)")
        return int.__repr__(value)
    # repr() yields the shortest round-trip digits; only the layout differs from ECMAScript.
    # A non-integral double is below 2^53, so the large-exponent form never occurs.
    sign = "-" if value < 0 else ""
    mantissa, _, exponent = float.__repr__(abs(value)).partition("e")
    whole, _, fraction = mantissa.partition(".")
    digits = (whole + fraction).lstrip("0")
    point = len(digits) - len(fraction) + int(exponent or 0)
    digits = digits.rstrip("0")
    if point > 0:
        return f"{sign}{digits[:point]}.{digits[point:]}"
    if point > -6:
        return f"{sign}0.{'0' * -point}{digits}"
    tail = "." + digits[1:] if len(digits) > 1 else ""
    return f"{sign}{digits[0]}{tail}e{point - 1}"


def _write(value: Any, where: str, depth: int, parts: list[str]) -> None:
    if depth > MAX_DEPTH:
        raise ContractError(f"nested deeper than {MAX_DEPTH} levels")
    if value is None:
        parts.append("null")
    elif isinstance(value, bool):
        parts.append("true" if value else "false")
    elif isinstance(value, (int, float)):
        try:
            parts.append(format_number(value))
        except ContractError as error:
            raise ContractError(f"{where}: {error}") from None
    elif isinstance(value, str):
        parts.append(_string(value, where))
    elif isinstance(value, (list, tuple)):
        parts.append("[")
        for index, item in enumerate(value):
            if index:
                parts.append(",")
            _write(item, f"{where}[{index}]", depth + 1, parts)
        parts.append("]")
    elif isinstance(value, dict):
        for key in value:
            if not isinstance(key, str):
                raise ContractError(f"{where}: object key {key!r} is not a string")
        parts.append("{")
        for index, key in enumerate(sorted(value)):  # str order is code point order
            if index:
                parts.append(",")
            parts.append(_string(key, f"{where} key {key!a}"))
            parts.append(":")
            _write(value[key], f"{where}.{key}", depth + 1, parts)
        parts.append("}")
    else:
        raise ContractError(f"{where}: {type(value).__name__} is not a JSON type")


def _string(value: str, where: str) -> str:
    if any("\ud800" <= character <= "\udfff" for character in value):
        raise ContractError(f"{where}: lone surrogate is not allowed")
    if not unicodedata.is_normalized("NFC", value):
        raise ContractError(f"{where}: string is not in Unicode NFC")
    return json.dumps(value, ensure_ascii=False)


def _unique_object(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for key, value in pairs:
        if key in result:
            raise ContractError(f"duplicate object key {key!a}")
        result[key] = value
    return result


def _reject_constant(name: str) -> None:
    raise ContractError(f"{name} is not allowed")
