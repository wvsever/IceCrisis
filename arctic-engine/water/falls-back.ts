/** What a splash threw up comes down around it a moment later, and each handful leaves its own rings and foam in the water. */
export class FallsBack {
  private due: { after: number; x: number; z: number; wide: number }[] = [];
  /** `drop`: see `LiveWater.drop`. */
  private readonly drop: (x: number, z: number, wide: number, power: number) => void;
  constructor(drop: (x: number, z: number, wide: number, power: number) => void) { this.drop = drop; }
  /** `size` is about that of what fell in, in metres: larger splashes reach farther, and higher, so they take longer. */
  from(x: number, z: number, size: number) {
    const root = Math.sqrt(size);
    for (let n = 0; n < 16; n++) { const a = (n + Math.random()) * (Math.PI / 8), far = 0.7 + Math.random() * 0.75; this.due.push({ after: root * (0.42 + far * 0.25 + Math.random() * 0.12), x: x + Math.sin(a) * far * root, z: z + Math.cos(a) * far * root, wide: root * (0.1 + Math.random() * 0.16) }); }
  }
  update(seconds: number) {
    if (!seconds || !this.due.length) return;
    this.due = this.due.filter((d) => { d.after -= seconds; if (d.after > 0) return true; this.drop(d.x, d.z, d.wide, 2.2); return false; });
  }
}
