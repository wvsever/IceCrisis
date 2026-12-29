# VP-01A — juvenile polar bear anatomical contour study

Baseline: `b171d7ba32f58419baacf5758d0873a02254d3c8`. Design age: approximately 9–12 months (late cub-of-year), not a newborn or a miniature adult. This is a provisional authored geometry change, not a measured biological reconstruction, validated Blender master, accepted asset or authorization to publish.

## References

- [US Fish and Wildlife Service, A Polar Bear Year: Spring](https://stage.fws.gov/story/polar-bear-year-spring): identifies the pictured cubs following their mother as approximately nine months old. Use for age-specific silhouette and relative limb/body development, not absolute scale.
- [Toronto Zoo, Humphrey Explores the Big Polar Bear Habitat](https://www.youtube.com/watch?v=e5Quqq92gDE): zoo identifies Humphrey as just under nine months; supplemental moving quadrupedal reference, not a calibrated measurement.
- [International Association for Bear Research and Management, Ursus maritimus](https://www.bearbiology.org/the-eight-bear-species/ursus-maritimus-polar-bear/): elongated neck, absence of the characteristic brown-bear shoulder hump, large paws for load distribution and swimming.
- [Endo et al. (2001), musculoskeletal system of the neck, PMID 11206987](https://pubmed.ncbi.nlm.nih.gov/11206987/): specialized cervical musculature; supports retaining a continuous muscular neck rather than an isolated spherical head.
- [San Diego Zoo Wildlife Alliance, physical characteristics](https://ielc.libguides.com/sdzg/factsheets/polarbear/characteristics): thick elongated neck, broad feet and five toes per foot.

Links are observational/biological references only. No source image, texture, video or mesh is copied or bundled. Verify permissions separately before reproducing reference imagery. The references do not provide calibrated juvenile joint locations, body dimensions or mass distribution; do not present any authored numbers as measured animal anatomy.

## This increment

The existing distance-field producer already includes detailed skull, lips, eye sockets, shoulder and pelvic masses, separately authored toes, claws and pads, baked textures, fur cards, skinning and clips. Retain all of these interfaces.

- Shift the deepest body contour anteriorly towards the thorax; lift and gently narrow the loin without flattening the rump or creating a pronounced waist.
- Align the scapular volume with the existing scapular rig landmark; reduce the blend and avoid adding a dorsal hump.
- Taper distal forearm and shin, retaining original joint anchors and paw fields; concentrate thigh volume proximally and preserve the knee/hock distinction.
- No changes to skull, face, paw coordinates, toe count, coat parameters, joints, hierarchy, clips, collision metadata, export settings or triangle target. Surface, weights and generated textures must be regenerated together by the existing build; unchanged settings do not imply identical measured geometry, deformation or resource use.

## Required review before acceptance

Build both pinned source revisions with the same Blender version, producer settings, seed and camera/lighting. Compare bare skin and coat at neutral stance in front, side, rear, top, underside and the actual gameplay camera. Inspect shoulder/chest and loin silhouettes, elbow and carpus taper, hip/knee/hock contours, all five toes per paw, paw pads and claw alignment. Check walking, crouch, launch, reach, land, swim and climb for skin collapse, interpenetration, detached details and contact. Review face/coat/rig work with VP-01B/C and VP-02A, especially dependent weights and texture masks.

Record exact generated master/GLB hashes and revision, mesh vertex/triangle counts, texture dimensions and bytes, skinned draw calls, browser resource measurements and comparable captures. Actual results are not available in this source-only increment. Preserve previous editable masters and immutable asset identities; no production promotion. An independent artistic and structural review is still required. Revert this isolated source change if it does not improve the rendered silhouette.

# VQ-14 — heavier hindquarters, thicker legs and furred paws

References: the COSEWIC assessment ([Ursus maritimus, chapter 2](https://www.canada.ca/en/environment-climate-change/services/species-risk-public-registry/cosewic-assessments-status-reports/polar-bear/chapter-2.html)) describes a longer neck and rostrum than a brown bear's, and no shoulder hump. As above, all numbers are authored, not measured.

- The croup rises about 2 cm, so the back is highest over the hips, and the belly line is a little deeper.
- Forearms and shins taper less towards the paws.
- The muzzle is 2 to 5 mm narrower on each side behind the lips. The lip, jaw and nose landmarks are unchanged.
- Paws are broader. Toes are thicker, joined almost to their ends and covered by longer hair. The claws keep nearly their old length but show only their ends.
- Joints, hierarchy, clips, collision and the triangle target are unchanged. The neck was not lengthened, because that moves the joints and every clip.

Checked: the bear tests of `test_producer.py`, a byte-identical export of the saved master, and the game's unit tests with this model in place. Not checked: `validate.cjs`, because `gltf-validator` was not installed. The runtime model is not replaced; that needs the owner's approval.

## Second round: neck, head and an evener coat

Compared by eye with photographs on Wikipedia: [Polar Bear - Alaska](https://en.wikipedia.org/wiki/File:Polar_Bear_-_Alaska_(cropped).jpg) and [Polar Bear AdF](https://en.wikipedia.org/wiki/File:Polar_Bear_AdF.jpg). Nothing was copied, traced or measured from them.

- `reach` draws the neck out by 4.5 cm and lifts the head 1.4 cm. It is applied last and alike to skin, locks, face and joints, so the head keeps its shape and the legs do not move. Rest positions of the neck, head, jaw, ear and lid joints therefore change; hierarchy, clip names, clip poses, collision and the triangle target do not.
- Ears are rounder with a darker recess, the cheeks are broader, and the hair greys over the bridge of the nose and around the eyes.
- The coat of trunk and limbs is shorter and more even, with narrower locks and less dark between them.
- Whisker spots, lips and outer eyelids are softer.

Checked: the bear tests, a byte-identical export of the saved master, and the game with this model in place on High and Low, daylight and golden hour, standing, walking, jumping, swimming and climbing out. `validate.cjs` was again not run. The runtime model is still not replaced.

## Third round: shoulder, head and ears

Free polar bear models were considered as a foundation on 29 December 2026. None was used:

| Model | Finding |
|---|---|
| [Bjarne Stokhof](https://sketchfab.com/3d-models/polar-bear-04dbccf27a694c8a82e5330f3056022f), CC BY | Made from [another author's scan](https://sketchfab.com/3d-models/polar-bear-174fe0160fc2421c92323502adcb481f) that is now listed under Sketchfab's standard licence without download. Rights to the base mesh are uncertain. |
| [kenchoo](https://sketchfab.com/3d-models/polar-bear-deeb7f4add9f4c36abaacdb73ce3e553), CC BY | Animates a model by AIUM2 whose page could not be found, so its origin is unverified. |
| [Vinish.dev cub](https://vinish.dev/free-3d-models/bears), CC BY 4.0 | Clear licence and six clips, but coloured by vertex only. Not downloaded or tested. |
| [Sengchor](https://sketchfab.com/3d-models/polar-bear-e4785419f10045e8805c3cecae763048), CC BY | No rig or clips; origin not stated. |
| Innerscene, CC0 | The site showed a bot check; the model was not seen. |

Stokhof's model was only looked at in Sketchfab's viewer, beside the photographs above, to judge proportions by eye. It was not downloaded, and no geometry, texture, outline or measurement was taken from it. The comparison led to these changes, authored on the existing distance field:

- A heavier upper arm, forearm and wrist, and a shoulder blade that shows as a soft plate, with a slightly narrower rib cage behind it.
- `HEAD_SCALE`: the head is 9% larger, with fuller cheeks and jaw and a deeper muzzle.
- Ears sit 12 mm lower and 6 mm further out, with their joints, fur and tests.

Checked: the bear tests, a byte-identical export of the saved master, and the game with this model in place on High in daylight, in every pose including climbing out. `validate.cjs` was again not run, and the runtime model is still not replaced.

Rest positions of the head's joints change again. Hierarchy, clips, collision and the triangle target do not.
