#!/usr/bin/env python3
"""Read-only, exact-head candidate review evidence; never promotes artwork."""
import argparse
import hashlib
import json
import re
import subprocess
from pathlib import Path
from PIL import Image
from artwork_findings import full_size_views, look_at_pair, look_at_sheet, misfiled, publish
from artwork_qa import alpha_metrics, cell_bounds, contact_sheet, loop, BACKGROUNDS
from validate import check
from transfer_binary import metadata
from artwork_scope import changed_sheet_scope, moved_away, role_paths

ROOT = Path(__file__).resolve().parents[1]


def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args])


def role_names(manifest):
    return sorted({p.removeprefix("characters/").removesuffix("-a.png")
                   for p in manifest["sheets"] if p.startswith("characters/") and p.endswith("-a.png")})


def affected_roles(paths, roles):
    found = set()
    for path in paths:
        for role in roles:
            if path in {f"candidates/characters/{role}-{s}.png" for s in "ab"} or path.startswith(f"validation/{role}/"):
                found.add(role)
        if path == "validation/role-identity.md" or path.startswith("validation/role-identity/"):
            found.update({"lead", "project-manager"})
    return found.intersection(roles)


def load_cells(path, spec):
    with Image.open(path) as source:
        source.load()
        if source.format != "PNG" or source.mode != "RGBA":
            raise ValueError(f"{path}: expected RGBA PNG")
        return {name: source.crop(cell_bounds(*source.size, spec["columns"], spec["rows"], i))
                for i, name in enumerate(spec["frames"]) if name is not None}


def inventory(root, manifest):
    result = {}
    for name in manifest["sheets"]:
        result[name] = {folder: metadata((root / folder / name).read_bytes())
                        for folder in ("assets", "candidates") if (root / folder / name).is_file()}
    return result


def run(root, out, roles, changed=None, desktop=96, mobile=48, connected=True, sheets=(), moved=()):
    manifest = json.loads((root / "manifest.json").read_text())
    known = role_names(manifest)
    if not set(roles).issubset(known):
        raise ValueError("Unknown canonical role")
    if min(desktop, mobile) < 1:
        raise ValueError("Preview sizes must be positive")
    targets, coverage_errors = changed_sheet_scope(manifest, changed, sheets)
    targets -= set(moved)
    if changed is not None:
        # A final asset promotion is not a candidate-only submission.
        roles = {role for role in roles if not (
            {f"assets/{p}" for p in role_paths(role)}.intersection(changed)
            and not {f"candidates/{p}" for p in role_paths(role)}.intersection(changed))}
    out.mkdir(parents=True, exist_ok=True)
    report = {"scope": "structural diagnostics only; not artistic approval",
              "commit": git(root, "rev-parse", "HEAD").decode().strip(),
              "manifest_sha256": hashlib.sha256((root / "manifest.json").read_bytes()).hexdigest(),
              "preview_cell_heights_px": {"desktop": desktop, "mobile": mobile},
              "scale_limit": "Representative cell-scale simulation; runtime destination rectangles not available",
              "anchor_limit": "Bounding-box geometry, not semantic feet or waterline",
              "roles": {}, "sheets": {}, "errors": coverage_errors, "warnings": [], "inventory": inventory(root, manifest), "comparisons": {}}
    report["errors"].extend(misfiled(report["inventory"]))
    for role in sorted(set(roles)):
        role_out = out / role
        role_out.mkdir(exist_ok=True)
        entry = report["roles"][role] = {"sheets": {}, "errors": [], "previews": {}}
        cells = {}
        expected = [f"candidates/characters/{role}-{s}.png" for s in "ab"]
        if changed is not None and not set(expected).intersection(changed):
            entry["errors"].append("Evidence-only submission: no candidate PNG changed in this PR")
        for full in expected:
            path = root / full
            if not path.is_file() or path.is_symlink():
                entry["errors"].append(f"Missing required candidate: {full}")
                continue
            spec = manifest["sheets"][full.removeprefix("candidates/")]
            errors, frames = check(path, spec, manifest)
            sheet = entry["sheets"][full] = {**metadata(path.read_bytes()), "errors": errors, "frames": frames}
            if errors:
                entry["errors"].extend(f"{full}: {e}" for e in errors)
                continue
            try:
                current = load_cells(path, spec)
                sheet["opacity_and_anchors"] = {name: alpha_metrics(cell, connected=connected)
                                                for name, cell in current.items()}
                cells.update(current)
                report["warnings"].extend(look_at_sheet(full.removeprefix("candidates/"), current))
                for view in full_size_views(path, role_out / path.stem):
                    entry["previews"][view.relative_to(out).as_posix()] = metadata(view.read_bytes())
            except (OSError, ValueError) as exc:
                entry["errors"].append(f"{full}: {exc}")
        report["warnings"].extend(look_at_pair(role, cells))
        order = ["idle", *[f"walk{i}" for i in range(6)], "tense", "alert0", "alert1", "cheer", "jump", "swim0", "swim1", "sink", "dive"]
        if not entry["errors"] and set(cells) == set(order):
            for name, seq, ms in (("walking", order[1:7], 150), ("swimming", ["swim0", "swim1"], 300), ("complete", order, 200)):
                for scale, size in (("desktop", desktop), ("mobile", mobile)):
                    target = role_out / f"{name}-{scale}.gif"
                    loop([cells[k] for k in seq], target, size, BACKGROUNDS["water"], ms)
                    entry["previews"][target.relative_to(out).as_posix()] = metadata(target.read_bytes())
            for bg, color in BACKGROUNDS.items():
                target = role_out / f"complete-{bg}.png"
                contact_sheet([cells[k] for k in order], order, target, desktop, color, 4)
                entry["previews"][target.relative_to(out).as_posix()] = metadata(target.read_bytes())
        elif not entry["errors"]:
            entry["errors"].append("Canonical 16-frame sequence incomplete")
        report["errors"].extend(f"{role}: {e}" for e in entry["errors"])
    pairs = {}
    for full in sorted(targets):
        path = root / full
        entry = report["sheets"][full] = {"errors": [], "previews": {}}
        if not path.is_file() or path.is_symlink():
            entry["errors"].append("Missing or nonregular canonical sheet")
        else:
            spec = manifest["sheets"][full.split("/", 1)[1]]
            errors, frames = check(path, spec, manifest)
            entry.update(metadata(path.read_bytes()), errors=errors, frames=frames)
            if not errors:
                try:
                    cells = load_cells(path, spec)
                    entry["opacity_and_anchors"] = {name: alpha_metrics(cell, connected=connected)
                                                    for name, cell in cells.items()}
                    output = out / "sheets" / full.removesuffix(".png")
                    output.mkdir(parents=True, exist_ok=True)
                    names = list(cells)
                    name = full.split("/", 1)[1]
                    report["warnings"].extend(look_at_sheet(name, cells))
                    for view in full_size_views(path, output / path.stem):
                        entry["previews"][view.relative_to(out).as_posix()] = metadata(view.read_bytes())
                    if name.startswith("characters/"):
                        pairs.setdefault(path.stem[:-2], {}).update(cells)
                    for scale, size in (("desktop", desktop), ("mobile", mobile)):
                        for bg, color in BACKGROUNDS.items():
                            target = output / f"{scale}-{bg}.png"
                            contact_sheet(list(cells.values()), names, target, size, color, spec["columns"])
                            entry["previews"][target.relative_to(out).as_posix()] = metadata(target.read_bytes())
                        sequences = []
                        if full.split("/", 1)[1].startswith("environment/"):
                            if all(n.startswith(("A-", "B-")) for n in names):
                                sequences = [(prefix, [n for n in names if n.startswith(prefix+"-")]) for prefix in ("A", "B")]
                            elif all(n.startswith(("wide-", "tall-")) for n in names):
                                sequences = [(prefix, [n for n in names if n.startswith(prefix+"-")]) for prefix in ("wide", "tall")]
                            else:
                                sequences = [("deterioration", names)]
                        for label, sequence in sequences:
                            target = output / f"{scale}-{label}.gif"
                            loop([cells[n] for n in sequence], target, size, BACKGROUNDS["water"], 350)
                            entry["previews"][target.relative_to(out).as_posix()] = metadata(target.read_bytes())
                except (OSError, ValueError) as exc:
                    entry["errors"].append(str(exc))
        report["errors"].extend(f"{full}: {e}" for e in entry["errors"])
    for role, cells in pairs.items():
        report["warnings"].extend(look_at_pair(role, cells))
    report["coverage"] = {"character_roles": sorted(roles), "other_sheets": sorted(targets),
                          "mode": "targeted" if roles or targets or report["errors"] else "inventory-only"}
    # Compare one explicitly sourced idle per role. Targeted candidates take precedence;
    # other roles prefer final assets. A final path is not a declaration of approval.
    idle, labels = [], []
    for role in known:
        relative = f"characters/{role}-a.png"
        folders = ("candidates", "assets") if role in roles else ("assets", "candidates")
        for folder in folders:
            path = root / folder / relative
            if not path.is_file():
                continue
            try:
                cells = load_cells(path, manifest["sheets"][relative])
                idle.append(cells["idle"])
                labels.append(f"{role} ({folder})")
                report["comparisons"][role] = {"path": path.relative_to(root).as_posix(), **metadata(path.read_bytes())}
                break
            except (OSError, ValueError, KeyError) as exc:
                report["comparisons"][role] = {"path": path.relative_to(root).as_posix(), "error": str(exc)}
    report["comparison_previews"] = {}
    if idle and roles:
        for scale, size in (("desktop", desktop), ("mobile", mobile)):
            for bg in ("light", "dark", "water"):
                target = out / f"characters-{scale}-{bg}.png"
                contact_sheet(idle, labels, target, size, BACKGROUNDS[bg], 4)
                report["comparison_previews"][target.name] = metadata(target.read_bytes())
    (out / "report.json").write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps({"commit": report["commit"], "roles": sorted(roles), "coverage": report["coverage"],
                      "canonical_sheets_present": sum(bool(v) for v in report["inventory"].values()),
                      "canonical_sheets_total": len(report["inventory"]), "errors": report["errors"], "warnings": report["warnings"]}, indent=2))
    publish(report)
    return int(bool(report["errors"]))


def asset_blobs(root, commit):
    rows = git(root, "ls-tree", "-r", "-z", commit, "--", "assets").decode().split("\0")
    return {row.split("\t", 1)[1]: row.split()[2] for row in rows if row}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root", type=Path, default=ROOT)
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--expected-head", required=True)
    p.add_argument("--base", help="Pinned PR base; infer roles from three-dot changed paths")
    p.add_argument("--role", action="append", default=[])
    p.add_argument("--sheet", action="append", default=[], help="Canonical non-character sheet path")
    p.add_argument("--desktop", type=int, default=96)
    p.add_argument("--mobile", type=int, default=48)
    p.add_argument("--skip-components", action="store_true")
    args = p.parse_args()
    root = args.root.resolve()
    if git(root, "rev-parse", "HEAD").decode().strip() != args.expected_head:
        p.error("Checkout does not match expected head")
    if git(root, "status", "--porcelain", "--untracked-files=no") or git(root, "status", "--porcelain", "--untracked-files=all", "--", "assets", "candidates", "manifest.json"):
        p.error("Artwork inputs differ from committed head")
    manifest = json.loads((root / "manifest.json").read_text())
    changed, moved = None, set()
    roles = set(args.role)
    if args.base:
        if not re.fullmatch(r"[0-9a-f]{40}", args.base):
            p.error("Base must be a full commit SHA")
        changed = set(git(root, "diff", "--name-only", "-z", "--no-renames", f"{args.base}...{args.expected_head}").decode().split("\0")) - {""}
        start = git(root, "merge-base", args.base, args.expected_head).decode().strip()
        moved = moved_away(asset_blobs(root, start), asset_blobs(root, args.expected_head))
        roles |= affected_roles(changed, role_names(manifest))
    return run(root, args.out, roles, changed, args.desktop, args.mobile, not args.skip_components, args.sheet, moved)


if __name__ == "__main__":
    raise SystemExit(main())
