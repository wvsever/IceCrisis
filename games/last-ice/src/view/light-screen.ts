import { BufferAttribute, BufferGeometry, Mesh, NoBlending, OrthographicCamera, ShaderMaterial, type IUniform, type WebGLRenderer, type WebGLRenderTarget } from 'three';

const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1), whole = new BufferGeometry();
whole.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));

/** A step that works on the whole picture. `uv` runs from 0 to 1. */
export class Step {
  readonly mesh: Mesh; readonly u: Record<string, IUniform>;
  constructor(uniforms: Record<string, unknown>, fragment: string) {
    this.u = Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }]));
    this.mesh = new Mesh(whole, new ShaderMaterial({ uniforms: this.u, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false, vertexShader: 'varying vec2 uv_; void main() { uv_ = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `varying vec2 uv_;\n${fragment}` }));
    this.mesh.frustumCulled = false;
  }
  draw(renderer: WebGLRenderer, to: WebGLRenderTarget | null, values: Record<string, unknown> = {}) {
    for (const [k, v] of Object.entries(values)) this.u[k]!.value = v;
    renderer.setRenderTarget(to); renderer.render(this.mesh, flat);
  }
  dispose() { (this.mesh.material as ShaderMaterial).dispose(); }
}
