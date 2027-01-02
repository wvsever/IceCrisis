"""Every family of items.json as a generator: boulder is `generator: family-boulder`."""
from .. import items  # noqa: F401  it loads the modules that register families
from ..design import from_family
from ..families import FAMILIES

for _family in FAMILIES.values():
    from_family(_family)
