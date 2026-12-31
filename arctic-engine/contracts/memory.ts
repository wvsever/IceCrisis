/**
 * Memory on the graphics card.
 * - Whoever makes a texture, buffer, target or material releases it. What was passed in is borrowed, and the borrower never releases it.
 * - After the graphics device is lost everything is made again from data in ordinary memory. Nothing is read back from the card to do so.
 */
export interface Releasable {
  /** Gives back all that this made itself. A second call does nothing. */
  dispose(): void;
}
