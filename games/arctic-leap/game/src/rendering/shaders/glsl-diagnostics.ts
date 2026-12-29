/** Native GLSL ES 3.00 program inspection on a borrowed WebGL 2 context.
 * Never bind the program, draw, clear errors, or dispose the context. This
 * qualification-only diagnostic may synchronize with the driver.
 * Linking does not establish pipeline execution, visual parity or timing.
 */
export interface GlslStageDiagnostic {
  compiled: boolean;
  log: string;
}

export type GlslProgramInspection =
  | { status: 'linked'; vertex: GlslStageDiagnostic; fragment: GlslStageDiagnostic; linkLog: string }
  | { status: 'rejected'; phase: 'compile' | 'link'; vertex: GlslStageDiagnostic; fragment: GlslStageDiagnostic; linkLog: string | null }
  | { status: 'unavailable'; reason: string };

export function inspectGlslProgram(gl: WebGL2RenderingContext, vertexSource: string,
  fragmentSource: string): GlslProgramInspection {
  const unavailable = (reason: string): GlslProgramInspection => ({ status: 'unavailable', reason });
  if (gl.isContextLost()) return unavailable('WebGL 2 context lost');
  let vertex: WebGLShader | null = null;
  let fragment: WebGLShader | null = null;
  let program: WebGLProgram | null = null;
  try {
    vertex = gl.createShader(gl.VERTEX_SHADER);
    fragment = gl.createShader(gl.FRAGMENT_SHADER);
    if (!vertex || !fragment) return unavailable('Shader allocation failed');
    const compile = (shader: WebGLShader, source: string): GlslStageDiagnostic => {
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      return {
        compiled: gl.getShaderParameter(shader, gl.COMPILE_STATUS) === true,
        log: gl.getShaderInfoLog(shader) ?? '',
      };
    };
    const v = compile(vertex, vertexSource);
    const f = compile(fragment, fragmentSource);
    if (gl.isContextLost()) return unavailable('WebGL 2 context lost during compilation');
    if (!v.compiled || !f.compiled) {
      return { status: 'rejected', phase: 'compile', vertex: v, fragment: f, linkLog: null };
    }
    program = gl.createProgram();
    if (!program) return unavailable('Program allocation failed');
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    const linked = gl.getProgramParameter(program, gl.LINK_STATUS) === true;
    const linkLog = gl.getProgramInfoLog(program) ?? '';
    if (gl.isContextLost()) return unavailable('WebGL 2 context lost during linking');
    return linked
      ? { status: 'linked', vertex: v, fragment: f, linkLog }
      : { status: 'rejected', phase: 'link', vertex: v, fragment: f, linkLog };
  } finally {
    if (program) gl.deleteProgram(program);
    if (fragment) gl.deleteShader(fragment);
    if (vertex) gl.deleteShader(vertex);
  }
}
