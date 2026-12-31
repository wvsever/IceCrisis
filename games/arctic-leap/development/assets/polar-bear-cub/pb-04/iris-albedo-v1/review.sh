#!/usr/bin/env bash
# Run by .github/workflows/bear-review.yml from the repository root, with BLENDER_DIR, BLENDER_PYTHON and HEAD_SHA. $1: folder for the evidence.
set -euo pipefail
here=games/arctic-leap/development/assets/polar-bear-cub/pb-04/iris-albedo-v1
blender=("$BLENDER_DIR/blender" -b --factory-startup --disable-autoexec -t 1 --python-exit-code 1)
"${blender[@]}" -P "$here/test_iris_profile.py"
for variant in baseline iris; do
  "${blender[@]}" -P "$here/build_review.py" -- --expected-head "$HEAD_SHA" --variant "$variant" --out "$1/$variant"
done
npm --prefix games/arctic-leap/factory install --ignore-scripts --no-audit --no-fund --package-lock=false
python3 "$here/verify_review.py" --head "$HEAD_SHA" --root "$1" --blender "$BLENDER_DIR/blender"
