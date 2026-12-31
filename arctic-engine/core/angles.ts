/** The same angle between -π and π: the short way round. */
export const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
