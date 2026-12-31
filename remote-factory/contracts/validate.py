"""Pure REF-01 contract validation; not an authorization or dispatch boundary."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator, FormatChecker

ROOT = Path(__file__).resolve().parent
REGISTRY = json.loads((ROOT / "operations.json").read_text(encoding="utf-8"))
MAX_REQUEST_BYTES = REGISTRY["limits"]["maxRequestBytes"]


def _unique_pairs(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"duplicate JSON key: {key}")
        result[key] = value
    return result


def _invalid_constant(value: str) -> None:
    raise ValueError(f"invalid JSON constant: {value}")


def _validator(name: str) -> Draft202012Validator:
    schema = json.loads((ROOT / name).read_text(encoding="utf-8"))
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(schema, format_checker=FormatChecker())


def validate_request(raw: bytes, branch: str, path: str) -> tuple[dict[str, Any], str]:
    if len(raw) > MAX_REQUEST_BYTES:
        raise ValueError("request exceeds byte limit")
    request = json.loads(raw.decode("utf-8"), object_pairs_hook=_unique_pairs,
                         parse_constant=_invalid_constant)
    _validator("request.schema.json").validate(request)
    if branch != f'remote-factory/requests/{request["sessionId"]}':
        raise ValueError("request/session branch mismatch")
    if path != f'factory-requests/{request["requestId"]}.json':
        raise ValueError("request ID/path mismatch")
    canonical = json.dumps(request, sort_keys=True, separators=(",", ":"),
                           ensure_ascii=True, allow_nan=False).encode("utf-8")
    return request, hashlib.sha256(canonical).hexdigest()


def validate_response(response: dict[str, Any]) -> None:
    _validator("response.schema.json").validate(response)


def parameters_allowed(operation: str, parameters: dict[str, Any]) -> bool:
    """The registry lists every value of every parameter. `selection` is checked by the resolver."""
    allowed = REGISTRY["operations"][operation]["parameters"]
    given = {k: v for k, v in parameters.items() if k != "selection"}
    return set(given) == set(allowed) and all(given[k] in values for k, values in allowed.items())
