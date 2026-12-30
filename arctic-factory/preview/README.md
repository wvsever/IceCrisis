# preview: playable, local-only builds of a game with Factory content

Review-only DEV lane. Nothing here writes to `games/`, and no build may be written inside the repository. A preview is not a release: Factory content may only reach players after the owner has approved it, see [lifecycle](../docs/lifecycle.md).

## Arctic Leap: prerendered backdrop

The distant land is a prerendered 360 degree picture on the cylinder that the game already uses for its painted land. Everything near (ice, water, icebergs) is still drawn live. Press **L** in the game to switch between the two.

```sh
cd arctic-factory
python scenes/build_landscape.py --profile full --out LANDSCAPE           # Blender's Python, see scenes/README.md
cd runtime && npm ci
xvfb-run -a node panorama.mjs --package LANDSCAPE/package --out PANORAMA --eye 0,3,4500 --ring 3 --sun-azimuth 117
(cd ../../games/arctic-leap/game && npm ci)
node ../preview/arctic-leap/preview.mjs --panorama PANORAMA --out BUILD --serve
xvfb-run -a node ../preview/arctic-leap/shots.mjs --build BUILD --out SHOTS  # matched pictures of both backdrops
```

- `preview.mjs` checks the panorama's hashes, builds the unchanged game with its own Vite configuration, and puts `backdrop.js` in the place of `panorama.ts`. The build fails when the game stops importing that module.
- The eye is on the open sea 3.5 km outside the fjord mouth. Three copies of the landscape, each turned by 120 degrees, surround it; all are lit from the same sun, whose bearing is matched to that of the game.
- The picture holds light without haze plus the distance of every texel. The game's own haze formula is applied when it starts.
- `?backdrop=painted` starts with the painted land.
- `node arctic-leap/measure.mjs --build BUILD --out FILE` measures frame times with both backdrops on the graphics card of the computer it runs on. It refuses a software adapter.

### Limits

- One picture per light. Only daylight exists; the other lights keep the painted land.
- The picture has no parallax. The course is about 55 m long and the land kilometres away, so this does not show.
- The three coasts are the same landscape under different light.
- The land does not follow the seed of the course, as the painted land does.
