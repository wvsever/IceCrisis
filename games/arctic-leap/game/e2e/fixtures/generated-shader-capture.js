import { measureShaderSource } from '../../src/rendering/shaders/source-metrics.ts';

// Fixture-only, instance-scoped interception at the actual native API.
// No renderer internals, prototype edits, shader mutation or device ownership.
export function captureGeneratedShaders(device, gl) {
  const records = [], restores = [], pendingSources = new WeakMap();
  let label = 'unassigned', total = 0, closed = false;
  const maxModules = 128, maxCharacters = 4_000_000;
  function record(language, stage, source, diagnostics) {
    total += source.length;
    if (records.length >= maxModules || total > maxCharacters) {
      throw Error('Generated shader evidence exceeded capture budget');
    }
    records.push({ language, stage, label, source, diagnostics });
  }
  function wrap(target, name, invoke) {
    const original = target[name], own = Object.getOwnPropertyDescriptor(target, name);
    if (typeof original !== 'function') throw Error('Missing native shader API ' + name);
    Object.defineProperty(target, name, {
      configurable: true, writable: true,
      value: function(...args) { return invoke(original, this, args); },
    });
    restores.push(() => {
      if (own) Object.defineProperty(target, name, own);
      else delete target[name];
    });
  }
  function close() {
    if (closed) return;
    closed = true;
    for (const restore of restores.reverse()) restore();
  }
  try {
    if (device) {
      wrap(device, 'createShaderModule', (original, receiver, args) => {
        const module = Reflect.apply(original, receiver, args);
        const source = args[0].code;
        const stages = ['vertex', 'fragment', 'compute'].filter(s =>
          new RegExp('@' + s + '\\b').test(source));
        // Attach a rejection handler immediately; finish must still fail closed.
        const diagnostics = module.getCompilationInfo().then(info => ({
          messages: info.messages.map(m => ({ type: m.type, message: m.message, line: m.lineNum, column: m.linePos })),
          error: null,
        }), error => ({ messages: [], error: String(error) }));
        record('wgsl', stages.join('+') || 'unknown', source, diagnostics);
        return module;
      });
    } else if (gl) {
      wrap(gl, 'shaderSource', (original, receiver, args) => {
        const result = Reflect.apply(original, receiver, args);
        pendingSources.set(args[0], args[1]);
        return result;
      });
      wrap(gl, 'compileShader', (original, receiver, args) => {
        const result = Reflect.apply(original, receiver, args);
        const shader = args[0], source = pendingSources.get(shader);
        if (typeof source !== 'string') throw Error('Missing actual GLSL source');
        const type = gl.getShaderParameter(shader, gl.SHADER_TYPE);
        const stage = type === gl.VERTEX_SHADER ? 'vertex' : type === gl.FRAGMENT_SHADER ? 'fragment' : 'unknown';
        const compiled = gl.getShaderParameter(shader, gl.COMPILE_STATUS);
        const log = gl.getShaderInfoLog(shader);
        record('glsl', stage, source, Promise.resolve({
          messages: log ? [{ type: compiled ? 'info' : 'error', message: log }] : [],
          error: compiled ? null : 'GLSL compilation failed',
        }));
        return result;
      });
    } else throw Error('No actual shader API to observe');
  } catch (error) {
    close();
    throw error;
  }
  return {
    mark(next) { label = next; },
    close,
    async finish() {
      close();
      const shaders = await Promise.all(records.map(async r => {
        const diagnostics = await r.diagnostics;
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(r.source));
        return {
          language: r.language, stage: r.stage, label: r.label,
          sha256: Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join(''),
          metrics: measureShaderSource(r.language, r.source), ...diagnostics,
        };
      }));
      return { status: 'captured', modules: shaders.length, totalCharacters: total, shaders };
    },
  };
}
