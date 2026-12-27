export type QualityName = 'low' | 'medium' | 'high';

export interface Quality {
  readonly name: QualityName;
  /** Highest number of drawn pixels per screen pixel, in each direction. */
  density: number;
  shadowSize: number;
  /** Size of the mirrored scene on the water relative to the canvas; 0 reflects only the sky. */
  mirror: number;
  /** Rings and spokes of the ocean surface. */
  ocean: readonly [number, number];
  /** Layers of noise in the clouds. */
  cloudDetail: number;
}

export const QUALITY: Record<QualityName, Quality> = {
  low: { name: 'low', density: 1, shadowSize: 1024, mirror: 0, ocean: [70, 80], cloudDetail: 3 },
  medium: { name: 'medium', density: 1.5, shadowSize: 2048, mirror: 0.5, ocean: [130, 144], cloudDetail: 5 },
  high: { name: 'high', density: 2, shadowSize: 4096, mirror: 1, ocean: [130, 144], cloudDetail: 6 },
};

export const isQuality = (value: unknown): value is QualityName => typeof value === 'string' && value in QUALITY;
