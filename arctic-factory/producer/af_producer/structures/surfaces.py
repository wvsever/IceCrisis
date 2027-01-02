"""The surfaces of the `af-structure` material. The index is stored in the alpha channel of a vertex mask.

The order is part of the contract with runtime/src/structure.js: append, never reorder.
`tile` is the size in metres of one repeat of the texture set. Boards and planks run along U, ridges, streaks and
drips run along V, which points down. `None` means the runtime draws the surface without a texture set.
"""
SURFACES = (
    ("painted-boards", 4.0),   # painted timber cladding; the tint is the paint, wear bares grey wood
    ("timber", 4.0),           # bare weathered planks and beams; the tint multiplies the wood
    ("painted-steel", 4.0),    # hull and deck plate; wear brings rust along welds and edges
    ("corrugated", 4.0),       # painted corrugated sheet, ridges along V
    ("concrete", 4.0),
    ("roofing", 4.0),          # bitumen felt in strips along U
    ("masonry", 4.0),          # mortared rubble stone
    ("metal", 4.0),            # bare galvanised steel: rails, lattice, grating frames
    ("moulded", 4.0),          # smooth painted plastic, glass fibre, rubber, rope, canvas
    ("glass", None),           # window; the tint is what is behind it, wear is how strongly it is lit from inside
    ("snow", None),            # modelled snow: roof caps, drifts
    ("ice", None),             # frozen spray, icicles, ice on piles; the tint colours it, wear is how milky it is
    ("brick", 4.0),            # bricks in stretcher bond, courses along U; the tint multiplies the brick
    ("solar", 4.0),            # glazed solar cells, 24 by 24 in a tile; the tint multiplies them
    ("foliage", 4.0),          # needles, leaves and bark in close-up; the tint is the plant
    ("asphalt", 4.0),          # worn road surface with stones in tar; the tint multiplies it, 1 is a dry old road
    ("facade-coating", 4.0),    # satin dielectric coating; no baked panel seams
    ("coated-aluminium", 4.0),  # painted extrusion; dielectric topcoat
    ("brushed-stainless", 4.0), # exposed metal, no galvanized zinc spangle
    ("concrete-paving", 4.0),   # fine aggregate and cement matrix; joints are geometry
    ("road-paint", 4.0),        # dry worn traffic-marking coating; tint selects white/yellow
)
INDEX = {name: i for i, (name, _) in enumerate(SURFACES)}
TILE = {name: tile or 1.0 for name, tile in SURFACES}
