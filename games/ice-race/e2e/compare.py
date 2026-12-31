"""Before and after, side by side: python e2e/compare.py <before> <after> <out.jpg> [--only=01,03]
Each of the first two is a folder of scenery.mjs or moments.mjs, or the common beginning of file names, such as
/mnt/project-files/before-70ba7769-harbour for before-70ba7769-harbour-manifest.json and before-70ba7769-harbour-01-start.png.
Refuses pictures that were not made in the same way. The numbers say how much changed, never whether it is better."""
import hashlib
import io
import json
import sys
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageFont, ImageStat

SEEN = 8  # A pixel counts as changed when a colour differs by more than this, of 255.
WIDE, HIGH, LINE, TOP = 960, 540, 26, 64


def stop(why):
    sys.exit("Not comparable: " + why)


def load(where):
    """The manifest, and a function that gives the path of a picture."""
    path = Path(where)
    if path.is_dir():
        found, name = path / "manifest.json", lambda f: path / f
    else:
        found, name = Path(f"{where}-manifest.json"), lambda f: Path(f"{where}-{f}")
    if not found.is_file():
        stop(f"there is no {found}")
    manifest = json.loads(found.read_text(encoding="utf-8"))
    if manifest["issues"]:
        stop(f"{found} has problems: {manifest['issues']}")
    return manifest, name


def picture(capture, name, size):
    data = name(capture["file"]).read_bytes()
    if hashlib.sha256(data).hexdigest() != capture["sha256"]:
        stop(f"{name(capture['file'])} is not the picture of its manifest")
    with Image.open(io.BytesIO(data)) as image:
        if image.size != size:
            stop(f"{name(capture['file'])} is {image.size}, not {size}")
        return image.convert("RGB")


def near(a, b):
    """Rounding differs a little between computers."""
    if isinstance(a, list) and isinstance(b, list):
        return len(a) == len(b) and all(map(near, a, b))
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return abs(a - b) < 1e-3
    return a == b


words = [a for a in sys.argv[1:] if not a.startswith("--")]
only = next((a[7:].split(",") for a in sys.argv[1:] if a.startswith("--only=")), [""])
if len(words) != 3 or any(a.startswith("--") and not a.startswith("--only=") for a in sys.argv[1:]):
    sys.exit(__doc__)
(before, old), (after, new) = load(words[0]), load(words[1])
output = Path(words[2])
for key in ("kind", "course", "width", "height", "time", "backend", "graphics", "card"):
    if not near(before.get(key), after.get(key)):
        stop(f"{key} is {before.get(key)} and {after.get(key)}")
if before["backend"]["actual"] != before["backend"]["requested"]:
    stop("not drawn with the backend that was asked for")
if before.get("browser") != after.get("browser"):
    print(f"Note: another version of the browser, {before.get('browser')} and {after.get('browser')}")
if before["commit"] == after["commit"]:
    print("Note: both are of the same commit")
size = (before["width"], before["height"])
olds, news = ({c["id"]: c for c in m["captures"] if c["id"].startswith(tuple(only))} for m in (before, after))
views = [i for i in olds if i in news]
for i in sorted(set(olds) ^ set(news)):
    print(f"Note: {i} is only in {'before' if i in olds else 'after'}")
if not views:
    stop("no view is in both")

sheet = Image.new("RGB", (2 * WIDE, TOP + len(views) * (HIGH + LINE)), "#171717")
draw, font = ImageDraw.Draw(sheet), ImageFont.load_default(18)
draw.text((10, 8), f"Ice Race | {before['course']} | {before['backend']['actual']} | {before['card']} ({before['graphics']})", fill="white", font=font)
for x, word, m in ((10, "BEFORE", before), (WIDE + 10, "AFTER", after)):
    draw.text((x, 36), f"{word}  {m['commit'][:8]}{'  (changed source)' if m.get('changed') else ''}", fill="#ffb199", font=font)
print(f"{'view':<22}{'mean difference':>16}{'pixels changed':>16}{'draws':>14}{'triangles':>22}")
for n, i in enumerate(views):
    a, b = olds[i], news[i]
    for key in ("position", "target", "fov", "tick", "width", "height", "backend", "requested", "gpu"):
        if not near(a.get(key), b.get(key)):
            stop(f"{i}: {key} is {a.get(key)} and {b.get(key)}")
    first, second = picture(a, old, size), picture(b, new, size)
    difference = ImageChops.difference(first, second)
    mean = sum(ImageStat.Stat(difference).mean) / 3
    r, g, blue = difference.split()
    most = ImageChops.lighter(ImageChops.lighter(r, g), blue).histogram()
    share = sum(most[SEEN + 1:]) / sum(most)
    print(f"{i:<22}{mean:>10.2f} / 255{share:>15.1%}{a['draws']:>7} >{b['draws']:>5}{a['triangles']:>12} >{b['triangles']:>8}")
    y = TOP + n * (HIGH + LINE)
    for x, image in ((0, first), (WIDE, second)):
        sheet.paste(image.resize((WIDE, HIGH), Image.Resampling.LANCZOS), (x, y))
    draw.text((10, y + HIGH + 2), f"{i}   mean difference {mean:.2f} of 255, {share:.1%} of the pixels changed", fill="white", font=font)
output.parent.mkdir(parents=True, exist_ok=True)
sheet.save(output, quality=92)
print(f"A pixel counts as changed above {SEEN} of 255. This is how much changed, not whether it is better: look at the pictures at full size.")
print(output)
