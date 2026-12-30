import { DirectionalLight, Group, HemisphereLight, Vector3, type Camera } from 'three';
import { auroraGlow } from './aurora';
import type { LightProfile } from './light';

/** Global polar-night fill, matching the established legacy lighting intent.
 * A weak sky hemisphere follows the deterministic aurora clock; a steady,
 * non-shadow-casting directional source preserves foreground readability.
 * The component owns only its light objects, not the scene or camera. */
export class NightIllumination {
  readonly group = new Group();
  readonly glow: HemisphereLight;
  readonly behind: DirectionalLight;
  private readonly direction = new Vector3();

  constructor(private readonly night: NonNullable<LightProfile['night']>) {
    this.glow = new HemisphereLight(night.glow.color, 0x04100c, night.glow.intensity * auroraGlow(0));
    this.behind = new DirectionalLight(0xe4e8ff, night.behind);
    this.behind.castShadow = false;
    this.behind.position.set(0, 0.35, 1);
    this.group.add(this.glow, this.behind, this.behind.target);
  }

  update(seconds: number, camera: Camera) {
    this.glow.intensity = this.night.glow.intensity * auroraGlow(seconds);
    // Keep the fill independent of camera translation and aurora intensity.
    // A vertical camera has no meaningful horizontal heading: use a finite
    // deterministic default instead of amplifying tiny floating-point errors.
    camera.getWorldDirection(this.direction).setY(0);
    if (this.direction.lengthSq() < 1e-8) this.direction.set(0, 0, -1);
    this.behind.position.copy(this.direction.normalize().negate()).setY(0.35);
  }

  dispose() {
    this.group.removeFromParent();
    this.group.clear();
  }
}
