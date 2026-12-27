import { SCORE } from '../simulation/constants';

export interface Score {
  points: number;
  fish: number;
  /** Fish caught since the bear last fell in the water. */
  streak: number;
  startZ: number;
  /** Furthest whole metres reached on ice; each metre counts once. */
  metres: number;
}

export const createScore = (startZ: number): Score => ({ points: 0, fish: 0, streak: 0, startZ, metres: 0 });

/** Multiplier for the next fish. */
export const nextMultiplier = (score: Score) => Math.min(SCORE.maxStreak, score.streak + 1);

export function recordCatch(score: Score): number {
  const points = SCORE.commonFish * nextMultiplier(score);
  score.streak++;
  score.fish++;
  score.points += points;
  return points;
}

export function recordProgress(score: Score, z: number): void {
  const metres = Math.floor(z - score.startZ);
  if (metres <= score.metres) return;
  score.points += (metres - score.metres) * SCORE.perMetre;
  score.metres = metres;
}
