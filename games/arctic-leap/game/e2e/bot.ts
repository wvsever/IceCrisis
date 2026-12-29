import type { Page } from '@playwright/test';
import { DT, JUMP } from '../src/simulation/constants';
import { floePose, toLocal, type Course } from '../src/simulation/course';
import { headingOf, wrapAngle } from '../src/simulation/math';
import { edgeInfo, FLOE_SHAPES } from '../src/simulation/shapes';
import { idleControls, stepGame, type GameState } from '../src/simulation/simulation';

interface View { state: GameState; aim: { yaw: number; pitch: number } }

/** Plays through real key and mouse events, in drag-to-aim mode. It reads the game state only to decide what to press. */
export class Bot {
  private course!: Course;
  constructor(private readonly page: Page) {}

  async begin() {
    await this.page.waitForFunction(() => 'arcticLeap' in window);
    this.course = await this.page.evaluate(() => (window as any).arcticLeap.course);
  }

  look(): Promise<View> {
    return this.page.evaluate(() => { const v = (window as any).arcticLeap; return { state: v.state(), aim: v.aim() }; });
  }

  /** Waits up to `seconds` of game time: on a slow machine the game runs slower than the clock. The test's own time limit covers a game that stops. */
  async until(done: (s: GameState) => boolean, seconds: number): Promise<GameState> {
    // No extra look before the loop: a frame lost here makes the bot snap too late.
    let limit = Infinity;
    for (;;) {
      const { state } = await this.look();
      limit = Math.min(limit, state.tick + seconds / DT);
      if (done(state) || state.outcome) return state;
      if (state.tick > limit) throw new Error(`Timed out in mode ${state.bear.mode}, tick ${state.tick}`);
      await this.page.waitForTimeout(15);
    }
  }

  /** Turns the view by dragging with the right button, which never triggers a catch. */
  async face(yaw: number) {
    const { mouse } = this.page;
    for (let i = 0; i < 12; i++) {
      const error = wrapAngle(yaw - (await this.look()).aim.yaw);
      if (Math.abs(error) < 0.01) return;
      const dx = Math.max(-300, Math.min(300, -error / 0.0024));
      await mouse.move(400 - dx / 2, 220);
      await mouse.down({ button: 'right' });
      await mouse.move(400 + dx / 2, 220);
      await mouse.up({ button: 'right' });
    }
  }

  private yawTo(state: GameState, id: number) {
    const goal = floePose(this.course.floes[id]!, state.tick * DT);
    return headingOf(goal.x - state.bear.position.x, goal.z - state.bear.position.z);
  }

  private inset(state: GameState) {
    const floe = this.course.floes[state.bear.floe]!, p = toLocal(floePose(floe, state.tick * DT), state.bear.position.x, state.bear.position.z);
    return edgeInfo(FLOE_SHAPES[floe.model].outline, p.x, p.z).inset;
  }

  /** After waiting `lead` ticks and holding Space for `hold`: how deep is the landing on `to`, and when should the catch be pressed? */
  private plan(state: GameState, yaw: number, pitch: number, to: number, lead: number, hold: number, wantFish: boolean): { inset: number; press: number } {
    const flight = (press: number) => {
      const s = structuredClone(state), aim = { ...idleControls(), aimYaw: yaw, aimPitch: pitch };
      for (let i = 0; i < lead + hold; i++) stepGame(this.course, s, { ...aim, charge: i >= lead });
      for (let i = 0; i < 160; i++) {
        stepGame(this.course, s, { ...aim, catch: i === press });
        if (i > 0 && s.bear.mode !== 'air') break;
      }
      return s;
    };
    const end = flight(-1), inset = end.bear.floe === to ? this.inset(end) : -1, hits: number[] = [];
    if (wantFish && inset > 0) for (let press = 0; press < 60; press += 3) if (flight(press).score.fish > state.score.fish) hits.push(press);
    return { inset, press: hits.length > 4 ? hits[Math.floor(hits.length / 2)]! : -1 };
  }

  /** How many ticks to hold Space for the deepest landing. */
  private bestHold(state: GameState, yaw: number, pitch: number, to: number): number {
    let best = -1, hold = 0;
    for (let h = 9; h <= JUMP.chargeTime / DT; h += 3) {
      const { inset } = this.plan(state, yaw, pitch, to, 3, h, false);
      if (inset > best) { best = inset; hold = h; }
    }
    return hold;
  }

  /** Would clicking now catch a fish? True once the jump is over, to stop waiting. */
  private snapWorks(state: GameState): boolean {
    if (state.bear.mode !== 'air') return true;
    // The click arrives a few ticks late, so it must work over a range of delays.
    return [2, 7].every((delay) => {
      const s = structuredClone(state);
      for (let i = 0; i < 60 && s.bear.mode === 'air'; i++) stepGame(this.course, s, { ...idleControls(), catch: i === delay });
      return s.score.fish > state.score.fish;
    });
  }

  /** Runs to the edge, waits for a good moment, charges as far as needed, jumps and snaps at the fish. */
  async hop(to: number, wantFish: boolean, aimed?: () => Promise<unknown>) {
    const { page } = this, lead = 3;
    let { state } = await this.look();
    const from = state.bear.floe;
    await this.face(this.yawTo(state, to));
    await page.keyboard.down('KeyW');
    state = await this.until((s) => this.inset(s) < 0.12, 8);
    await page.keyboard.up('KeyW');
    await this.face(this.yawTo(state, to));
    if (aimed) {
      await page.keyboard.down('Space');
      await this.until((s) => s.bear.charge >= 0.5, 6);
      await aimed();
      await page.keyboard.press('KeyQ');
      await page.keyboard.up('Space');
      await this.until((s) => s.bear.charge < 0 && !s.bear.chargeLocked, 3);
    }
    const giveUp = (await this.look()).state.tick + (wantFish ? 12 / DT : 0);
    for (;;) {
      const view = await this.look(), { yaw, pitch } = view.aim, hold = this.bestHold(view.state, yaw, pitch, to);
      const { press } = this.plan(view.state, yaw, pitch, to, lead, hold, wantFish);
      if (!hold) await this.face(this.yawTo(view.state, to));
      if (hold && (press >= 0 || view.state.tick >= giveUp)) {
        await page.keyboard.down('Space');
        // Letting go also takes a few ticks to arrive.
        await this.until((s) => s.bear.charge >= Math.min(1, ((hold - lead) * DT) / JUMP.chargeTime), 6);
        await page.keyboard.up('Space');
        if (press >= 0) {
          // Decide again from the actual flight, as a player watching the fish would.
          await this.until((s) => s.bear.mode !== 'ice' && this.snapWorks(s), 2).catch(() => {});
          await page.mouse.down();
          await page.mouse.up();
        }
        break;
      }
      await page.waitForTimeout(10);
    }
    // The game handles the release in its next frame. Until then the bear still stands on the floe it jumps from, which is no landing.
    await this.until((s) => s.bear.mode !== 'ice' || s.bear.floe !== from, 2);
    return this.until((s) => s.bear.mode === 'ice' || s.bear.mode === 'swim', 4);
  }

  /** Swims to a floe and climbs out. */
  async recover(to: number) {
    const { state } = await this.look();
    await this.face(this.yawTo(state, to));
    await this.page.keyboard.down('KeyW');
    await this.page.keyboard.down('KeyE');
    const out = await this.until((s) => s.bear.mode === 'ice', 14);
    await this.page.keyboard.up('KeyW');
    await this.page.keyboard.up('KeyE');
    return out;
  }
}
