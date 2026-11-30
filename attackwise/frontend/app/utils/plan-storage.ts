/**
 * Autosaves plans in this browser. Uses the same keys as the previous (Angular) version,
 * so plans saved there appear here when both are served from the same origin.
 */
import { newPlanId, type Plan, serializePlan } from './plan-file';

export interface SavedPlan {
  id: string;
  name: string;
  updated: number;
  /** The plan file (Navigator layer JSON with the `attackwise` extension). */
  data: string;
}

const KEY = 'attackwise-plans';
const LEGACY_KEY = 'attackwise-draft';

function write(plans: SavedPlan[]) {
  localStorage.setItem(KEY, JSON.stringify(plans));
}

export function listPlans(): SavedPlan[] {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(value)
      ? value.filter((p) => typeof p?.id === 'string' && typeof p.data === 'string').sort((a, b) => b.updated - a.updated)
      : [];
  } catch {
    return [];
  }
}

/** Returns false when browser storage is unavailable or full. */
export function savePlan(plan: Plan, attackVersion: string): boolean {
  try {
    const saved: SavedPlan = { id: plan.id, name: plan.name, updated: Date.now(), data: serializePlan(plan, attackVersion) };
    write([saved, ...listPlans().filter((p) => p.id !== plan.id)]);
    return true;
  } catch {
    return false;
  }
}

export function removePlan(id: string): void {
  try {
    write(listPlans().filter((p) => p.id !== id));
  } catch {
    /* Nothing to remove when storage is unavailable. */
  }
}

/** Moves a single-draft save from early versions into the plan list. */
export function migrateLegacyDraft(): void {
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    if (!raw) return;
    const obj = JSON.parse(raw);
    const id = obj?.attackwise?.planId || newPlanId();
    if (obj.attackwise) obj.attackwise.planId = id;
    if (!listPlans().some((p) => p.id === id)) {
      write([{ id, name: obj?.name || 'Plan', updated: Date.now(), data: JSON.stringify(obj) }, ...listPlans()]);
    }
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    /* Ignore unreadable legacy drafts. */
  }
}
