"""Strict YAML for Factory definitions: mappings, sequences, strings, numbers and booleans, and nothing else.

Refused, with file and line: tags, anchors, aliases, merge keys, duplicate or non-text keys, empty values, several documents,
NaN and infinity, and numbers that YAML versions read differently (010, 0x10). `yes`, `no`, `on` and dates are plain text.
"""
import math
import re
from .vendor.pyyaml.error import YAMLError
from .vendor.pyyaml.events import (AliasEvent, DocumentStartEvent, MappingEndEvent, MappingStartEvent, ScalarEvent, SequenceEndEvent,
                                   SequenceStartEvent, StreamEndEvent)
from .vendor.pyyaml.parser import Parser
from .vendor.pyyaml.reader import Reader
from .vendor.pyyaml.scanner import Scanner

MOST_BYTES, DEEPEST = 256 * 1024, 16
WHOLE = re.compile(r"[-+]?(0|[1-9][0-9]*)")
DECIMAL = re.compile(r"[-+]?([0-9]+\.[0-9]*|\.[0-9]+|[0-9]+(?=[eE]))([eE][-+]?[0-9]+)?")
DOUBTFUL = re.compile(r"[-+]?(0[0-9]+|0[xob][0-9a-fA-F]+|\.inf|\.nan)|~|null", re.I)


class DefinitionError(ValueError):
    """A definition that cannot be used; the message says where and why."""


class _Events(Reader, Scanner, Parser):
    def __init__(self, text):
        Reader.__init__(self, text); Scanner.__init__(self); Parser.__init__(self)


def load(data: bytes, where="YAML"):
    """The one document in `data`."""
    def fail(event, why):
        raise DefinitionError(f"{where}:{event.start_mark.line + 1}: {why}")

    def scalar(event):
        text = event.value
        if event.style is not None:                             # quoted or block text
            return text
        if text in ("true", "false"):
            return text == "true"
        if WHOLE.fullmatch(text):
            if len(text) > 16:
                fail(event, f"{text} has too many digits")
            return int(text)
        if DECIMAL.fullmatch(text):
            if not math.isfinite(float(text)):
                fail(event, f"{text} is too large")
            return float(text)
        if not text or DOUBTFUL.fullmatch(text):
            fail(event, "empty value" if not text else f"write {text} as a decimal number, or quote it")
        return text

    def value(event, depth):
        if isinstance(event, AliasEvent) or getattr(event, "anchor", None):
            fail(event, "anchors and aliases are not allowed; use extends, styles or assemblies")
        if getattr(event, "tag", None):
            fail(event, f"tag {event.tag} is not allowed")
        if depth > DEEPEST:
            fail(event, f"nested deeper than {DEEPEST} levels")
        if isinstance(event, ScalarEvent):
            return scalar(event)
        if isinstance(event, SequenceStartEvent):
            items = []
            while not isinstance(event := parser.get_event(), SequenceEndEvent):
                items.append(value(event, depth + 1))
            return items
        assert isinstance(event, MappingStartEvent)
        made = {}
        while not isinstance(event := parser.get_event(), MappingEndEvent):
            key = value(event, depth + 1)
            if not isinstance(key, str) or key == "<<":
                fail(event, f"key {key!r} must be text, and merge keys are not allowed")
            if key in made:
                fail(event, f"duplicate key {key!r}")
            made[key] = value(parser.get_event(), depth + 1)
        return made

    if len(data) > MOST_BYTES:
        raise DefinitionError(f"{where}: larger than {MOST_BYTES} bytes")
    try:
        parser = _Events(data.decode("utf-8"))
        parser.get_event()                                      # start of the stream
        if not isinstance(parser.get_event(), DocumentStartEvent):
            raise DefinitionError(f"{where}: empty")
        result = value(parser.get_event(), 0)
        parser.get_event()                                      # end of the document
        if not isinstance(event := parser.get_event(), StreamEndEvent):
            fail(event, "only one document is allowed")
        return result
    except UnicodeDecodeError as error:
        raise DefinitionError(f"{where}: not UTF-8: {error}") from None
    except YAMLError as error:
        raise DefinitionError(f"{where}: {' '.join(str(error).split())}") from None
