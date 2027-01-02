"""CPU/Cycles arithmetic for Arctic Engine's exponential airBetween model.

The operation callback can evaluate numbers or build Blender math nodes.
Keep the datum, shallow-segment threshold and bounds aligned with
arctic-engine/tsl/haze.ts; no Blender dependency is required to test the graph.
"""


def air_between(op, start, end, scale):
    """Mean relative density along a straight segment; scale must be positive."""
    def air(height):
        return op("EXPONENT", op("MULTIPLY", op("MAXIMUM", height, 0), -1 / scale))

    def choose(condition, yes, no):
        return op("ADD", op("MULTIPLY", condition, yes),
                  op("MULTIPLY", op("SUBTRACT", 1, condition), no))

    lo, hi = op("MINIMUM", start, end), op("MAXIMUM", start, end)
    rise = op("SUBTRACT", hi, lo)
    a, b = op("MAXIMUM", lo, 0), op("MAXIMUM", hi, 0)
    above = op("SUBTRACT", b, a)
    below = op("SUBTRACT", op("MINIMUM", hi, 0), op("MINIMUM", lo, 0))
    column = choose(op("LESS_THAN", above, scale * 0.001),
                    op("MULTIPLY", air(op("MULTIPLY", op("ADD", a, b), 0.5)), above),
                    op("MULTIPLY", op("SUBTRACT", air(a), air(b)), scale))
    mean = choose(op("LESS_THAN", rise, 1e-5),
                  air(op("MULTIPLY", op("ADD", lo, hi), 0.5)),
                  op("DIVIDE", op("ADD", column, below), op("MAXIMUM", rise, 1e-5)))
    return op("MINIMUM", 1, op("MAXIMUM", 0, mean))


def ray_air_between(op, hit_height, incoming_up, length, scale):
    """Reconstruct the previous endpoint using Geometry.Incoming and Ray Length.

    Incoming points towards the origin of the segment, in world coordinates.
    Blender's vertical axis is Z; the engine's is Y.
    """
    start = op("ADD", hit_height, op("MULTIPLY", incoming_up, length))
    return air_between(op, start, hit_height, scale)
