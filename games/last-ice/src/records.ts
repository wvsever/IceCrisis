/** What a level was finished with. */
export interface Result { seconds: number; fish: number; stones: number }
export type Records = Partial<Record<number, Result>>;

const fits = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const sound = (r: Result | undefined) => !!r && fits(r.seconds) && fits(r.fish) && fits(r.stones);
/** The records with this result in them: the shortest time, and the most found, which need not be from the same run. */
export function withResult(records: Records | undefined, level: number, now: Result): Records {
  const was = records?.[level];
  return { ...records, [level]: sound(was) ? { seconds: Math.min(was!.seconds, now.seconds), fish: Math.max(was!.fish, now.fish), stones: Math.max(was!.stones, now.stones) } : now };
}
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
/** What the button of a level says after its name. Nothing for a level that was never finished, or when what the browser kept makes no sense. */
export const told = (records: Records | undefined, level: number, of: { fish: number; stones: number }) => {
  const r = records?.[level]; return sound(r) ? `${clock(r!.seconds)}, ${r!.fish}/${of.fish} fish, ${r!.stones}/${of.stones} stones` : '';
};
