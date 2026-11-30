import { markRaw, reactive } from 'vue';
import { type AttackDomain, latestEnterpriseVersion, parseAttackBundle } from '~/utils/attack';

const attack = reactive({
  status: 'idle' as 'idle' | 'loading' | 'ready' | 'error',
  domain: null as AttackDomain | null,
});

let pending: Promise<AttackDomain> | null = null;

/**
 * ATT&CK data never changes after loading. Marking every list and object raw keeps Vue from
 * wrapping thousands of techniques in reactive proxies when they pass through reactive state.
 */
function freeze(domain: AttackDomain): AttackDomain {
  for (const list of [domain.tactics, domain.techniques, domain.subtechniques, domain.mitigations, domain.catalog]) {
    markRaw(list);
    for (const item of list) markRaw(item);
  }
  return markRaw(domain);
}

/** API responses are wrapped as {"data": ...}. */
const unwrap = (body: any) => (body && typeof body === 'object' && 'data' in body ? body.data : body);

async function fetchJson(url: string): Promise<any> {
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return response.json();
}

/**
 * Loads the newest MITRE ATT&CK Enterprise release through the API, once.
 * The parsed data is immutable, so it is kept out of Vue's deep reactivity.
 */
export function useAttack() {
  const apiBase = useRuntimeConfig().public.apiBase as string;

  function load(): Promise<AttackDomain> {
    if (attack.domain) return Promise.resolve(attack.domain);
    if (pending) return pending;
    attack.status = 'loading';
    pending = (async () => {
      try {
        const index = unwrap(await fetchJson(`${apiBase}/attack/index`));
        const version = latestEnterpriseVersion(index);
        if (!version) throw new Error('Enterprise ATT&CK is not in the collection index');
        const bundle = await fetchJson(`${apiBase}/attack/bundles/enterprise-attack/${version}`);
        const domain = freeze(parseAttackBundle(bundle, version));
        attack.domain = domain;
        attack.status = 'ready';
        return domain;
      } catch (error) {
        attack.status = 'error';
        throw error;
      } finally {
        pending = null;
      }
    })();
    return pending;
  }

  return { attack, load };
}
