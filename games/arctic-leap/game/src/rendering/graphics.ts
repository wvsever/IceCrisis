import type { Camera, Scene } from 'three';

/** The active gameplay backend, not a browser capability guess. */
export type GraphicsBackend = 'webgl2' | 'webgpu';
export type GraphicsPhase = 'ready' | 'lost' | 'disposed';
export interface GraphicsDiagnostics {
  backend: GraphicsBackend;
  phase: GraphicsPhase;
  /** Identity of the live renderer; never a separate capability probe. */
  rendererIdentity?: { threeRevision: string; adapter?: { vendor: string; architecture: string; device: string; description: string; isFallbackAdapter: boolean | null }; device?: { features: string[]; maxTextureDimension2D: number; maxBindGroups: number } };
}
export interface SceneRenderer {
  readonly canvas: HTMLCanvasElement;
  readonly diagnostics: GraphicsDiagnostics;
  resize(width: number, height: number, density: number): void;
  render(scene: Scene, camera: Camera): void;
  dispose(): void;
}
