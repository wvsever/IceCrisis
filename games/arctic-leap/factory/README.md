# The 3D Factory moved

The code is in [`3d-factory/`](../../../3d-factory/). The files here only forward to it. They exist because the finished reviews in [`development/`](../development/) import from this path and must stay as they were run. Do not add anything here and do not import from here.

- A review script that writes down the digest of a factory file under this path now writes down the digest of the forwarding file. The commit in the same report says which factory code ran.
- `package.json` is for the bear review workflows that still install the glTF validator here.
- `3d-factory/test_old_path.py` checks every file here. This folder and that test go away in step 7 of the [extraction plan](../../../3d-factory/docs/extraction-plan.md), when no workflow runs those reviews from the current code any more.
