import { shaderCapabilities, supportsShader, type ShaderRequirement } from '../../../../../../arctic-engine/gpu/capabilities.ts';
import { checkMaterialBindings, type MaterialBindingBudget } from './binding-budget';

/** Only finite, explicitly enumerated topology choices; uniforms and object
 * identities are not graph-configuration axes. */
export type VariantValue = boolean | string | number;
export interface VariantAxis {
  readonly name: string;
  readonly values: readonly VariantValue[];
}
export interface MaterialVariant {
  readonly material: string;
  readonly revision: number;
  readonly choices: readonly (readonly [string, VariantValue])[];
  /** Application-level descriptor, not Three's shader/program cache key. */
  readonly key: string;
}

const identifier = (value: string) => /^[a-zA-Z][a-zA-Z0-9_-]*$/.test(value);
const validValue = (value: VariantValue) => typeof value === 'boolean' ||
  (typeof value === 'string' && value.length > 0) ||
  (typeof value === 'number' && Number.isSafeInteger(value) && !Object.is(value, -0));

/** Declare finite graph topology choices once, outside the render loop.
 * maxVariants is a caller-reviewed structural configuration limit, not a
 * device performance target. A revision must change when graph semantics change.
 * The contract snapshots its inputs; enumeration does not allocate every variant.
 */
export function defineMaterialVariants(material: string, revision: number,
  axes: readonly VariantAxis[], maxVariants: number) {
  if (!identifier(material) || !Number.isSafeInteger(revision) || revision < 1 ||
      !Number.isSafeInteger(maxVariants) || maxVariants < 1) throw Error('Invalid material variant contract');
  const seen = new Set<string>();
  let combinations = 1;
  const schema = axes.map(axis => {
    if (!identifier(axis.name) || seen.has(axis.name) || !axis.values.length ||
        !axis.values.every(validValue) || new Set(axis.values).size !== axis.values.length) {
      throw Error('Invalid or duplicate variant axis: ' + axis.name);
    }
    seen.add(axis.name);
    if (axis.values.length > Math.floor(maxVariants / combinations)) {
      throw Error('Material variant count exceeds declared limit');
    }
    combinations *= axis.values.length;
    return Object.freeze({ name: axis.name, values: Object.freeze([...axis.values]) });
  }).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

  return Object.freeze({
    material, revision, combinations, axes: Object.freeze(schema),
    select(selection: Readonly<Record<string, VariantValue>>): MaterialVariant {
      const keys = Object.keys(selection);
      if (keys.length !== schema.length || keys.some(key => !seen.has(key))) {
        throw Error('Material variant selection must contain exactly the declared axes');
      }
      const choices = schema.map(axis => {
        if (!Object.hasOwn(selection, axis.name)) throw Error('Missing variant axis: ' + axis.name);
        const value = selection[axis.name]!;
        if (!validValue(value) || !axis.values.includes(value)) {
          throw Error('Unlisted variant choice: ' + axis.name);
        }
        return Object.freeze([axis.name, value] as const);
      });
      return Object.freeze({ material, revision, choices: Object.freeze(choices),
        key: JSON.stringify([material, revision, choices]) });
    },
  });
}

export type VariantAdmission =
  | { status: 'admitted'; backend: 'webgpu' | 'webgl2'; evidenceKey: string }
  | { status: 'unsupported' | 'rejected'; reason: string };

/** Reuse the existing feature and conservative fragment binding contracts.
 * Caller supplies enabled features and actual initialized backend limits.
 * Admission is not compile/link, execution, or visual qualification. Recheck
 * after a renderer/device epoch changes; never cache the admission as authority.
 */
export function admitMaterialVariant(variant: MaterialVariant, backend: unknown,
  enabledFeatures: Iterable<string>, requirement: ShaderRequirement,
  limits: MaterialBindingBudget | undefined, reserved: MaterialBindingBudget,
  material: MaterialBindingBudget): VariantAdmission {
  const caps = shaderCapabilities(backend, enabledFeatures);
  if (caps.backend === 'unknown') return { status: 'unsupported', reason: 'Actual backend unavailable' };
  if (!supportsShader(caps, requirement)) {
    return { status: 'unsupported', reason: 'Required shader features unavailable' };
  }
  const decision = checkMaterialBindings(backend, limits, reserved, material);
  if (decision.status !== 'within-budget') return { status: decision.status, reason: decision.reason };
  return { status: 'admitted', backend: caps.backend,
    evidenceKey: JSON.stringify([caps.backend, variant.key]) };
}
