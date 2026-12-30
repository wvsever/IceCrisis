/** Fences delayed timestamp completions against the workload that produced them.
 * Both the offscreen scene and full-size presentation quad contribute GPU work.
 * A decision invalidates old samples before the next physical resize occurs.
 */
export class ResolutionTiming {
  private dimensions: string | undefined;
  private epoch = 0;
  get generation() { return this.epoch; }

  resize(sceneWidth: number, sceneHeight: number, canvasWidth: number, canvasHeight: number): boolean {
    const key = `${sceneWidth}x${sceneHeight}/${canvasWidth}x${canvasHeight}`;
    if (key === this.dimensions) return false;
    this.dimensions = key;
    this.epoch++;
    return true;
  }

  /** Returns whether the sample was current; a resolution decision fences its peers. */
  accept(generation: number, apply: () => boolean | void): boolean {
    if (generation !== this.epoch) return false;
    if (apply() === true) this.epoch++;
    return true;
  }
}
