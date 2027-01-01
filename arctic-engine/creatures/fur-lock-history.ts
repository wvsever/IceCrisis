/** Motion belongs only to a continuously active, stable prefix of a groom.
 * GPU storage may be reused but a reset or hidden frame invalidates its history.
 * No per-lock CPU allocation or readback. */
export class FurLockHistory {
  private active = 0;

  prepare(count: number): number {
    if (!Number.isSafeInteger(count) || count < 0) throw new RangeError('Invalid fur lock count');
    const retained = Math.min(this.active, count);
    this.active = count;
    return retained;
  }

  reset(): void { this.active = 0; }
}
