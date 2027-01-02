/** The light of a moment as plain data: where the sun stands, what sky, clouds and air look like, how much light the film takes in. */
import type { Vector3 } from 'three';

/** Linear light, unless it says otherwise. */
export type Rgb = readonly [number, number, number];
export interface NightSky {
  /** How much of this there is: 0 by day, 1 at dusk and at night. */ much: number;
  /** Added between the glow and the dark sky, on the side of the sun. */ rose: Rgb;
  /** On the other side: the last light on the air, and below it the shadow of the earth. */ belt: Rgb; shade: Rgb;
  /** How bright the stars are, and the northern lights. */ stars: number; aurora: number;
}
export interface LightState {
  /** The direction to the sun or the moon, one long. */ sun: Vector3;
  /** Its colour, how strong it is as a lamp, and how dark its shadows are, 0 to 1. */ colour: Rgb; strength: number; shade: number;
  /** The sky low over the horizon, and what is added to it towards the sun. The far air has the same colours. */ horizon: Rgb; glow: Rgb;
  /** The sky higher up, and straight above. */ high: Rgb; top: Rgb;
  /** The wide shine around the sun, and the glare of its disc. */ shine: Rgb; glare: Rgb;
  /** Clouds in their own shade, and in the sun. */ dim: Rgb; lit: Rgb;
  /** What comes back from snow and water below. */ below: Rgb;
  /** How strong the light of the sky is on everything, and an even light on top of that. */ ambient: number; fill: number;
  /** How much light the film needs. */ exposure: number;
  /** Colour of spray, snow and dust in the finished picture, as a share of white. */ air: Rgb;
  /** Light that ice lets through, as a share of what it is by day. */ through: number;
  /** The sun and the sky on the coarse shapes that are seen in the water. */ mirrorSun: Rgb; mirrorSky: Rgb;
  /** Metres that you can see. */ sees: number;
  /** How closed the clouds are, 0 to 1; how clearly the sun is seen through them as a disc; how much dark and light they show. */ closed: number; disc: number; fine: number;
  /** A closed sky: its light as you see it, what the sun adds to that on its side, and its light on things. */ grey: Rgb; greyGlow: Rgb; cover: Rgb;
  night: NightSky;
}
