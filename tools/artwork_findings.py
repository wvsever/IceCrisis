#!/usr/bin/env python3
"""Point at visible defects that the structural check cannot see.

A finding is a warning: look at that frame. No findings is not artistic approval.
Works on plain files, so it can run before anything is committed:

    python tools/artwork_findings.py candidates/characters/lead-a.png candidates/characters/lead-b.png --out /tmp/look
"""
import argparse
import json
import os
from pathlib import Path
from PIL import Image, ImageChops, ImageFilter
from artwork_qa import cell_bounds, components

ROOT = Path(__file__).resolve().parents[1]
# Limits were set between the reviewed good and bad sheets of issue #16.
PATCH_SHARE = 0.004   # one see-through patch, as a share of the sprite: good <= 0.003, bad >= 0.005
RIM_WIDTH = 1.35      # see-through pixels per outline pixel: good <= 1.30, bad >= 1.41
TORN_SHARE = 0.20     # rows where the outline of ice jumps: good <= 0.17, bad >= 0.24
STAND_RATIO = 0.88    # height of alert0 against idle: good >= 0.91, bad 0.81
SWIM_RATIO = 0.62     # size of a swimmer against idle: good >= 0.65, bad 0.59
VIEWS = {"dark": (10, 24, 38), "magenta": (255, 0, 255)}


def count(mask):
    return mask.histogram()[255]


def band(alpha, low, high):
    return alpha.point([255 if low <= a <= high else 0 for a in range(256)])


def torn(solid):
    """Share of rows where the left or right outline jumps; the round top and bottom are left out."""
    left, right = [], []
    for y in range(solid.height):
        box = solid.crop((0, y, solid.width, y + 1)).getbbox()
        if box:
            left.append(box[0])
            right.append(box[2])
    cut = len(left) // 10
    worst = 0
    for edge in (left, right):
        edge = edge[cut:len(edge) - cut]
        jumps = [abs(a - 2 * b + c) >= 2 for a, b, c in zip(edge, edge[1:], edge[2:])]
        if jumps:
            worst = max(worst, sum(jumps) / len(jumps))
    return worst


def look_at_cell(cell, ice=False):
    alpha = cell.getchannel("A")
    solid = band(alpha, 128, 255)
    area = count(solid)
    if not area:
        return []
    found = []
    see_through = band(alpha, 24, 199)
    # Opening removes the normal soft outline and keeps patches of five pixels and wider.
    patches = see_through.filter(ImageFilter.MinFilter(5)).filter(ImageFilter.MaxFilter(5))
    if patches.getbbox():
        size = components(patches)[0]
        if size > PATCH_SHARE * area:
            found.append(("patch", f"see-through patch of {size} px (haze, shadow or background left behind)", patches.getbbox()))
    visible = band(alpha, 1, 255)
    outline = count(ImageChops.subtract(visible, visible.filter(ImageFilter.MinFilter(3))))
    width = count(see_through) / max(1, outline)
    if width > RIM_WIDTH:
        found.append(("rim", f"see-through rim {width:.1f} px wide around the sprite", alpha.getbbox()))
    if ice:
        share = torn(solid)
        if share > TORN_SHARE:
            found.append(("torn-edge", f"outline jumps in {share:.0%} of the rows (jagged or torn edge)", alpha.getbbox()))
    return found


def look_at_sheet(name, cells):
    """name: manifest name; cells: frame name -> RGBA cell."""
    return [{"sheet": name, "frame": frame, "kind": kind, "message": text, "box_in_cell": list(box)}
            for frame, cell in cells.items()
            for kind, text, box in look_at_cell(cell, name.startswith("environment/"))]


def look_at_pair(role, cells):
    """Sheets A and B of one role must show one bear at one scale."""
    found = []

    def add(frame, kind, message):
        found.append({"sheet": f"characters/{role}-b.png", "frame": frame, "kind": kind, "message": message})

    solid = {n: band(cells[n].getchannel("A"), 128, 255) for n in ("idle", "alert0", "swim0", "swim1") if n in cells}
    if "idle" not in solid or not solid["idle"].getbbox():
        return found
    scale = cells["idle"].height
    height = {n: (m.getbbox()[3] - m.getbbox()[1]) / cells[n].height for n, m in solid.items() if m.getbbox()}
    if "alert0" in height and height["alert0"] < STAND_RATIO * height["idle"]:
        found_ratio = height["alert0"] / height["idle"]
        add("alert0", "shorter-bear", f"standing height is {found_ratio:.0%} of idle on sheet A (shorter legs or another scale)")
    for n in ("swim0", "swim1"):
        if n in height:
            ratio = (count(solid[n]) / count(solid["idle"])) ** 0.5 * scale / cells[n].height
            if ratio < SWIM_RATIO:
                add(n, "small-swimmer", f"swimmer is drawn at {ratio:.0%} of the size of idle; 65% to 95% is normal")
    return found


def misfiled(inventory):
    """The same picture under two roles means that one name is wrong. inventory: name -> folder -> hashes."""
    seen = {}
    for name, folders in inventory.items():
        if name.startswith("characters/"):
            for folder, info in folders.items():
                seen.setdefault(info["git_blob_sha"], []).append((name.split("/")[1][:-6], f"{folder}/{name}"))
    return [f"Same picture under two role names: {', '.join(sorted(p for _, p in uses))}"
            for uses in seen.values() if len({role for role, _ in uses}) > 1]


def full_size_views(path, stem):
    """The whole sheet at its own size on dark and magenta; small previews hide defects."""
    stem.parent.mkdir(parents=True, exist_ok=True)
    made = []
    with Image.open(path) as source:
        sheet = source.convert("RGBA")
    for name, color in VIEWS.items():
        target = stem.with_name(f"{stem.name}-full-{name}.jpg")
        view = Image.new("RGBA", sheet.size, (*color, 255))
        view.alpha_composite(sheet)
        view.convert("RGB").save(target, quality=92, subsampling=0)
        made.append(target)
    return made


def markdown(report):
    """Short result for the job page, readable without downloading the evidence."""
    lines = ["## Artwork QA: " + ("problems found" if report["errors"] else "structure is correct"),
             "", f"Commit `{report['commit']}`. This is not artistic approval.", ""]
    checked = [f"{role} (A and B)" for role in report["coverage"]["character_roles"]] + report["coverage"]["other_sheets"]
    lines += ["Checked: " + (", ".join(checked) or "no artwork changed"), ""]
    if report["errors"]:
        lines += ["### Must be fixed", *[f"- {e}" for e in report["errors"]], ""]
    if report["warnings"]:
        lines += ["### Look at these frames", "", "| Sheet | Frame | Finding |", "|---|---|---|",
                  *[f"| `{w['sheet']}` | {w['frame']} | {w['message']} |" for w in report["warnings"]], ""]
    lines.append("The full-size views in the evidence show each sheet on dark and magenta. "
                 "Also check by eye: same bear and clothes in all frames, seams, blotches, emblems and the walk.")
    return "\n".join(lines) + "\n"


def annotation(level, title, message):
    for a, b in (("%", "%25"), ("\r", "%0D"), ("\n", "%0A")):
        message = message.replace(a, b)
    return f"::{level} title={title}::{message}"


def publish(report):
    """On GitHub: write the job page and annotations. Elsewhere: do nothing."""
    page = os.environ.get("GITHUB_STEP_SUMMARY")
    if page:
        with open(page, "a", encoding="utf-8") as f:
            f.write(markdown(report))
    if os.environ.get("GITHUB_ACTIONS") == "true":
        # GitHub shows ten of each level per step; the job page has them all.
        for e in report["errors"][:10]:
            print(annotation("error", "Artwork error", e))
        for w in report["warnings"][:10]:
            print(annotation("warning", "Look at this frame", f"{w['sheet']} {w['frame']}: {w['message']}"))


def main():
    from artwork_factory import load_cells
    from validate import check
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("sheets", nargs="+", type=Path, help="PNG files with their manifest file name")
    p.add_argument("--out", type=Path, help="also write full-size views here")
    args = p.parse_args()
    manifest = json.loads((ROOT / "manifest.json").read_text())
    names = {Path(n).name: n for n in manifest["sheets"]}
    roles, bad = {}, False
    for path in args.sheets:
        name = names.get(path.name)
        if name is None:
            p.error(f"{path.name} is not a sheet name of the manifest")
        errors, _ = check(path, manifest["sheets"][name], manifest)
        for e in errors:
            print(f"ERROR   {name}: {e}")
        if errors:
            bad = True
            continue
        cells = load_cells(path, manifest["sheets"][name])
        found = look_at_sheet(name, cells)
        if name.startswith("characters/"):
            both = roles.setdefault(name.split("/")[1][:-6], {})
            both.update(cells)
            if len(both) == 16:
                found += look_at_pair(name.split("/")[1][:-6], both)
        for w in found:
            print(f"WARNING {w['sheet']} {w['frame']}: {w['message']}")
        if not found:
            print(f"OK      {name}: no findings; check it by eye")
        if args.out:
            for view in full_size_views(path, args.out / path.stem):
                print(f"VIEW    {view}")
    return int(bad)


if __name__ == "__main__":
    raise SystemExit(main())
