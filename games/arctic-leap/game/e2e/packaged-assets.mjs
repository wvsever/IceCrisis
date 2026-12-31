/** The runtime files that a staged build packages, for comparison with its receipt.
 * Everything that the bundler did not write itself counts, so an additional file
 * is never overlooked, and a file of an unknown kind is refused outright. */
const bundler = /^(?:index\.html|build-stage\.json|assets\/[A-Za-z0-9_.-]+\.(?:js|css))$/;
const model = /^models\/[a-z0-9-]+\.(?:glb|levels)$/;
export const BACKDROP_PATHS = ['fjord-daylight.webp', 'fjord-overcast.webp', 'fjord-golden-hour.webp', 'fjord-aurora.webp', 'fjord-land.png']
  .map(file => 'backdrops/' + file);

export function packagedAssets(files) {
  const packaged = files.filter(file => !bundler.test(file.path));
  for (const { path } of packaged)
    if (!model.test(path) && !BACKDROP_PATHS.includes(path)) throw Error('Unknown packaged file: ' + path);
  for (const path of BACKDROP_PATHS)
    if (!packaged.some(file => file.path === path)) throw Error('Missing packaged backdrop: ' + path);
  return packaged;
}
