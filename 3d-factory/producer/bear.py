"""Young polar bear: distance-field anatomy with its coat, face and paws, skinned to its rig."""
import numpy as np

import bear_coat
import bear_face
import bear_distal
import blender_io as bio
import core
from bear_coat import FUR, NOSE, PAD, hair
from bear_motion import clips
from bear_rig import (ANKLE, ATTACHED, ELBOW, EYE, EYE_R, FORE_OUT, HIND_OUT, HIP, KNEE, RADII, SHIFT, SHOULDER, WRIST,
                      at, side_of, skeleton, reach, reach_young, NECK_STRETCH, HEAD_SCALE, NAPE, export_skeleton)
from bear_rig_contract import skin_diagnostics
from bear_groom_rest import export_normals, export_tips
from core import capsule, ellipsoid, loft, smax, smin, smoothstep
from bear_perf import body_relief, nearest_surface, sparse_dilate, StageProfile
from rig import limit, skin_weights
from bear_weights import isolate_distal_weights

# Skin outlines from the side and above: author z, top, bottom, half width. The coat adds 1.5 to 4 cm outside them.
# VP-01A: provisional late cub-of-year silhouette; the thorax is deeper than the tucked loin.
# Reference rationale and outstanding review: bear-anatomy.md. These are authored coordinates, not zoological measurements.
TRUNK = core.curve([
    (-.392, .528, .490, .012), (-.384, .548, .460, .036), (-.366, .574, .428, .066), (-.335, .603, .396, .091),
    (-.295, .632, .352, .115), (-.245, .668, .318, .138), (-.185, .686, .307, .149), (-.120, .684, .290, .158),
    (-.050, .672, .280, .162), (.020, .661, .273, .155), (.080, .660, .282, .149), (.125, .665, .305, .143),
    (.170, .670, .331, .131), (.215, .662, .367, .115), (.255, .650, .420, .096), (.300, .635, .475, .068), (.360, .615, .555, .030)])
SKULL = core.curve([
    (.250, .670, .620, .020), (.300, .705, .592, .050), (.345, .737, .577, .074), (.385, .754, .570, .086),
    (.420, .756, .572, .088), (.455, .748, .577, .081), (.485, .733, .583, .0640), (.510, .720, .589, .0530),
    (.535, .709, .594, .0465), (.565, .700, .598, .0395), (.588, .690, .603, .0350), (.600, .678, .605, .0325),
    (.610, .666, .609, .0275), (.618, .653, .618, .0205), (.624, .643, .630, .010)])


def paw(q, pivot, angle, front):
    """Broad paw in its own frame: z ahead of the wrist or ankle, x across."""
    s, c = np.sin(angle), np.cos(angle)
    x, z = q[..., 0] - pivot[0], q[..., 2] - (pivot - SHIFT)[2]
    p = np.stack([c * x - s * z, q[..., 1], s * x + c * z], -1)
    if front:
        d = capsule(p, (0, .092, -.004), (0, .054, .040), .050, .040, (.84, 1, 1))
        d = smin(d, ellipsoid(p, (0, .038, .036), (.068, .036, .048)), .025)
        d = smin(d, ellipsoid(p, (0, .034, .006), (.046, .033, .036)), .02)
    else:
        # Plantigrade hind foot: raised hock and continuous metatarsal volume.
        d = capsule(p, (0, .055, -.015), (0, .043, .090), .032, .034, (.94, 1, 1))
        d = smin(d, ellipsoid(p, (0, .036, .076), (.064, .035, .052)), .025)
        # The heel is a broad cushion of its own, wider than the leg above it.
        d = smin(d, ellipsoid(p, (0, .034, .004), (.043, .033, .042)), .022)
    toes = 1.0
    for knuckle, end, tip in bear_face.toes(front):
        toes = smin(toes, capsule(p, (knuckle, .050, tip - .046), (end, .0265, tip), .0165, .0190), .0060)
    # Short, thick toes that a pad of fat and skin joins almost to their ends.
    return smin(d, toes, .014) + bear_distal.dorsal_relief(p, bear_face.toes(front), bear_face.DIGIT_SCALE)


def socket(q, d):
    """A shallow bowl around each eye that opens along the gaze, so that neither brow nor muzzle stands in front of it."""
    eye = q - (EYE - SHIFT).astype(np.float32)
    turned = np.stack([eye @ bear_face.OUT, eye @ bear_face.UP, eye @ bear_face.GAZE], -1)
    return smax(d, -ellipsoid(turned, (-.0050, .0005, .0225), (.0190, .0088, .0170)), .004)


def facial_recesses(q, d):
    """Refine the orbit and ear bowl after union with the skull.

    q is already folded to the left half, in author-space metres.
    These are authored contours, not calibrated zoological measurements.
    """
    eye = q - (EYE - SHIFT).astype(np.float32)
    # A shallow outward-facing opening rather than a spherical hole entirely
    # inside the skull. Use the same optical frame as the separate eyelids.
    orbital = np.stack([eye @ bear_face.OUT, eye @ bear_face.UP,
                        eye @ bear_face.GAZE], axis=-1)
    aperture = ellipsoid(orbital, (0, 0, .012), (.0098, .0070, .0180))
    d = smax(d, -aperture, .0015)
    # Carve the bowl after blending the ear root into the skull, otherwise
    # the smooth union partially fills the recess. Keep the posterior wall.
    bowl = ellipsoid(q, (.092, .733, .359), (.0105, .0130, .0095))
    d = smax(d, -bowl, .002)
    # A shallow midline groove below the nose separates the upper muzzle
    # pads without cutting the mouth seam or changing the jaw attachment.
    x, y, z = np.moveaxis(q, -1, 0)
    groove = np.exp(-((x / .0045)**2 + ((y - .643) / .010)**2
                      + ((z - .613) / .014)**2))
    return d + .0020 * groove * smoothstep(.003, .009, y - bear_face.mouth(z))


def field(p):
    q = np.array(p, np.float32)
    q -= SHIFT.astype(np.float32)
    q[..., 0] = np.abs(q[..., 0])
    s = SHIFT
    d = loft(q, TRUNK, .16, 2.15)
    # Neck: deep and nearly as wide as the skull, without a waist.
    d = smin(d, capsule(q, (0, .550, .175), (0, .652, .365), .124, .088, (1.03, .94, 1)), .09)
    d = smin(d, loft(q, SKULL, .06, 2.4), .035)

    def add(shape, k):
        nonlocal d
        d = smin(d, shape, k)
    # Face: continuous cheek, restrained supraorbital ridge and paired
    # upper muzzle pads. Retain the skull, eye and lip landmarks.
    add(ellipsoid(q, (.058, .638, .408), (.046, .052, .060)), .034)
    add(capsule(q, (.037, .7085, .492), (.054, .705, .468), .007, .010), .026)
    add(ellipsoid(q, (.0170, .6415, .592), (.0200, .0160, .0270)), .014)
    ear = smax(ellipsoid(q, (.089, .726, .346), (.0225, .0225, .0135)), -ellipsoid(q, (.092, .733, .359), (.010, .013, .0060)), .005)
    add(ear, .030)
    d = socket(q, d)
    # Shoulder blade: a soft plate that shows on the side of the rib cage; keep the dorsal outline free of a brown-bear hump.
    add(capsule(q, (.075, .580, .130), SHOULDER - s, .050, .066, (1.12, 1, .94)), .040)
    add(ellipsoid(q, (.064, .425, .205), (.068, .095, .060)), .06)
    # Broad proximal upper arm and triceps narrow towards the elbow; the lower arm tapers towards the carpus.
    add(capsule(q, SHOULDER - s, ELBOW - s, .078, .060, (1.08, 1, 1)), .05)
    add(ellipsoid(q, (.114, .385, .085), (.052, .095, .064)), .045)
    add(capsule(q, ELBOW - s, WRIST - s, .067, .051, (1.06, 1, 1)), .036)
    add(capsule(q, (.128, .335, .080), (.126, .285, .066), .026, .024), .03)
    # Croup, thigh, ham, knee, calf, hock and heel.
    add(ellipsoid(q, (.092, .425, -.225), (.073, .155, .120)), .07)
    add(ellipsoid(q, (.094, .375, -.285), (.055, .140, .072)), .08)
    add(capsule(q, (.104, .400, -.190), KNEE - s, .077, .042, (1.05, 1, .94)), .07)
    add(ellipsoid(q, (.106, .347, -.158), (.052, .088, .092)), .06)
    # Fat between the hams, under the tail, so that a bent bear does not split into two halves.
    add(ellipsoid(q, (0, .415, -.292), (.050, .090, .055)), .07)
    # The thighs meet low between the legs, so that little daylight shows from behind.
    add(ellipsoid(q, (.050, .320, -.245), (.052, .108, .090)), .065)
    # Defined knee, calf and hock rather than a continuous cylindrical hind leg.
    add(capsule(q, KNEE - s, ANKLE - s, .056, .035, (1.06, 1, .96)), .045)
    add(ellipsoid(q, (.124, .238, -.228), (.046, .080, .052)), .040)
    add(capsule(q, (.100, .400, -.302), (.120, .185, -.290), .066, .033), .06)
    add(capsule(q, (.120, .200, -.262), (.117, .070, -.328), .024, .027), .03)
    # A short flat tail that lies on the rump and stands clear of it only at its end.
    add(capsule(q, (0, .535, -.352), (0, .455, -.386), .022, .012, (.72, 1, 1)), .036)
    low = q[..., 1] < .20
    if low.any():
        near = q[low]
        for pivot, angle, front in ((WRIST, FORE_OUT, True), (ANKLE, HIND_OUT, False)):
            d[low] = smin(d[low], paw(near, pivot, angle, front), .022)
    # PB-05: carve restrained distal joint contours, leaving sole and proximal anatomy intact.
    d = d + bear_distal.wrist_relief(q, WRIST - s, ANKLE - s)
    # The lower jaw is narrower and shorter than the lips above it.
    d = d + .0030 * smoothstep(.0015, -.0050, q[..., 1] - bear_face.mouth(q[..., 2])) * smoothstep(.495, .535, q[..., 2])
    # The upper lip hangs as a soft fold over the lower one, fullest beside the canines, so the mouth is a shadow and not a line.
    over = q[..., 1] - bear_face.mouth(q[..., 2])
    d = d - .0024 * np.exp(-((over - .0045) / .0042) ** 2) * smoothstep(.505, .540, q[..., 2]) * (1 - .6 * smoothstep(.594, .612, q[..., 2]))
    # Flesh of the lids around the ball, open in front, so the coat reaches the eye and the sliding lids stay out of sight.
    ball = q - (EYE - s).astype(np.float32)
    flesh = smax(np.linalg.norm(ball, axis=-1) - (EYE_R + .0046), (1 - np.minimum(bear_face.around_eye(ball), 2)) * .009, .0015)
    d = smin(d, flesh, .008)
    # The socket: wherever the brow goes, the skin stays behind the front of the eye.
    d = smax(d, EYE_R - .0025 - np.linalg.norm(q - (EYE - s).astype(np.float32), axis=-1), .003)
    d = facial_recesses(q, d)
    # The skin under the nose may not close the nostrils from inside.
    d = smax(d, .0015 - bear_face.nostril(q), .001)
    # Fat, muscle and bone under a loose skin: no two places are quite alike.
    p = np.asarray(p, np.float32)
    # Keep authored cranial recesses symmetric: fade asymmetric body relief
    # out before the upper skull and ear bowl, without changing torso relief.
    body = (smoothstep(.12, .25, q[..., 1]) * smoothstep(.40, .30, q[..., 2])
            * smoothstep(.72, .66, q[..., 1]))
    # The rump carries the thickest fat, which evens it out.
    even = 1 - .75 * smoothstep(-.10, -.24, q[..., 2]) * smoothstep(.34, .44, q[..., 1])
    d = d - body_relief(p, body, even)
    return smax(d, .0065 - q[..., 1], .006)


def verify_heel_pad_embedding():
    """Reject an exposed heel-pad attachment rim in the authored skin field.

    This samples the actual pad generator on both hind paws before meshing.
    It does not certify the decimated surface or posed contact.
    """
    rim_segments = 14
    v, _ = bear_face.pad(.004, .012,
                         lambda a: (.0165 * np.cos(a), .0150 * np.sin(a)),
                         .0056, .0012, segments=rim_segments)
    for side in (-1, 1):
        points = bear_face.paw_place(v[-rim_segments:], False, side)
        distances = field(points)
        if not np.isfinite(distances).all() or np.max(distances) >= -.0005:
            raise ValueError("Hind heel pad attachment rim is not embedded in skin")


def enlarge(v):
    """Pull the head, nose and pads apart for the texture layout, so fine skin gets more texels."""
    out = np.array(v)
    for center, reach, factor in ((at(0, .66, .53), .13, 1.7),):
        d = out - center
        out = center + d * (1 + (factor - 1) * smoothstep(reach * 1.6, reach * .6, np.linalg.norm(d, axis=1)))[:, None]
    return out


def soften(tri, values, fixed, passes):
    """Average values over neighbouring vertices, keeping the fixed ones."""
    e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])
    e = np.concatenate([e, e[:, ::-1]])
    count = np.maximum(np.bincount(e[:, 0], minlength=len(values)), 1)[:, None]
    for _ in range(passes):
        near = np.stack([np.bincount(e[:, 0], values[e[:, 1], k], len(values)) for k in range(values.shape[1])], 1) / count
        values = np.where(fixed[:, None], values, .5 * values + .5 * near)
    return values


def nearest(points, among):
    return nearest_surface(points, among)


def weigh(verts, tri, kind, bones):
    """Joint weights of the skin; soft masses, lips, nose and pads get theirs by hand."""
    radii = {n: RADII[n.partition(".")[0]] for n in bones if n.partition(".")[0] not in ATTACHED}
    names, w = skin_weights(verts, tri, bones, radii, side_of, 8)
    # Every joint is exported, so soft parts always find the ones they hang from.
    names = names + [n for n in bones if n not in names]
    w = np.concatenate([w, np.zeros((len(verts), len(names) - w.shape[1]))], 1)

    def pull(joint, share):
        nonlocal w
        w = w * (1 - share[:, None]) + np.eye(len(names))[names.index(joint)] * share[:, None]
    q = verts - SHIFT
    # Hips and shoulders turn far; a wide, gradual share keeps their volume where a narrow one would dent.
    w = soften(tri, w, (q[:, 1] < .14) | (q[:, 2] > .24), 36)
    pull("belly", .60 * np.exp(-(((q - [0, .325, -.045]) / [.135, .075, .150]) ** 2).sum(1)))
    for side, m in (("L", 1), ("R", -1)):
        pull("ham." + side, .38 * np.exp(-(((q - [m * .095, .430, -.325]) / [.075, .110, .070]) ** 2).sum(1)))
    # The lower lip belongs to the jaw outright, so the mouth opens along the cut.
    upper = q[:, 1] > bear_face.mouth(q[:, 2])
    below = bear_face.mouth(q[:, 2]) - q[:, 1]
    pull("head", smoothstep(.465, .500, q[:, 2]) * smoothstep(.040, .004, below))
    share = bear_face.jaw_share(q[:, 2])
    pull("jaw", ~upper * (share + (1 - share) * .35 * smoothstep(.002, .028, below) * smoothstep(.455, .500, q[:, 2])))
    pull("head", (kind == NOSE) * 1.)
    # Keep distal limb influences local before the pads inherit skin weights.
    # The upper body and facial attachments remain untouched.
    w = isolate_distal_weights(verts, names, w, bones)
    pads, fur = np.nonzero(kind == PAD)[0], np.nonzero(kind == FUR)[0]
    w[pads] = w[fur[nearest(verts[pads], verts[fur])]]
    return names, limit(w)


def clear_of_skin(evaluate, verts, tip, passes=4):
    """In the hollow of the throat hair that lies back would grow into the neck behind it. Lift it until its half and its end are outside, at the same length."""
    tip, length = tip.copy(), np.linalg.norm(tip, axis=1)
    for _ in range(passes):
        for t in (.5, 1):
            at = verts + tip * t
            lack = np.maximum(.22 * t * length - evaluate(at.astype(np.float32)), 0) * smoothstep(.34, .26, verts[:, 2])
            low = lack > 1e-5
            if low.any():
                away = core.gradient(evaluate, at[low].astype(np.float32), .002)
                tip[low] += away / np.maximum(np.linalg.norm(away, axis=1, keepdims=True), 1e-9) * (lack[low] / t)[:, None]
        tip *= (length / np.maximum(np.linalg.norm(tip, axis=1), 1e-9))[:, None]
    return tip


def young_fluff(q):
    """How much longer a cub's hair is than an adult's: fluffy all over, but short on the muzzle and gone at the lips, which it would hide."""
    muzzle = smoothstep(.495, .545, q[:, 2]) * smoothstep(.720, .675, q[:, 1])
    lips = np.abs(q[:, 1] - bear_face.mouth(q[:, 2]))
    beside = smoothstep(bear_face.LIP_CORNER - .006, bear_face.LIP_CORNER + .010, q[:, 2])
    return (1.15 - .60 * muzzle) * (1 - beside * (1 - smoothstep(.0015, .0070, lips)))


def build(texture=2048, lock_count=3450, step=.0055, skin_triangles=28600, young=False):
    """`young`: with the proportions of a cub of a few months, and a fluffier coat."""
    draw = reach_young if young else reach
    profile = StageProfile("bear-build")
    evaluate = profile.wrap_field(field)
    verify_heel_pad_embedding()
    bio.reset()
    profile.mark("preflight")
    verts, quads = core.surface_nets(evaluate, (-.27, -.02, -.72), (.27, .82, .62), step)
    profile.mark("implicit-surface-nets")
    verts, quads = core.largest_component(verts, quads)
    verts, tri = bio.decimate(verts, bio.triangles(quads, verts), skin_triangles)
    verts, tri = bear_face.cut_mouth(verts.astype(np.float64), tri)
    # The cut can leave points that no triangle uses any more; they would have no joint to follow.
    used, tri = np.unique(tri, return_inverse=True)
    verts, tri = verts[used], tri.reshape(-1, 3)
    profile.mark("component-decimation-mouth-cut")
    n = core.gradient(evaluate, verts.astype(np.float32), .002).astype(np.float64)
    parts = [(verts, tri, n / np.linalg.norm(n, axis=1, keepdims=True))]
    parts += [(v.astype(np.float64), t, bear_face.smooth_normals(v, t)) for v, t in (bear_face.nose(), bear_face.pads())]
    kinds = np.repeat([FUR, NOSE, PAD], [len(v) for v, _, _ in parts])
    joined, normals = (np.concatenate([p[i] for p in parts]) for i in (0, 2))
    start = np.cumsum([0] + [len(v) for v, _, _ in parts])
    # Check and repair tangent frames on the actual exported positions.
    # The final neck/head reach can change a valid author-space tangent into
    # a degenerate one. Keep the original positions for coat baking and skinning.
    exported = draw(joined)
    # The author normals remain the inputs for the procedural texture, groom
    # and card generation. Only export geometry uses the transported normals.
    exported_normals = export_normals(joined, normals, draw)
    known = {v.tobytes(): i for i, v in enumerate(exported)}

    def source(v):
        return np.array([known[x.tobytes()] for x in v])

    export_verts, tri, uv, export_n = bio.surface(
        exported, np.concatenate([t + s for (_, t, _), s in zip(parts, start)]),
        lambda v: exported_normals[source(v)], spread=lambda v: enlarge(joined[source(v)]))
    profile.mark("normals-and-uv")
    indices = source(export_verts)
    verts, kind, normals = joined[indices], kinds[indices], normals[indices]
    bones = skeleton()
    names, weights = weigh(verts, tri, kind, bones)
    profile.mark("skinning-weights")

    # Texture: everything is authored in space and baked, so no seam can show.
    baked, mask = core.rasterize(uv, np.arange(len(uv)).reshape(-1, 3),
                                 np.concatenate([verts, normals, kind[:, None]], 1).astype(np.float32), tri, texture,
                                 max_batch_pixels=750_000)
    profile.mark("texture-rasterize")
    points = baked[mask].astype(np.float64)
    points[:, 3:6] /= np.maximum(np.linalg.norm(points[:, 3:6], axis=1, keepdims=True), 1e-6)
    made = [bear_coat.coat(x[:, :3], x[:, 3:6], np.rint(x[:, 6])) for x in np.array_split(points, len(points) // 400_000 + 1)]
    color, rough, occ, relief = (np.concatenate(x) for x in zip(*made))
    del points, made
    profile.mark("texture-coat-evaluation")
    height = np.zeros(mask.shape, np.float32)
    height[mask] = relief
    normal = core.normal_from_height(height, mask, baked[..., :3], .8)
    maps = np.zeros((*mask.shape, 6), np.float32)
    maps[mask] = np.concatenate([color, occ[:, None], rough[:, None], np.zeros((len(occ), 1))], 1)
    # The baked attributes and coat intermediates are no longer needed.
    del baked, height, color, rough, occ, relief
    profile.mark("texture-normal-and-map-assembly")
    maps = sparse_dilate(maps, mask)
    del mask
    profile.mark("texture-atlas-padding")
    body = bio.mesh_object("Bear body", export_verts, tri, uv, export_n)
    body.data.materials.append(bio.material("bear-coat", core.to8(maps[..., :3]), core.to8(maps[..., 3:]), core.encode_normal(normal)))
    del maps, normal
    profile.mark("texture-encode-and-material")
    tip = hair(verts, normals) * (kind == FUR)[:, None]
    tip = soften(tri, tip, np.linalg.norm(tip, axis=1) < 1e-6, 3)
    tip = clear_of_skin(evaluate, verts, tip)
    # UV payload is a displacement in export rest space, just like card
    # positions. Keep the original author-space tip for sampling the locks.
    export_tip = export_tips(verts, tip, draw)
    if young:
        export_tip = export_tip * young_fluff(verts - SHIFT)[:, None]
    bio.extra(body, tri, np.concatenate([export_tip, bear_coat.clumping(verts)[:, None]], 1))
    profile.mark("groom-payload")
    # Grooming channels are payloads, not the normal map's tangent UV set.
    body.data.uv_layers.active = body.data.uv_layers["UVMap"]
    body.data.uv_layers["UVMap"].active_render = True

    rng = np.random.default_rng(3)
    a, b, c = verts[tri[:, 0]], verts[tri[:, 1]], verts[tri[:, 2]]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    face = rng.choice(len(tri), lock_count * 8, p=area / area.sum())
    share = rng.dirichlet((1, 1, 1), len(face))
    p, n, t, w = ((x[tri[face]] * share[..., None]).sum(1) for x in (verts, normals, tip, weights))
    cv, ct, cuv, cn, cw = bear_coat.locks(p, n / np.linalg.norm(n, axis=1, keepdims=True), t, w, lock_count, 2)
    fur = bio.mesh_object("Bear fur cards", draw(cv), ct, cuv, export_normals(cv, cn, draw))
    fur.data.materials.append(bio.material("bear-fur", bear_coat.lock_texture(), roughness=.85, cutout=True))

    profile.mark("fur-cards")
    detail, material, weight = [], [], []

    def add(part, index, joint, jaw=None):
        """jaw, per vertex, is the share that follows the jaw instead of the joint."""
        row = np.zeros((len(part[0]), len(names)))
        row[:, names.index(joint)] = 1
        if jaw is not None:
            row *= 1 - jaw[:, None]
            row[:, names.index("jaw")] += jaw
        detail.append(part), weight.append(row), material.append(np.full(len(part[1]), index))
    for side, m in (("L", 1), ("R", -1)):
        add(bear_face.mirror(bear_face.eye(), m), 0, "head")
        add(bear_face.mirror(bear_face.eye_rim(), m), 2, "head")
        add(bear_face.mirror(bear_face.lid(True), m), 2, "lid." + side)
        add(bear_face.mirror(bear_face.lid(False), m), 2, "lidlow." + side)
    for part, joint in bear_face.claws():
        add(part, 1, joint)
    for part, joint in bear_face.jaws():
        inside = np.array(part[0], float)
        for _ in range(3):  # gums and tongue stay well below the skin of the narrow jaw
            inside -= core.gradient(evaluate, inside.astype(np.float32), .002) * np.maximum(evaluate(inside) + .0045, 0)[:, None]
        add((inside, *part[1:]), 2, joint)
    upper, lower = bear_face.lips(bear_face.lip_path(evaluate), 1.2 if young else 1.0)
    add(upper, 2, "head")
    add(lower, 2, "head", bear_face.jaw_share(lower[0][:, 2] - SHIFT[2]))
    skin = tri[(kind[tri] == FUR).all(1)]
    part, jaw = bear_face.lining(verts, skin, evaluate)
    add(part, 2, "head", jaw)
    start = np.cumsum([0] + [len(d[0]) for d in detail])
    face = bio.mesh_object("Bear eyes and claws", draw(np.concatenate([d[0] for d in detail])),
                           np.concatenate([d[1] + s for d, s in zip(detail, start)]), np.concatenate([d[2] for d in detail]),
                           np.concatenate([d[3] for d in detail]), np.concatenate(material))
    wet, wet_orm = bear_face.atlas()
    face.data.materials.append(bio.material("bear-eye", bear_face.eye_texture(), roughness=.12))
    face.data.materials.append(bio.material("bear-claw", bear_face.claw_texture(), roughness=.42))
    face.data.materials.append(bio.material("bear-mouth", wet, wet_orm))

    profile.mark("facial-details")
    bones = export_skeleton(bones, draw)
    # Verify the exact matrices passed to Blender, including detail and groom
    # influences, rather than only testing the pre-export body weighting.
    fur_weights = limit(cw)
    detail_weights = limit(np.concatenate(weight))
    for label, obj, matrix in (("body", body, weights), ("fur", fur, fur_weights),
                               ("details", face, detail_weights)):
        if len(matrix) != len(obj.data.vertices):
            raise ValueError(f"{label}: skin weight/vertex count mismatch")
        try:
            skin_diagnostics(names, matrix, bones)
        except ValueError as exc:
            raise ValueError(f"{label}: {exc}") from exc
    rig = bio.armature("Bear rig", bones)
    bio.bind(body, rig, names, weights)
    bio.bind(fur, rig, names, fur_weights)
    bio.bind(face, rig, names, detail_weights)
    bio.animate(rig, clips(bones, young))
    profile.mark("rig-bind-animation")
    print("triangles: skin", len(tri), "locks", len(ct), "details", sum(len(d[1]) for d in detail))
    lo, hi = draw(verts).min(0), draw(verts).max(0)
    return {"origin": "ground-center",
            "collision": {"type": "capsule", "center": [0, .36, 0], "size": [.38, .54, .88]} if young else {"type": "capsule", "center": [0, .40, 0], "size": [.36, .60, 1.05]},
            "dimensions": (hi - lo).round(4).tolist()}
