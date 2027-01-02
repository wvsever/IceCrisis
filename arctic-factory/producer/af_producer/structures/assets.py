"""The structure assets, the review islet and the surveyed skerries. Each generator module lists its objects in PARTS; items.json lists those made
from families, and the YAML files in definitions/ those made by declarative generators."""
import importlib

HOUSES, PLATFORMS, SHIPS, PROPS, LANDMARK = "AF-HOUSE-001", "AF-PLATFORM-001", "AF-SHIP-001", "AF-PROP-001", "AF-LANDMARK-001"
YARD, SKERRIES = GROUNDS = "AF-TERRAIN-002", "AF-TERRAIN-003"     # what other things stand on
MODULES = {HOUSES: "houses", PLATFORMS: "platforms", SHIPS: "ships", PROPS: "props", LANDMARK: "landmark"}
ROCKS, ICEFORMS, PLANTS, CAMP, COURSE, RUINS, STATION, RIMS, ROADS = ITEMS = ("AF-ROCK-001", "AF-ICEFORM-001", "AF-PLANT-001", "AF-PROP-002", "AF-COURSE-001", "AF-RUIN-001", "AF-STATION-001", "AF-SEAICE-002", "AF-ROAD-001")
MODULES |= {asset: "items" for asset in ITEMS}        # made from families as items.json says
DEFINED = ("AF-HOUSE-002", "AF-STATION-002", "AF-HARBOUR-001", "AF-OFFICE-001", "AF-INDUSTRY-001", "AF-SHIP-002", "AF-NATURE-001")
# Every part of those comes from a YAML definition; there is none as long as there is no definition.
MODULES |= {asset: "defined" for asset in DEFINED}
ASSETS = (*MODULES, *GROUNDS)


def parts_of(asset):
    """The parts of one asset, by module, so that one asset can be built without the others."""
    module = importlib.import_module(f"{__package__}.{MODULES[asset]}")
    return importlib.import_module(f"{__package__}.definitions").parts(asset, module.parts(asset) if asset in ITEMS else module.PARTS)
