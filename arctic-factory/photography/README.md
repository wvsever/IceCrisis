# Optional CPU-assisted photographic landmark suggestions

Install only when needed in a separate Python 3.11+ virtual environment:

```sh
python -m venv /tmp/afr-photo-cv
/tmp/afr-photo-cv/bin/python -m pip install -r arctic-factory/photography/requirements.txt
/tmp/afr-photo-cv/bin/python arctic-factory/photography/suggest_landmarks.py /project/spec.json > /project/suggestions.json
cd arctic-factory/photography
/tmp/afr-photo-cv/bin/python -m unittest -v
```

The same AFR-24 comparison spec is used, but landmarks need not exist yet. Verify the whole original capture directory using the existing checker, verify photo and screenshot hashes, and run offline. The output is a proposal, never a modified comparison spec. Inspect the original images, choose widely separated stable pairs from suggestions, reject mismatches, add independent manual holdouts and use the existing photo-compare.mjs command. Verify coordinate orientation against its Sharp previews; OpenCV and Sharp can differ for unusual EXIF formats. A weak/blank/repetitive image can produce no suggestions. A strong fit can still be wrong, especially on repeated facades, parallax, snow and changing illumination.

ORB (up to 2400 features per image at max 1600px side), mutual Hamming ratio matching, deterministic seeded RANSAC partial affine (6px original-space residual), spatial deduplication (12px), hull coverage on both images (2%), minimum eight distinct inliers and 35% inlier ratio. Output is capped at 40 distributed proposals. Thresholds are exploratory and do not establish true correspondences. No geometry warping or acceptance decision is made. CPU only, one OpenCV thread, no model downloads or paid APIs. Install dependencies separately from required Factory tooling; synthetic tests are not benchmark evidence. OpenCV licensing: Apache-2.0 for OpenCV 4.x; NumPy BSD-3-Clause. See package notices for bundled dependencies.

Known limitations: source images must be within the 8.5MP comparison budget; OpenCV decodes the image before checking dimensions, so use only trusted local photos. Severe viewpoint shifts, substantial scale changes and material/lighting differences can prevent useful matches. Do not copy automated proposals into independent holdout measurements.
