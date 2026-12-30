/** The files of the models did not arrive or could not be read: nothing that another browser or graphics card would solve. */
export class AssetLoadError extends Error {
  constructor(cause: unknown) {
    super('The models could not be loaded: ' + String(cause), { cause });
    this.name = 'AssetLoadError';
  }
}
