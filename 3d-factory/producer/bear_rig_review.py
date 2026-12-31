"""Generate original skeleton contact sheets and joint diagnostics, outside the repo.

Run with Python + NumPy; does not load or inspect a Blender master or GLB.
"""
import argparse
import html
import json
from pathlib import Path
import sys
import numpy as np
from bear_rig import skeleton, export_skeleton
from bear_motion import clips
from bear_rig_contract import landmarks, pose_diagnostics, validate_rest

sys.path.append(str(Path(__file__).resolve().parents[1]))
from factory_paths import ROOT


def sheet(bones, samples):
    # Side and front orthographic author-space views, shared scale across poses.
    panels = [(label, pose, axis) for label, pose in samples for axis in (2, 0)]
    points = [pose.point(name, point) for _, pose in samples
              for name, (head, tail, _) in bones.items() for point in (head, tail)]
    bounds = np.asarray(points)
    span = max(float(np.ptp(bounds[:, i])) for i in range(3))
    scale = 136 / span
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" width="640" height="{180 * len(samples)}" viewBox="0 0 640 {180 * len(samples)}">',
           '<rect width="100%" height="100%" fill="#f3f5f7"/>']
    for i, (label, pose, axis) in enumerate(panels):
        x0, y0 = (i % 2) * 320, (i // 2) * 180
        center = (bounds[:, axis].min() + bounds[:, axis].max()) / 2
        top = bounds[:, 1].max()
        def project(p):
            return x0 + 160 + (p[axis] - center) * scale, y0 + 24 + (top - p[1]) * scale
        out.append(f'<text x="{x0+8}" y="{y0+15}" font-size="12">{html.escape(label)} — {"side" if axis == 2 else "front"}</text>')
        for name, (head, tail, _) in bones.items():
            a, b = project(pose.point(name, head)), project(pose.point(name, tail))
            color = "#14687c" if name.endswith(".L") else "#a25231" if name.endswith(".R") else "#303a42"
            out.append(f'<line x1="{a[0]:.3f}" y1="{a[1]:.3f}" x2="{b[0]:.3f}" y2="{b[1]:.3f}" stroke="{color}" stroke-width="2"/>')
            out.append(f'<circle cx="{a[0]:.3f}" cy="{a[1]:.3f}" r="2" fill="{color}"><title>{html.escape(name)}</title></circle>')
    return "\n".join(out + ["</svg>"]) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    output = args.out.resolve()
    repo = ROOT
    if output == repo or repo in output.parents:
        parser.error("review evidence must be generated outside the repository")
    output.mkdir(parents=True, exist_ok=True)
    author_bones = validate_rest(skeleton())
    bones = export_skeleton(author_bones)
    motions = clips(bones)
    reports, samples = {}, []
    for name, frames in motions.items():
        reports[name] = [pose_diagnostics(bones, p) for p in frames]
        indices = sorted({0, len(frames) // 2, len(frames) - 1})
        samples.extend((f"{name} frame {i}", frames[i]) for i in indices)
    payload = {"evidence_kind": "procedural pose joints only",
               "rig": landmarks(bones), "rig_space": "export-rest author axes",
               "author_rig": landmarks(author_bones), "clips": reports}
    (output / "rig-diagnostics.json").write_text(json.dumps(payload, indent=2, allow_nan=False) + "\n")
    (output / "skeleton-contact-sheet.svg").write_text(sheet(bones, samples))


if __name__ == "__main__":
    main()
