/** Layers of three.js that mean the same in every module. Layer 0 is for everything else. */

/** What is too fine to be seen in broken water, or lies flat on the ice: mirrors leave it out. Every camera of a game sees it. */
export const FINE = 1;
/** Shapes that only throw a shadow, in the place of what is seen. No camera of a game sees it; the camera of a lamp that should has to turn it on. */
export const SHADE = 2;
