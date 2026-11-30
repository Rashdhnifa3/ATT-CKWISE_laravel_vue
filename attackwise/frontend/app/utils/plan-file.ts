/**
 * Plan files. A plan is saved as an ATT&CK Navigator layer with an `attackwise` extension,
 * so files from the previous (Angular) version open here, and exported files open in
 * the official MITRE ATT&CK Navigator (which ignores the extension).
 */
import { PlanningState, restorePlanning } from './planning-state';

export type PlanView = 'attack' | 'defensive' | 'final';

export interface Plan {
  /** Stable id used by browser autosave. */
  id: string;
  name: string;
  description: string;
  view: PlanView;
  /** Selected techniques as "<ATT&CK ID>^<tactic shortname>". */
  selected: Set<string>;
  state: PlanningState;
  /** ATT&CK major version recorded in the file, if any. */
  attackVersion: string;
}

/** Layer format and Navigator version written to exported files (the last ones the Angular app wrote). */
const LAYER_VERSION = '4.5';
const NAVIGATOR_VERSION = '5.3.2';

export function newPlanId(): string {
  return 'plan-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

export function newPlan(name: string): Plan {
  return { id: newPlanId(), name, description: '', view: 'attack', selected: new Set(), state: new PlanningState(), attackVersion: '' };
}

export function serializePlan(plan: Plan, attackVersion: string): string {
  const layer = {
    name: plan.name,
    versions: { attack: attackVersion, navigator: NAVIGATOR_VERSION, layer: LAYER_VERSION },
    domain: 'enterprise-attack',
    description: plan.description,
    techniques: [],
    // Optional frontend extension; standard Navigator layer fields stay valid.
    attackwise: {
      planId: plan.id,
      view: plan.view,
      selectedTechniques: [...plan.selected],
      planning: plan.state,
    },
  };
  return JSON.stringify(layer, null, '\t');
}

export class PlanFileError extends Error {}

/**
 * Reads one layer object into a plan.
 * @throws PlanFileError for non-Enterprise layers or values that are not a layer.
 */
export function parsePlan(obj: any): Plan {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new PlanFileError('not-a-layer');
  if (obj.domain && obj.domain !== 'enterprise-attack' && obj.domain !== 'mitre-enterprise') throw new PlanFileError('not-enterprise');

  const ext = obj.attackwise && typeof obj.attackwise === 'object' ? obj.attackwise : {};
  const versionMatch = typeof obj.versions?.attack === 'string' ? obj.versions.attack.match(/\d+/) : null;
  return {
    id: typeof ext.planId === 'string' && ext.planId ? ext.planId : newPlanId(),
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 100) : 'Plan',
    description: typeof obj.description === 'string' ? obj.description : '',
    view: ['attack', 'defensive', 'final'].includes(ext.view) ? ext.view : 'attack',
    selected: new Set(Array.isArray(ext.selectedTechniques) ? ext.selectedTechniques.filter((id: unknown) => typeof id === 'string') : []),
    state: restorePlanning(ext.planning),
    attackVersion: versionMatch ? versionMatch[0] : '',
  };
}

/** A file may hold one layer or an array of layers (Navigator's "export all"). */
export function parsePlanFile(text: string): Plan[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new PlanFileError('invalid-json');
  }
  const layers = Array.isArray(data) ? data : [data];
  if (!layers.length) throw new PlanFileError('not-a-layer');
  return layers.map(parsePlan);
}
