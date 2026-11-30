/**
 * MITRE ATT&CK Enterprise data model, parsed from the STIX bundle served by the API.
 * Parsing follows the rules of the ATT&CK Navigator this app replaces:
 * - the ATT&CK ID is the first external reference's external_id;
 * - tactics come from kill_chain_phases, ordered by the matrix's tactic_refs;
 * - sub-techniques are linked through `subtechnique-of`; revoked/deprecated ones are hidden;
 * - mitigations are linked through `mitigates`.
 */

export interface Tactic {
  id: string;
  attackID: string;
  name: string;
  /** Phase name used by techniques' kill_chain_phases, e.g. "initial-access". */
  shortname: string;
}

export interface Technique {
  id: string;
  attackID: string;
  name: string;
  description: string;
  /** Tactic shortnames this technique appears under. */
  tactics: string[];
  platforms: string[];
  revoked: boolean;
  deprecated: boolean;
  parent: Technique | null;
  subtechniques: Technique[];
}

export interface Mitigation {
  id: string;
  attackID: string;
  name: string;
  description: string;
  revoked: boolean;
  deprecated: boolean;
  /** STIX ids of the techniques this mitigation mitigates. */
  mitigates: string[];
}

export interface AttackDomain {
  identifier: 'enterprise-attack';
  /** Major version shown to users, e.g. "20". */
  version: string;
  /** Full version from the collection index, e.g. "20.1". */
  versionFull: string;
  tactics: Tactic[];
  techniques: Technique[];
  subtechniques: Technique[];
  mitigations: Mitigation[];
  /** Techniques and sub-techniques that are neither revoked nor deprecated. */
  catalog: Technique[];
}

interface StixObject {
  id: string;
  type: string;
  [key: string]: any;
}

const attackIdOf = (sdo: StixObject): string => sdo.external_references?.[0]?.external_id ?? '';

/** Selection ids are "<ATT&CK ID>^<tactic shortname>", the format saved in plans. */
export function techniqueTacticIds(t: Technique): string[] {
  if (t.revoked || t.deprecated) return [];
  return t.tactics.map((shortname) => `${t.attackID}^${shortname}`);
}

export function parseAttackBundle(bundle: { objects?: StixObject[] }, versionFull: string): AttackDomain {
  const seen = new Set<string>();
  const matrices: StixObject[] = [];
  const tacticSDOs = new Map<string, StixObject>();
  const techniqueSDOs = new Map<string, StixObject>();
  const parentSDOs: StixObject[] = [];
  const mitigationSDOs: StixObject[] = [];
  const subtechniquesOf = new Map<string, string[]>();
  const mitigates = new Map<string, string[]>();
  const add = (map: Map<string, string[]>, key: string, value: string) => {
    const list = map.get(key);
    if (list) list.push(value);
    else map.set(key, [value]);
  };

  for (const sdo of bundle.objects ?? []) {
    if (!sdo || typeof sdo.id !== 'string') continue;
    if (sdo.type !== 'x-mitre-matrix') {
      if (seen.has(sdo.id)) continue;
      seen.add(sdo.id);
    }
    switch (sdo.type) {
      case 'attack-pattern':
        techniqueSDOs.set(sdo.id, sdo);
        if (!sdo.x_mitre_is_subtechnique) parentSDOs.push(sdo);
        break;
      case 'x-mitre-tactic':
        tacticSDOs.set(sdo.id, sdo);
        break;
      case 'x-mitre-matrix':
        matrices.push(sdo);
        break;
      case 'course-of-action':
        mitigationSDOs.push(sdo);
        break;
      case 'relationship':
        if (sdo.relationship_type === 'subtechnique-of') add(subtechniquesOf, sdo.target_ref, sdo.source_ref);
        else if (sdo.relationship_type === 'mitigates') add(mitigates, sdo.source_ref, sdo.target_ref);
        break;
    }
  }

  const toTechnique = (sdo: StixObject): Technique => ({
    id: sdo.id,
    attackID: attackIdOf(sdo),
    name: sdo.name ?? '',
    description: sdo.description ?? '',
    tactics: Array.isArray(sdo.kill_chain_phases) ? sdo.kill_chain_phases.map((p: any) => p.phase_name) : [],
    platforms: Array.isArray(sdo.x_mitre_platforms) ? sdo.x_mitre_platforms.map((p: string) => p.trim()) : [],
    revoked: !!sdo.revoked,
    deprecated: !!sdo.x_mitre_deprecated,
    parent: null,
    subtechniques: [],
  });

  const techniques: Technique[] = [];
  const subtechniques: Technique[] = [];
  for (const parentSDO of parentSDOs) {
    const parent = toTechnique(parentSDO);
    for (const subId of subtechniquesOf.get(parentSDO.id) ?? []) {
      const subSDO = techniqueSDOs.get(subId);
      if (!subSDO) continue; // relationship to a missing object: not honoured
      const sub = toTechnique(subSDO);
      subtechniques.push(sub);
      if (!sub.revoked && !sub.deprecated) {
        sub.parent = parent;
        parent.subtechniques.push(sub);
      }
    }
    techniques.push(parent);
  }

  const matrix = matrices.find((m) => !m.x_mitre_deprecated);
  const tactics: Tactic[] = (matrix?.tactic_refs ?? [])
    .map((ref: string) => tacticSDOs.get(ref))
    .filter((sdo: StixObject | undefined): sdo is StixObject => !!sdo)
    .map((sdo: StixObject) => ({ id: sdo.id, attackID: attackIdOf(sdo), name: sdo.name ?? '', shortname: sdo.x_mitre_shortname ?? '' }));

  const mitigations: Mitigation[] = mitigationSDOs.map((sdo) => ({
    id: sdo.id,
    attackID: attackIdOf(sdo),
    name: sdo.name ?? '',
    description: sdo.description ?? '',
    revoked: !!sdo.revoked,
    deprecated: !!sdo.x_mitre_deprecated,
    mitigates: mitigates.get(sdo.id) ?? [],
  }));

  const unique = new Map<string, Technique>();
  for (const t of [...techniques, ...subtechniques]) unique.set(t.id, t);
  const catalog = [...unique.values()].filter((t) => !t.revoked && !t.deprecated);

  return {
    identifier: 'enterprise-attack',
    version: versionFull.split('.')[0] ?? versionFull,
    versionFull,
    tactics,
    techniques,
    subtechniques,
    mitigations,
    catalog,
  };
}

/** Picks the newest Enterprise version from the ATT&CK collection index. */
export function latestEnterpriseVersion(index: any): string | null {
  const collection = (index?.collections ?? []).find((c: any) => c?.name === 'Enterprise ATT&CK');
  const versions: string[] = (collection?.versions ?? []).map((v: any) => v?.version).filter((v: unknown) => typeof v === 'string');
  const parts = (v: string) => v.split('.').map(Number);
  versions.sort((a, b) => {
    const [pa, pb] = [parts(a), parts(b)];
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const d = (pb[i] ?? 0) - (pa[i] ?? 0);
      if (d) return d;
    }
    return 0;
  });
  return versions[0] ?? null;
}
