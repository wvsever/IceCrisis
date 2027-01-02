"""Opt-in ageing controls for the existing AF-MATERIAL-002 wear channel.

The ranked paint map and renderer's localized runoff, corrosion and grime
remain the only spatial masks. These artistic coefficients control their
severity; they are not measured corrosion or service-life predictions.
"""
from dataclasses import dataclass
from math import expm1, isfinite
from numbers import Real

# Relative susceptibility, salt sensitivity, contact sensitivity.
# Do not apply age to glass (interior light), ice, snow or living foliage.
_RESPONSE = {
    "painted-boards": (1.0, .20, .35),
    "timber": (1.05, .15, .35),
    "painted-steel": (1.15, .80, .50),
    "corrugated": (1.0, .65, .25),
    "concrete": (.72, .35, .25),
    "roofing": (.85, .10, .20),
    "masonry": (.65, .25, .15),
    "metal": (.55, .50, .30),
    "moulded": (.65, .15, .65),
    "brick": (.55, .20, .10),
    "solar": (.25, .10, .05),
    "asphalt": (.85, .15, .75),
}


def _number(name, value, low, high):
    if (isinstance(value, bool) or not isinstance(value, Real)
            or not isfinite(value) or not low <= value <= high):
        raise ValueError(f"{name} must be finite and in [{low}, {high}]")
    return float(value)


@dataclass(frozen=True)
class WeatheringProfile:
    """Age in years; exposure, maintenance, salt and contact in [0, 1].

    Maintenance 1 means frequent maintenance, not a guarantee of pristine
    surfaces. Exposure represents cumulative outdoor weather, not current
    rain. Salt and contact represent local exposure conditions.
    """
    age_years: float
    exposure: float = .5
    maintenance: float = .5
    salt: float = 0.
    contact: float = 0.

    def __post_init__(self):
        _number("age_years", self.age_years, 0, 200)
        for name in ("exposure", "maintenance", "salt", "contact"):
            _number(name, getattr(self, name), 0, 1)

    def wear_for(self, surface, local_wear, variation=.5):
        """Return severity for the existing vertex tint alpha, not a new mask.

        Existing hand-authored wear becomes the local susceptibility when
        a profile is selected. Variation is supplied by the stable Kit.rand
        stream, independent of geometry tessellation and draw order.
        """
        if surface not in _RESPONSE:
            return local_wear
        local = _number("local_wear", local_wear, 0, 1)
        variation = _number("variation", variation, 0, 1)
        rate, salt, contact = _RESPONSE[surface]
        dose = (self.age_years / 18 * rate
                * (.15 + .85 * self.exposure + salt * self.salt + contact * self.contact)
                * (1 - .8 * self.maintenance)
                * min(1., .2 + 1.6 * local)
                * (.9 + .2 * variation))
        # Smooth saturation rather than uniformly maxing out old assets.
        return min(.85, -expm1(-dose))
