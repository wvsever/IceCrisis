/** Whether a captured picture shows anything, in the size and from the backend that were asked for. Not whether it is good. */

/** What a picture consists of. */
export interface Look { /** Different colours. */ colours: number; /** Share of the points with the most common colour, 0 to 1. */ most: number; /** Share of the fields, 16 by 9 of them, in which something can be told apart, 0 to 1. */ alive: number }

/**
 * Looks at every point of a picture, given as red, green, blue and alpha for each point.
 * Uses nothing outside itself, so that a capture script can hand it to a page, where the browser reads the picture.
 */
export function look({ data, width, height }: { data: ArrayLike<number>; width: number; height: number }): Look {
  const COLUMNS = 16, ROWS = 9, seen = new Map<number, number>(), n = new Float64Array(COLUMNS * ROWS), sum = new Float64Array(COLUMNS * ROWS), squares = new Float64Array(COLUMNS * ROWS); let most = 0, alive = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4, r = data[i]!, g = data[i + 1]!, b = data[i + 2]!, colour = (r << 16) | (g << 8) | b, count = (seen.get(colour) ?? 0) + 1, field = Math.floor(y * ROWS / height) * COLUMNS + Math.floor(x * COLUMNS / width), v = (r + g + b) / 3;
    seen.set(colour, count); if (count > most) most = count; n[field]!++; sum[field]! += v; squares[field]! += v * v;
  }
  // A brightness that spreads by less than one of 255 steps is a plain field.
  for (let f = 0; f < n.length; f++) if (n[f] && squares[f]! / n[f]! - (sum[f]! / n[f]!) ** 2 > 1) alive++;
  return { colours: seen.size, most: most / (width * height), alive: alive / n.length };
}

export interface Shot extends Look { width: number; height: number; /** What really drew it, as seen from outside the game. */ backend: string | null }
export interface Asked { width: number; height: number; backend: string }

/**
 * What is wrong with a picture, in words. Nothing means that it may be compared.
 * The limits lie far from both sides: the 54 pictures of the first baseline have over 23,000 colours, at most 6% of one of them, and something in 93% of the fields.
 * A black canvas under the signs of a game has 92% of one colour and something in 17% of the fields, but still 9,000 colours.
 */
export function faults(shot: Shot, asked: Asked): string[] {
  const found: string[] = [], percent = (v: number) => `${Math.round(v * 100)}%`;
  if (shot.width !== asked.width || shot.height !== asked.height) found.push(`is ${shot.width}x${shot.height}, asked ${asked.width}x${asked.height}`);
  if (shot.backend !== asked.backend) found.push(`was drawn with ${shot.backend ?? 'an unknown backend'}, asked ${asked.backend}`);
  if (shot.most > 0.5) found.push(`${percent(shot.most)} of it has one colour`);
  if (shot.alive < 0.5) found.push(`only ${percent(shot.alive)} of its fields show anything`);
  if (shot.colours < 1000) found.push(`has only ${shot.colours} colours`);
  return found;
}
