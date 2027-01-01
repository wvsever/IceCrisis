"""The structure assets and the review islet. Each generator module lists its objects in PARTS."""
import importlib

HOUSES, PLATFORMS, SHIPS, PROPS, LANDMARK, YARD = "AF-HOUSE-001", "AF-PLATFORM-001", "AF-SHIP-001", "AF-PROP-001", "AF-LANDMARK-001", "AF-TERRAIN-002"
MODULES = {HOUSES: "houses", PLATFORMS: "platforms", SHIPS: "ships", PROPS: "props", LANDMARK: "landmark"}
ASSETS = (*MODULES, YARD)


def parts_of(asset):
    """The parts of one asset, by module, so that one asset can be built without the others."""
    return importlib.import_module(f"{__package__}.{MODULES[asset]}").PARTS
