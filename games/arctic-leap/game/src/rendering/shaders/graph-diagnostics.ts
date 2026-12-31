import { observedBackend, type ShaderBackend } from '../../../../../../arctic-engine/gpu/capabilities.ts';

export type GraphBuildResult =
  | { status: 'completed'; actual: ShaderBackend; label: string }
  | { status: 'rejected' | 'failed'; actual: ShaderBackend; label: string; reason: string };

/**
 * Observe a renderer-owned compile operation without modifying global console,
 * device scopes or lifecycle. A completed promise is not proof of shader
 * execution or of absence of asynchronous native validation errors.
 */
export async function inspectGraphBuild(expected: Exclude<ShaderBackend, 'unknown'>,
  backend: unknown, label: string, compile: () => Promise<unknown>): Promise<GraphBuildResult> {
  const actual = observedBackend(backend);
  if (actual !== expected) return { status: 'rejected', actual, label, reason: 'Unexpected initialized backend' };
  try {
    await compile();
    return { status: 'completed', actual, label };
  } catch (error) {
    return { status: 'failed', actual, label, reason: error instanceof Error ? error.message : String(error) };
  }
}
