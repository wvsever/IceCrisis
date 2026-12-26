"""Independent exact-byte structural and fixed-cell-scale simulation; not game runtime."""
import base64
import hashlib
import io
import json
import os
import subprocess
from pathlib import Path
from PIL import Image, ImageDraw
from artwork_qa import alpha_metrics, cell_bounds, contact_sheet, BACKGROUNDS, preview
from publish_artwork import API, token, tree_entry, digest
from retrieve_artwork import retrieve
from validate import check

ROOT = Path(os.environ["RUNNER_TEMP"]) / "independent-recovered-artwork"
ROOT.mkdir()
MAIN = "c02fc38f1bf6f1c3bd8c1e56e5ae9faf5c28f209"
HEADS = {"colleague": "38b4fd02f1bbafc900a4f330f2109091a9a91566",
         "auditor": "7a943867dbb3232c2a4a682f0e69dc6b18930edd"}
MANIFEST = json.loads(Path("manifest.json").read_text())
EXPECTED = {
    "colleague": {
        "candidates/characters/colleague-a.png": "6ef462edfd7ab161bbcbb40b7bf50d6d179bb84e",
        "candidates/characters/colleague-b.png": "14ba9e3fda32ef61f936589997b3e1d711e1fb2f",
        "validation/colleague/complete.gif": "f9127906b51a648964d2d698fb86c4ac49edb72d",
        "validation/colleague/walk.gif": "71b61dc5eb74bad6152cb40df12851dae9770f35",
        "validation/colleague/swim.gif": "ff7ead40bd71b48957606a70b8df890a1a7708ca",
        "validation/colleague/contact-dark.png": "37834e42c843912b8420a6d46da7daed889f2888",
        "validation/colleague/contact-light.png": "1152352374c4031d1e8d2a8b8249ff7756abfc7b",
        "validation/colleague/checksums.json": "bd906dc42af0d75da468ad767d3fa7fa3ff3100a",
        "validation/colleague/structural.json": "7c697d5471181794ebcbca701fee18ac4638b87f",
    },
    "auditor": {
        "candidates/characters/auditor-a.png": "6626d1fd6bfcaa4d49e49b00360736115ce2b7dd",
        "candidates/characters/auditor-b.png": "94172206400cda2a96e73e2cb96cf6d679635d91",
        "validation/auditor/actions.gif": "ac5a29c26e17cbd5de699567ea2d25805483a5ca",
        "validation/auditor/walk.gif": "99977ba5f5bcd298f4a707617a7b1c923ca686e8",
        "validation/auditor/swim.gif": "6972df8beadf447e9f64cc22513540c5f7098e29",
        "validation/auditor/gameplay-scale.png": "d94c0da36fffeffc298b4c01e700b49a9f2c6a33",
    }
}
api = API(os.environ["GITHUB_REPOSITORY"], token())

def read_exact(commit, path, sha=None):
    raw = subprocess.check_output(["git", "show", f"{commit}:{path}"])
    obj = digest(raw)
    if sha:
        assert obj["sha"] == sha, (path, obj["sha"], sha)
    tree = api.get(f"git/commits/{commit}")["tree"]["sha"]
    entry = tree_entry(api, tree, path)
    assert entry["sha"] == obj["sha"] and entry["mode"] == "100644"
    blob = api.get(f"git/blobs/{entry['sha']}")
    remote = base64.b64decode("".join(blob["content"].split()), validate=True)
    assert remote == raw and blob["sha"] == obj["sha"] and blob["size"] == len(raw)
    return raw, obj

def extract(data, name):
    errors, frames = check(io.BytesIO(data), MANIFEST["sheets"][name], MANIFEST)
    assert not errors, (name, errors)
    spec = MANIFEST["sheets"][name]
    with Image.open(io.BytesIO(data)) as im:
        im.load()
        assert im.format == "PNG" and im.mode == "RGBA"
        cells = {key: im.crop(cell_bounds(*im.size, spec["columns"], spec["rows"], i))
                 for i, key in enumerate(spec["frames"]) if key is not None}
        return im.size, cells

report = {"scope": "exact-head structural and pixel verification; simulated rendering only",
          "main": MAIN, "heads": HEADS, "roles": {}, "reference_assets": {}}
characters = {}
for role, head in HEADS.items():
    record = {"files": {}, "sheets": {}, "gifs": {}}
    combined = {}
    for path, sha in EXPECTED[role].items():
        data, obj = read_exact(head, path, sha)
        record["files"][path] = obj
        if path.startswith("candidates/"):
            size, cells = extract(data, path.removeprefix("candidates/"))
            assert len(cells) == 8
            metrics = {name: alpha_metrics(cell) for name, cell in cells.items()}
            fingerprints = {hashlib.sha256(cell.tobytes()).hexdigest() for cell in cells.values()}
            assert len(fingerprints) == 8
            record["sheets"][path] = {"size": size, "cell_size": list(next(iter(cells.values())).size),
                                       "frames": metrics}
            combined.update(cells)
        elif path.endswith(".gif"):
            with Image.open(io.BytesIO(data)) as im:
                count = im.n_frames
                durations = []
                for i in range(count):
                    im.seek(i)
                    im.load()
                    durations.append(im.info.get("duration"))
                expected = 6 if path.endswith("/walk.gif") else 2 if path.endswith("/swim.gif") else 16 if path.endswith("/complete.gif") else None
                if expected:
                    assert count == expected, (path, count)
                record["gifs"][path] = {"frames": count, "size": list(im.size), "durations_ms": durations}
    assert len(combined) == 16
    characters[role] = combined
    report["roles"][role] = record

for role, source, role_path in [
    ("cub", MAIN, "cub"),
    ("PM reference", MAIN, "lead"),
]:
    cells = {}
    for s in "ab":
        path = f"assets/characters/{role_path}-{s}.png"
        raw, obj = read_exact(source, path)
        _, chunk = extract(raw, f"characters/{role_path}-{s}.png")
        cells.update(chunk)
        report["reference_assets"][path] = obj
    characters[role] = cells

# Equal full-cell heights (not equal body heights). Preserve original anchor and aspect.
# Distinguish the PM visual reference from its unresolved canonical lead runtime alias.
order = ["colleague", "cub", "auditor", "PM reference"]
for scale, height in [("desktop", 96), ("mobile", 48)]:
    for bgname, bg in BACKGROUNDS.items():
        contact_sheet([characters[k]["idle"] for k in order], order,
                      ROOT / f"{scale}-idle-{bgname}.png", height, bg, 4)
    for seqname, names, ms in [
        ("walk", [f"walk{i}" for i in range(6)], 150),
        ("swim", ["swim0", "swim1"], 300),
        ("water", ["swim0", "swim1", "sink", "dive"], 300),
    ]:
        frames = []
        for name in names:
            tiles = [preview(characters[k][name], height, BACKGROUNDS["water"]) for k in order]
            width = max(t.width for t in tiles) + 10
            canvas = Image.new("RGB", (4*width, height+16), BACKGROUNDS["water"])
            draw = ImageDraw.Draw(canvas)
            for i, tile in enumerate(tiles):
                canvas.paste(tile, (i*width+5, 0))
                draw.text((i*width+5, height+1), order[i], fill=(255,255,255))
            frames.append(canvas)
        target = ROOT / f"{scale}-{seqname}.gif"
        frames[0].save(target, save_all=True, append_images=frames[1:], duration=ms, loop=0, disposal=2)
        with Image.open(target) as im:
            assert im.n_frames == len(names)
            for i in range(im.n_frames):
                im.seek(i)
                im.load()
# Small contact-sheet PNGs in logs for independent viewing without downloading the archive.
for scale in ("desktop", "mobile"):
    path = ROOT / f"{scale}-idle-light.png"
    print("VISUAL_" + scale.upper() + " " + base64.b64encode(path.read_bytes()).decode())
report["comparisons"] = {p.name: digest(p.read_bytes()) for p in ROOT.iterdir() if p.suffix in {".png", ".gif"}}
(ROOT / "review.json").write_text(json.dumps(report, indent=2))
summary = {}
for role, rec in report["roles"].items():
    metrics = [m for sheet in rec["sheets"].values() for m in sheet["frames"].values()]
    by_name = {n:m for sheet in rec["sheets"].values() for n,m in sheet["frames"].items()}
    walk = [by_name[f"walk{i}"] for i in range(6)]
    summary[role] = {"files": len(rec["files"]), "frame_count": len(metrics),
                     "minimum_margin_px": min(m["clear_margin_px"] for m in metrics),
                     "opaque_pct_range": [min(m["opaque_pct"] for m in metrics), max(m["opaque_pct"] for m in metrics)],
                     "interior_below_250_pct_range": [min(m["interior_below_250_pct"] for m in metrics), max(m["interior_below_250_pct"] for m in metrics)],
                     "interior_below_128_pct_max": max(m["interior_below_128_pct"] for m in metrics),
                     "outside_largest_pct_max": max(m["outside_largest_pct"] for m in metrics),
                     "hidden_rgb_pixels": sum(m["hidden_rgb_pixels"] for m in metrics),
                     "walk_bottom_range": [min(m["bottom_fraction"] for m in walk), max(m["bottom_fraction"] for m in walk)],
                     "walk_center_range": [min(m["center_x_fraction"] for m in walk), max(m["center_x_fraction"] for m in walk)],
                     "idle_height_fraction": by_name["idle"]["extent_fraction"][1],
                     "gifs": rec["gifs"]}
summary["reference_idle_height_fractions"] = {k: alpha_metrics(v["idle"], connected=False)["extent_fraction"][1] for k,v in characters.items()}
summary["comparison_files"] = len(report["comparisons"])
print("INDEPENDENT_REVIEW " + json.dumps(summary))
