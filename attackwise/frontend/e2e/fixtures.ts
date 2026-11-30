import type { Page, Route } from '@playwright/test';

const ref = (id: string) => [{ source_name: 'mitre-attack', external_id: id }];

/** A tiny, deterministic Enterprise bundle: two tactics, a technique with a sub-technique, two mitigations. */
export const bundle = {
  type: 'bundle',
  id: 'bundle--e2e',
  objects: [
    { type: 'x-mitre-matrix', id: 'x-mitre-matrix--1', name: 'Enterprise ATT&CK', external_references: ref('enterprise-attack'), tactic_refs: ['x-mitre-tactic--ia', 'x-mitre-tactic--ex'] },
    { type: 'x-mitre-tactic', id: 'x-mitre-tactic--ia', name: 'Initial Access', x_mitre_shortname: 'initial-access', external_references: ref('TA0001') },
    { type: 'x-mitre-tactic', id: 'x-mitre-tactic--ex', name: 'Execution', x_mitre_shortname: 'execution', external_references: ref('TA0002') },
    { type: 'attack-pattern', id: 'attack-pattern--phish', name: 'Phishing', description: 'Adversaries may send phishing messages.', external_references: ref('T1566'), kill_chain_phases: [{ kill_chain_name: 'mitre-attack', phase_name: 'initial-access' }], x_mitre_platforms: ['Windows', 'macOS', 'Linux'] },
    { type: 'attack-pattern', id: 'attack-pattern--spear', name: 'Spearphishing Attachment', external_references: ref('T1566.001'), x_mitre_is_subtechnique: true, kill_chain_phases: [{ kill_chain_name: 'mitre-attack', phase_name: 'initial-access' }], x_mitre_platforms: ['Windows'] },
    { type: 'attack-pattern', id: 'attack-pattern--cmd', name: 'Command and Scripting Interpreter', external_references: ref('T1059'), kill_chain_phases: [{ kill_chain_name: 'mitre-attack', phase_name: 'execution' }], x_mitre_platforms: ['Windows'] },
    { type: 'attack-pattern', id: 'attack-pattern--old', name: 'Deprecated Technique', x_mitre_deprecated: true, external_references: ref('T1999'), kill_chain_phases: [{ kill_chain_name: 'mitre-attack', phase_name: 'execution' }] },
    { type: 'relationship', id: 'relationship--sub', relationship_type: 'subtechnique-of', source_ref: 'attack-pattern--spear', target_ref: 'attack-pattern--phish' },
    { type: 'course-of-action', id: 'course-of-action--training', name: 'User Training', description: 'Train users to spot phishing.', external_references: ref('M1017') },
    { type: 'course-of-action', id: 'course-of-action--exec', name: 'Execution Prevention', description: 'Block execution.', external_references: ref('M1038') },
    { type: 'relationship', id: 'relationship--m1', relationship_type: 'mitigates', source_ref: 'course-of-action--training', target_ref: 'attack-pattern--phish' },
    { type: 'relationship', id: 'relationship--m2', relationship_type: 'mitigates', source_ref: 'course-of-action--exec', target_ref: 'attack-pattern--cmd' },
  ],
};

export const index = {
  name: 'MITRE ATT&CK',
  collections: [
    { name: 'Enterprise ATT&CK', versions: [{ version: '19.0', url: 'x' }, { version: '20.1', url: 'x' }] },
    { name: 'Mobile ATT&CK', versions: [{ version: '18.0', url: 'x' }] },
  ],
};

/** Minimal attackwise-d3fend-v1 mapping as served by /api/v1/d3fend/mapping. */
export const d3fend = {
  format: 'attackwise-d3fend-v1',
  source: { note: 'D3FEND inferred mappings.', d3fendVersion: '9.9.9' },
  defenses: {
    NetworkTrafficFiltering: { name: 'Network Traffic Filtering', tactic: 'Isolate', query: 'Network Isolation', description: 'Restricting network traffic originating from any location.' },
  },
  mappings: {
    T1566: [{ d: 'NetworkTrafficFiltering', t: 'D3FEND inferred mapping', e: [['filters', 'produces', 'Inbound Internet Mail Traffic', ['Initial Access']]] }],
  },
};

export interface MockOptions {
  d3fendStatus?: number;
}

/** Serves the API from fixtures. Fonts and other same-origin files load normally. */
export async function mockApi(page: Page, options: MockOptions = {}) {
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  await page.route('**/api/v1/attack/index', (r) => json(r, { data: index }));
  await page.route('**/api/v1/attack/bundles/enterprise-attack/20.1', (r) => json(r, bundle));
  await page.route('**/api/v1/d3fend/mapping', (r) =>
    options.d3fendStatus ? json(r, { error: { code: 'd3fend_not_synced', message: 'not synced' } }, options.d3fendStatus) : json(r, d3fend),
  );
}

/** Creates a plan from the home page and waits for the matrix. */
export async function createPlan(page: Page, name = 'E2E Plan') {
  await page.goto('/');
  await page.fill('#plan-name', name);
  await page.locator('.wise-create button[type=submit]').click();
  await page.locator('.technique-card', { hasText: 'T1566' }).waitFor();
}

/** Types a score into the open score drawer and saves it. */
export async function saveScore(page: Page, value: number) {
  await page.fill('#scenario-score', String(value));
  await page.locator('.score-drawer button[type=submit]').click();
}
