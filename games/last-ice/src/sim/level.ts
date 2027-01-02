import type { Land } from './land';
import type { Box, Mass, V3 } from './solid';
import type { Game } from './game';

/** What a level is made of. +Z leads into it; the sea is at height zero. */
export interface Water { min: V3; max: V3 }
export interface Region { min: V3; max: V3 }
export interface Checkpoint extends Region { id: string; spawn: V3; yaw: number }
export interface Lever { id: string; at: V3; hint: string; look: 'lever' | 'valve' | 'breaker'; /** Which way its front looks: 0 is north, a quarter turn is west. */ yaw?: number }
export interface Heart { id: string; at: V3; name: string; /** Caged until the power is off. */ caged?: boolean }
export interface Stone { id: string; at: V3; text: string }
export interface Drone { id: string; path: V3[]; speed: number }
export interface Vent { at: V3; size: V3; period: number; open: number; phase: number; /** The lever that stops it, besides the main power. */ off?: string }
export interface Icicle { at: V3 }
export interface Zone extends Region { name: string; /** 0 to 1: how much daylight. */ sky: number; /** Said on the first visit. */ line?: string }
export interface Mover { id: string; from: V3; to: V3; period: number; /** 0 to 1: where in its path it starts. */ phase?: number }
export interface Plate { id: string; min: V3; max: V3 }
/** Gusts that push her along the deck unless something shelters her. */
export interface Wind extends Region { push: V3; period: number; blow: number }

export interface Level {
  id: number; title: string; pitch: string; opening: string;
  /** Open ground that is not made of boxes. */ land?: Land;
  mass: Mass; hull?: Mass; boxes: Box[]; water: Water[]; checkpoints: Checkpoint[]; levers: Lever[]; hearts: Heart[]; stones: Stone[]; fish: V3[];
  drones: Drone[]; vents: Vent[]; icicles: Icicle[]; zones: Zone[]; movers: Mover[]; plates: Plate[]; start: V3;
  /** What each lever opens by itself. */
  opens: Record<string, string>;
  /** Said when a gate opens, because she often looks the other way. */
  gateLines: Record<string, string>;
  /** What opens when every plate is pressed. */
  platesOpen?: string;
  /** Pulling all of these cuts the power: drones, vents and the lock of `cage`. */
  power: { levers: readonly string[]; cage: string; line: string };
  altar?: V3; altarOpens?: string;
  wind?: Wind;
  /** Her cub behind the lock, and where to bring it. */
  cub?: { at: V3; exit: Region };
  objective(game: Game): string;
}

export const region = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Region => ({ min: [x0, y0, z0], max: [x1, y1, z1] });
