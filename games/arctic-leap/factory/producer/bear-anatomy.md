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
