/** Native WGSL diagnostics on a borrowed, already initialized device. */
export interface ShaderDiagnostic {
  type: GPUCompilationMessageType;
  message: string;
  line: number;
  column: number;
  offset: number;
  length: number;
}

export type WgslCompilation =
  | { status: 'compiled'; module: GPUShaderModule; messages: ShaderDiagnostic[]; validation: null }
  | { status: 'rejected'; messages: ShaderDiagnostic[]; validation: string | null };

/**
 * Module compilation is not pipeline creation or execution evidence.
 * Push/create/pop synchronously, before any await, so the helper does not
 * leave a device-wide error scope open across unrelated asynchronous work.
 * The renderer owner retains the device; this function never destroys it.
 * Device-loss/transport exceptions propagate instead of being called success.
 */
export async function inspectWgsl(device: GPUDevice, label: string, code: string): Promise<WgslCompilation> {
  device.pushErrorScope('validation');
  let module: GPUShaderModule;
  try {
    module = device.createShaderModule({ label, code });
  } catch (error) {
    await device.popErrorScope();
    throw error;
  }
  const validationPromise = device.popErrorScope();
  const [info, validationError] = await Promise.all([module.getCompilationInfo(), validationPromise]);
  const messages = info.messages.map(m => ({
    type: m.type, message: m.message, line: m.lineNum, column: m.linePos, offset: m.offset, length: m.length,
  }));
  const validation = validationError?.message ?? null;
  if (validation !== null || messages.some(m => m.type === 'error')) {
    return { status: 'rejected', messages, validation };
  }
  return { status: 'compiled', module, messages, validation: null };
}
