import { markRaw, reactive } from 'vue';
import { type D3fendIndex, type D3fendRelation, d3fendRelationsFor, parseD3fend } from '~/utils/d3fend-data';

/** Copy shipped with the app, used when the API is not reachable (built from the last sync). */
const BUNDLED_MAPPING_URL = '/d3fend/attack-d3fend.json';

const d3fend = reactive({
  status: 'idle' as 'idle' | 'loading' | 'ready' | 'error',
  index: null as D3fendIndex | null,
  loadedFrom: null as 'api' | 'bundled' | null,
});

async function fetchMapping(url: string): Promise<D3fendIndex> {
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return parseD3fend(await response.json());
}

/**
 * ATT&CK ↔ D3FEND reference data, loaded once on first use.
 * The live mapping comes from the API (synced from d3fend.mitre.org); if that fails,
 * the bundled copy keeps planning usable offline.
 */
export function useD3fend() {
  const apiBase = useRuntimeConfig().public.apiBase as string;

  async function load(): Promise<void> {
    if (d3fend.status === 'loading' || d3fend.status === 'ready') return;
    d3fend.status = 'loading';
    try {
      d3fend.index = markRaw(await fetchMapping(`${apiBase}/d3fend/mapping`));
      d3fend.loadedFrom = 'api';
      d3fend.status = 'ready';
    } catch {
      console.warn('D3FEND mapping API unavailable, using the bundled mapping');
      try {
        d3fend.index = markRaw(await fetchMapping(BUNDLED_MAPPING_URL));
        d3fend.loadedFrom = 'bundled';
        d3fend.status = 'ready';
      } catch {
        d3fend.status = 'error';
      }
    }
  }

  /** Human-readable data source, e.g. "MITRE D3FEND 1.6.0 (live API)". Empty until loaded. */
  function sourceLabel(): string {
    if (d3fend.status !== 'ready' || !d3fend.index) return '';
    const version = d3fend.index.version ? ' ' + d3fend.index.version : '';
    return d3fend.loadedFrom === 'api' ? `MITRE D3FEND${version} (live API)` : `MITRE D3FEND${version} (bundled offline copy)`;
  }

  function relationsFor(attackID: string): D3fendRelation[] {
    return d3fendRelationsFor(d3fend.index, attackID);
  }

  return { d3fend, load, sourceLabel, relationsFor };
}
