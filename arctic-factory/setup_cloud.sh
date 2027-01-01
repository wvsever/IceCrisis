#!/usr/bin/env bash
# Everything the Arctic Factory needs on CPU-only Linux, such as a Claude Code Cloud container. Safe to run again.
#
#   arctic-factory/setup_cloud.sh [--smoke] [--no-runtime]
#   source ~/.local/share/arctic-factory/env.sh
#
# Installs the pinned Blender, checked by SHA-256, and the npm packages of the runtime viewer; then says what the machine offers.
# --smoke builds the small test landscape as well. --no-runtime leaves out npm. Needs python3, curl, tar with xz, and node 22.12
# or later; the network only for download.blender.org (or its mirror) and registry.npmjs.org, and only the first time.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
smoke=0 runtime=1
for argument in "$@"; do
  case "$argument" in
    --smoke) smoke=1 ;;
    --no-runtime) runtime=0 ;;
    *) sed -n '2,10s/^# \{0,1\}//p' "$0" >&2; exit 2 ;;
  esac
done
[ "$(uname -sm)" = "Linux x86_64" ] || { echo "error: the canonical Blender is the one for Linux x86_64, this is $(uname -sm)" >&2; exit 1; }
for tool in python3 curl tar xz node npm; do
  command -v "$tool" > /dev/null || { echo "error: $tool is missing" >&2; exit 1; }
done

# The pins stand in one place, the action that the workflows use.
pin() { sed -n "/^  $1:/,/default:/s/.*default: *'\{0,1\}\([^']*\)'\{0,1\} *$/\1/p" "$here/../.github/actions/setup-blender/action.yml"; }
version="$(pin version)" sha256="$(pin sha256)"
home="${AF_TOOLS:-$HOME/.local/share/arctic-factory}"
blender="$home/blender-$version-linux-x64"
python="$blender/${version%.*}/python/bin/python3.11"
mkdir -p "$home"
if [ ! -f "$blender/.complete" ]; then
  work="$(mktemp -d "$home/.new-XXXXXX")"
  trap 'rm -rf "$work"' EXIT
  python3 "$here/../tools/blender_archive.py" --version "$version" --sha256 "$sha256" --output "$work/blender.tar.xz"
  tar -xJf "$work/blender.tar.xz" -C "$work"
  touch "$work/blender-$version-linux-x64/.complete"
  rm -rf "$blender"
  mv "$work/blender-$version-linux-x64" "$blender"
fi
"$blender/blender" -b --version > /dev/null || { echo "error: Blender does not start; missing libraries:" >&2; ldd "$blender/blender" | grep 'not found' >&2; exit 1; }
if [ "$runtime" = 1 ] && ! cmp -s "$here/runtime/package-lock.json" "$here/runtime/node_modules/.af-lock"; then
  npm --prefix "$here/runtime" ci --ignore-scripts --no-audit --no-fund
  cp "$here/runtime/package-lock.json" "$here/runtime/node_modules/.af-lock"      # npm ci again only when the pins change
fi
printf 'export AF_BLENDER=%q AF_BLENDER_PYTHON=%q\n' "$blender/blender" "$python" > "$home/env.sh"

"$python" - "$here" <<'PYTHON'
import os, shutil, sys
sys.path.insert(0, sys.argv[1] + "/scenes")
sys.dont_write_bytecode = True
import build_landscape as b
different = b.current_interpreter_differences()
free = b.free_memory()
print(f"Blender's Python: {'canonical' if not different else 'NOT canonical: ' + '; '.join(different)}")
print(f"machine: {os.cpu_count()} CPUs, {free / 1e9:.1f} GB of memory free, {shutil.disk_usage(os.path.expanduser('~')).free / 1e9:.0f} GB of disk free")
if free < b.ROOM:
    print("note: with this little memory a landscape is built one stage after the other")
print(f"cache of finished build steps: {b.cache_directory(None)}")
sys.exit(bool(different))
PYTHON
browser="$(ls -d /opt/pw-browsers/chromium ~/.cache/ms-playwright/chromium-* 2> /dev/null | head -1 || true)"
echo "browser for software WebGPU: ${browser:-none found; the viewer pictures need Chromium of Playwright}"
echo "set up: source $home/env.sh"
if [ "$smoke" = 1 ]; then
  out="$(mktemp -d)"
  trap 'rm -rf "$out"' EXIT
  "$python" "$here/scenes/build_landscape.py" --profile fixture --allow-dirty --no-cache --out "$out/landscape"
fi
