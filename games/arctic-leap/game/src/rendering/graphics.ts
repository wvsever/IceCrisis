import { REVISION, WebGLRenderer, type Camera, type Scene } from 'three';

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

/** Shared pass boundary. Callers retain ownership of scene state and pass resources. */
export function renderPasses(mirror: () => void, main: () => void): void {
  mirror();
  main();
}

/** Owns the legacy renderer and its canvas. Backend-specific effects use legacy explicitly. */
export class LegacyGraphics implements SceneRenderer {
  readonly legacy: WebGLRenderer;
  private phase: GraphicsPhase = 'ready';
  onChange?: (phase: GraphicsPhase) => void;

  constructor(container: HTMLElement, debug = false) {
    this.legacy = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    // Asking for the logs of every shader makes the page wait for the graphics card, and tells a player nothing.
    this.legacy.debug.checkShaderErrors = debug || import.meta.env.DEV;
    this.canvas.tabIndex = -1;
    this.canvas.setAttribute('aria-label', 'Game view');
    this.canvas.addEventListener('webglcontextlost', this.lost);
    this.canvas.addEventListener('webglcontextrestored', this.restored);
    container.append(this.canvas);
  }

  get canvas() { return this.legacy.domElement; }
  get diagnostics(): GraphicsDiagnostics { return { backend: 'webgl2', phase: this.phase, rendererIdentity: { threeRevision: REVISION } }; }

  private lost = (event: Event) => {
    event.preventDefault();
    if (this.phase !== 'ready') return;
    this.phase = 'lost';
    this.onChange?.(this.phase);
  };

  private restored = () => {
    if (this.phase !== 'lost') return;
    this.phase = 'ready';
    this.onChange?.(this.phase);
  };

  resize(width: number, height: number, density: number) {
    if (this.phase !== 'ready') return;
    this.legacy.setPixelRatio(density);
    this.legacy.setSize(width, height, false);
  }

  render(scene: Scene, camera: Camera) {
    if (this.phase === 'ready') this.legacy.render(scene, camera);
  }

  dispose() {
    if (this.phase === 'disposed') return;
    this.phase = 'disposed';
    this.onChange = undefined;
    this.canvas.removeEventListener('webglcontextlost', this.lost);
    this.canvas.removeEventListener('webglcontextrestored', this.restored);
    try { this.legacy.dispose(); }
    finally {
      try { this.legacy.forceContextLoss(); }
      finally { this.canvas.remove(); }
    }
  }
}
