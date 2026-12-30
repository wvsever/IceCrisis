import { Color, DirectionalLight, type Object3D, type Scene } from 'three';

/** Fixed linear achromatic reference background, not a sampled display RGB.
 * Output transforms remain those of the selected actual renderer. */
export const ISOLATED_BACKGROUND = 0.18;
export interface DiagnosticIsolationFrame {
  mode: 'isolated';
  backgroundLinearRGB: [number, number, number];
  fogDisabled: boolean;
  environmentLightingRetained: boolean;
  hiddenRootCount: number;
  visibleBearRoot: boolean;
  visibleOverlay: boolean;
}

/** Keep the real scene/posed bear and its lighting resources. Suppress every
 * other scene root, including unknown future scenery, without deleting or
 * replacing meshes, materials, animation, or authoritative state. The
 * diagnostic scene lives for the whole session, including recovery. */
export class DiagnosticIsolation {
  private readonly allowed: Set<Object3D>;
  constructor(private readonly scene: Scene, private readonly bear: Object3D, private readonly overlay: Object3D | null) {
    if (bear.parent !== scene || (overlay && overlay.parent !== scene))
      throw Error('Isolated diagnostic roots must belong to actual game scene');
    const lights = scene.children.filter((root): root is DirectionalLight => root instanceof DirectionalLight);
    if (lights.length !== 1 || !lights[0]!.visible || !scene.environment)
      throw Error('Isolated diagnostic scene requires reference sun and environment');
    this.allowed = new Set([bear, ...lights, ...lights.map(light => light.target), ...(overlay ? [overlay] : [])]);
    this.apply();
  }

  hiddenRoots() { return this.scene.children.filter(root => !this.allowed.has(root)); }

  apply() {
    this.scene.background = new Color(ISOLATED_BACKGROUND, ISOLATED_BACKGROUND, ISOLATED_BACKGROUND);
    this.scene.fog = null;
    this.scene.fogNode = null;
    for (const root of this.hiddenRoots()) root.visible = false;
  }

  observe(): DiagnosticIsolationFrame {
    const { scene, bear, overlay } = this, hidden = this.hiddenRoots();
    const background = scene.background;
    if (bear.parent !== scene || !bear.visible || (overlay && (overlay.parent !== scene || !overlay.visible)) ||
        hidden.some(root => root.visible) || !(background instanceof Color) ||
        background.toArray().some(value => value !== ISOLATED_BACKGROUND) ||
        scene.fog !== null || scene.fogNode != null || !scene.environment)
      throw Error('Unexpected isolated diagnostic scene presentation');
    return { mode: 'isolated', backgroundLinearRGB: [background.r, background.g, background.b], fogDisabled: true,
      environmentLightingRetained: true, hiddenRootCount: hidden.length, visibleBearRoot: true, visibleOverlay: !!overlay };
  }
}
