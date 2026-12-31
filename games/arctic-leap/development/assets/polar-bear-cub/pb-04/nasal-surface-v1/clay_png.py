"""Compare original Blender PNGs without volatile textual render metadata.

Keep every other chunk, including compressed image data, colour information,
and dimensions, byte-identical. Never rewrite the evidence originals.
"""
import struct
import zlib

VOLATILE_TEXT = frozenset({
    b"File", b"Date", b"RenderTime",
    b"cycles.ViewLayer.total_time", b"cycles.ViewLayer.render_time",
    b"cycles.ViewLayer.synchronization_time",
})


def clay_payload(data):
    """Return exact PNG bytes minus narrowly allowlisted tEXt chunks."""
    signature = b"\x89PNG\r\n\x1a\n"
    if not data.startswith(signature):
        raise ValueError("Invalid clay PNG signature")
    offset = len(signature)
    chunks = [signature]
    seen_header = seen_data = False
    while offset < len(data):
        if len(data) - offset < 12:
            raise ValueError("Truncated clay PNG chunk")
        length, kind = struct.unpack_from(">I4s", data, offset)
        end = offset + length + 12
        if end > len(data):
            raise ValueError("Truncated clay PNG payload")
        payload = data[offset + 8:end - 4]
        crc, = struct.unpack_from(">I", data, end - 4)
        if zlib.crc32(kind + payload) != crc:
            raise ValueError("Invalid clay PNG CRC")
        if not seen_header:
            if kind != b"IHDR" or length != 13:
                raise ValueError("Missing clay PNG header")
            seen_header = True
        elif kind == b"IHDR":
            raise ValueError("Duplicate clay PNG header")
        if kind == b"IDAT":
            seen_data = True
        key, separator, _ = payload.partition(b"\0")
        if not (kind == b"tEXt" and separator and key in VOLATILE_TEXT):
            chunks.append(data[offset:end])
        if kind == b"IEND":
            if length != 0 or end != len(data) or not seen_data:
                raise ValueError("Invalid clay PNG end")
            return b"".join(chunks)
        offset = end
    raise ValueError("Missing clay PNG end")
