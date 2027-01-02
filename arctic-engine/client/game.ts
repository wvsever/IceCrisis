/** What a game on foot tells the client about itself, and what it gets to draw with. */
import type { Vector3 } from 'three';
import type { Afloat, OpenLandscape } from '../land/landscape.ts';
import type { Model, Pose } from '../net/pilot.ts';
import type { FromServer, Player } from '../net/protocol.ts';
import type { Field } from '../sim/floes.ts';
import type { Walker } from '../sim/walker.ts';
import type { ModelFiles, Models } from './assets.ts';
import type { Sound } from './sound.ts';
import type { Stage } from './stage.ts';

export type Room<R> = Extract<FromServer<unknown, unknown, R>, { t: 'room' }>;
export interface World { tick: number; field: Field }
export interface Actor { walker: Walker; size: number; /** Ticks for a climb. */ climbs: number; hidden: boolean; /** Drawn with the model of a cub, if the game brings one. */ cub?: boolean }
/** What a game gets to draw with, once for each picture. */
export interface Scene<W, R> {
  world: W; room: Room<R> | null; /** The player's own bear, or -1. */ mine: number; /** The bear that is watched. */ watched: number; /** No player is left in the game, and this one may skip the rest: Enter, or Y on a gamepad. */ alone: boolean; models: Models; stage: Stage; sound: Sound;
  seconds: number; now: number; pose(n: number): Pose; player(n: number): Player | undefined; lift(w: Walker): number; /** On which side of the picture a place lies, for its sound: -1 is left, 1 is right. */ side(x: number, z: number): number;
  /** A word at a place in the world; `keep` holds it on the screen when the place is not. */ tag(id: string, text: string, x: number, y: number, z: number, look?: 'goal' | 'alarm' | '', keep?: boolean, /** Of the player it is about. */ color?: string): void;
  big(text: string, seconds: number, less?: boolean, alarm?: boolean): void;
}
export interface Choice { readonly id: string; readonly name: string; readonly text: string }
export interface Meter { name: string; value: number; low: boolean }
export interface Game<W extends World, T, S, R> {
  id: string; title: string; lead: string; /** Key and what it does, besides moving. */ keys: readonly (readonly [string, string])[]; least: number; most: number; /** What the host can choose to play: the `choices` of the server, with their words. */ choices?: readonly Choice[]; model: Model<W, T, S>;
  sun: Vector3; field(w: W): Field;
  /** Bears of players first, in their order, then others. */ actors(w: W): Actor[]; storm(w: W): number;
  /** The scene behind the menu. */ demo(): W; look: { at: Vector3; far: number; high: number };
  models: ModelFiles; furnish(stage: Stage, models: Models): void | Promise<void>;
  /** Where the game lies in the landscape of a development build, and which loose ice may stand around it. */ land: { at: readonly [number, number]; /** Metres from the eyes beyond which land is painted once, from the middle of the game; `true` for all land. */ far: number | true; /** The middle of where bears go, when it is not the origin. */ middle?: Vector3; /** Where the sun stands there, if mountains would hide it. */ sun?: Vector3; eyes: readonly (readonly [number, number, number])[]; keep(kind: Afloat, x: number, z: number, radius: number): boolean };
  /** Opens the landscape of a development build. Null in every other build. */ openLand: OpenLandscape | null;
  draw(s: Scene<W, R>): void;
  hud(s: Scene<W, R>): { phase: string; clock: string; side: string[]; meters: Meter[]; prompt: string; part: number };
  /** Heading, and what stands under it. */ results(r: R, room: Room<R>, me: number): { title: string; lines: string[]; table: { player: Player | undefined; text: string }[]; good: boolean };
}
