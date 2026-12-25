# Cub candidate review

Original reference: pack-2.3/characters/idle-characters.png and action-poses.png on main. Orange beanie, charcoal winter clothing, gloves, boots and backpack retained. Two generated sheets were cropped, cleaned of low-opacity background and stray alpha, and packed into 1448x1086 RGBA sheets. The cub is deliberately reduced to approximately 350 px standing height. Ground poses share a 470 px cell baseline; airborne and aquatic frames have pose-specific offsets.

Structural checks mirror the repository validator for these two sheets only. Full repository validation, in-game scale comparison and animation acceptance are not verified. Generated source poses have minor differences in boots, jacket stitching, facial expression, and gait; inspect previews before promotion to accepted assets.

Binary transfer: Python Base64 encoding followed by GitHub blob creation; both returned Git blob SHA-1 values exactly match the locally computed hashes. SHA-256 checksums and frame bounds are in structural.json. The separate local review archive includes GIF previews; those GIFs have not been transferred in this commit.

Review requested before merge. No unrelated assets or gameplay files changed.
