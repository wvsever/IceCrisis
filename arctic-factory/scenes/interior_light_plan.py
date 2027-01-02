"""Opt-in DEV preview lighting for declarative furnished cutaways.

Only authors instance-local spotlights for the shared AFR-03 renderer contract.
It never adds lights to gameplay, changes exposure, or transforms coordinates
to world space: the existing scene composer and renderer own those operations.
"""

MAX_LIGHTS = 8


def fixture_lights(design, instance_id):
    """Return light records for enabled fixtures in an untransformed cutaway."""
    if design.generator.name != "interior-cutaway":
        return []
    if design.shape is not None:
        raise ValueError(f"{instance_id}: shaped cutaways need transformed fixture anchors")
    lights = []
    for c in design.components:
        if c.type != "interior-ceiling-light" or not c.lit or not c.candela:
            continue
        x, y, z = c.position
        lights.append({
            "id": f"{instance_id}-{c.id}".replace("_", "-").replace(".", "-"),
            "position": [x, y - .075, z],
            "target": [x, 0, z],
            "color": list(c.light_colour),
            "intensityCandela": c.candela,
            "halfAngleDegrees": c.beam,
            "penumbra": .55,
            "rangeMetres": c.reach,
        })
    return lights


def attach_interior_lights(scene, parts, resolve):
    """Attach metadata from the exact definitions named by built part receipts."""
    pending, ids = [], set()
    for placement in scene["structures"]["placements"]:
        existing = placement.get("photographicLights", [])
        lights = list(existing)
        info = parts[placement["part"]].get("definition", {})
        if info.get("generator") == "interior-cutaway":
            design = resolve(info["id"])
            if design.part != placement["part"]:
                raise ValueError(f"{placement['id']}: definition/part mismatch")
            lights.extend(fixture_lights(design, placement["id"]))
        for light in lights:
            if light["id"] in ids:
                raise ValueError("duplicate photographic light id")
            ids.add(light["id"])
        pending.append((placement, lights))
    if len(ids) > MAX_LIGHTS:
        raise ValueError("interior review exceeds eight photographic lights; preview fewer parts")
    for placement, lights in pending:
        if lights:
            placement["photographicLights"] = lights
    return len(ids)
