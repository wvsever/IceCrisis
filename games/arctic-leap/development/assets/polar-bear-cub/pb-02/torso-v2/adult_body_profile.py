"""PB-02 v2: original adult female body contour proposal, in author-space metres."""
import numpy as np


def smooth(a, b, x):
    t = np.clip((x-a)/(b-a), 0., 1.)
    return t*t*(3.-2.*t)


def displacement(q):
    x, y, z = np.moveaxis(np.asarray(q), -1, 0)
    x = np.abs(x)
    gate = (smooth(.33,.40,y)*(1-smooth(.68,.75,y))
            *smooth(-.36,-.29,z)*(1-smooth(.23,.30,z))
            *(1-smooth(.19,.25,x)))
    def mass(cx,cy,cz,wx,wy,wz):
        return np.exp(-((x-cx)/wx)**2-((y-cy)/wy)**2-((z-cz)/wz)**2)
    # Negative field offsets add volume; positive offsets remove it.
    # Broaden the rib cage behind the scapula; retain the proximal limb envelope.
    rib = -.023*mass(.135,.47,.045,.080,.115,.14)
    scapula = -.012*mass(.13,.53,.12,.065,.09,.08)
    # Keep lateral pelvic muscle but lower the conspicuous dorsal croup.
    pelvic = -.010*mass(.13,.49,-.24,.065,.09,.08)
    croup = .027*mass(0,.68,-.215,.095,.075,.105)
    neck = .016*mass(.045,.65,.19,.085,.07,.08)
    # Separate midline-only chest/abdominal adjustment, away from lateral limbs.
    ventral_gate = (smooth(.265,.29,y)*(1-smooth(.33,.38,y))
                    *smooth(-.12,-.07,z)*(1-smooth(.12,.17,z))
                    *(1-smooth(.045,.085,x)))
    ventral = -.016*mass(0,.30,.055,.06,.055,.10)*ventral_gate
    return gate*(rib+scapula+pelvic+croup+neck)+ventral


def review_field(baseline, shift):
    shift = np.asarray(shift)
    if shift.shape != (3,) or not np.isfinite(shift).all():
        raise ValueError("Invalid producer coordinate shift")
    def field(points):
        p = np.asarray(points)
        original = np.asarray(baseline(p))
        return (original + displacement(p-shift)).astype(original.dtype, copy=False)
    return field
