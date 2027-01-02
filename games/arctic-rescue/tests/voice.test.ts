import { expect, it } from 'vitest';
import { LOST_CUB } from '../src/missions/mission.ts';
import { newRescue } from '../src/sim/rescue.ts';
import { newHeard, says } from '../src/view/voice.ts';

const cub = () => newRescue(LOST_CUB, 3, 1).cubs[0]!;
it('says once that it is calmed, and that it is home', () => { const c = cub(), h = newHeard(c, 0); expect(says(h, c, 1)).toBeNull(); c.mode = 'follow'; expect([says(h, c, 2), says(h, c, 3)]).toEqual(['coo', null]); c.mode = 'safe'; expect([says(h, c, 4), says(h, c, 5)]).toEqual(['coo', null]); });
it('goes on asking for help while it is stuck or freezes, but not all the time', () => { const c = cub(); c.mode = 'blocked'; c.warmth = 70; const h = newHeard(c, 0), at: number[] = []; for (let n = 1; n <= 600; n++) if (says(h, c, n) === 'whine') at.push(n); expect(at).toEqual([240, 480]); c.mode = 'follow'; expect(says(h, c, 900)).toBeNull(); c.warmth = 20; expect(says(h, c, 901)).toBe('whine'); });
it('cries out when it falls into the water, and is glad to be warm again', () => { const c = cub(); c.mode = 'follow'; c.warmth = 50; const h = newHeard(c, 0); c.body.mode = 'swim'; expect([says(h, c, 1), says(h, c, 2)]).toEqual(['yelp', null]); c.body.mode = 'ground'; c.warmth = 91; expect(says(h, c, 3)).toBe('coo'); c.warmth = 85; says(h, c, 4); c.warmth = 91; expect(says(h, c, 5)).toBeNull(); });
