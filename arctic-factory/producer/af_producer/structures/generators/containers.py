"""Shipping containers, alone or stacked, with their lashings and the snow that settled round them."""
import numpy as np
from ..components import shipping_container, winter  # noqa: F401  they register their components
from ..design import Finish, component_type, generator, place
from ..harbour import GALV, RUST, _lod


def _lashing(k, c, materials):
    """Crossed rods with turnbuckles over the lower of two containers, at the door end."""
    if k.detail == 2:
        return
    for s in (-1, 1):
        a, b = np.array([s * 1.12, .10, -.02]), np.array([-s * 1.06, 2.70, -.04]); m = a + (b - a) * .30
        k.pipe([a, b], .014, "metal", GALV, .5, _lod(k, 6, 3), caps=False); k.pipe([a + (b - a) * .06, m], .030, "painted-steel", RUST, .7, _lod(k, 7, 3))


def _stands(p, components, materials):
    boxes = [(c, shipping_container.LENGTH[c.feet]) for c in components if c.type == "shipping-container"]
    if not boxes:
        yield "there is no container"
    for c, L in boxes:
        y = c.position[1]
        if y and not any(abs(b.position[1] + 2.6 - y) < .05 and abs(b.position[0] - c.position[0]) < 1.3 and abs(b.position[2] - c.position[2]) < (L + l) / 2 for b, l in boxes):
            yield f"{c.id} hangs in the air: nothing stands 2.6 m below it"


@generator("shipping-containers", check=_stands, parameters={}, materials=dict(paint=Finish("painted-steel", (.45, .12, .08), .36)),
           components=("shipping-container", "snow-bank", "icicle-row", component_type("lashing", _lashing)))
def shipping_containers(k, parameters, components, materials):
    place(k, components, materials)
