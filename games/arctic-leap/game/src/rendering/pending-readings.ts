/** The longest that a reading may keep the device of a closed game alive. */
export const READING_LIMIT_MS = 1000;

/**
 * Results that the graphics card still has to hand over, like the time that a picture took.
 * Destroying the device in the meantime cancels them, and Three reports that as an error.
 */
export class PendingReadings {
  private readonly open = new Set<Promise<unknown>>();

  add(reading: Promise<unknown>) {
    this.open.add(reading);
    const done = () => { this.open.delete(reading); };
    reading.then(done, done);
  }

  /** Calls `then` once: right away when nothing is open, else when all has arrived or failed, or when the limit is over. */
  settle(then: () => void, limit = READING_LIMIT_MS) {
    if (!this.open.size) return then();
    let called = false;
    const once = () => {
      if (called) return;
      called = true;
      clearTimeout(timer);
      then();
    };
    const timer = setTimeout(once, limit);
    void Promise.allSettled(this.open).then(once);
  }
}
