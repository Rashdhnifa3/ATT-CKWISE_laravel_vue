/**
 * Planning logic for one plan: attack selection, defense choices, scores, risk and report.
 * Ported from the Angular PlanningComponent; behaviour and wording are unchanged.
 */
import { computed, type InjectionKey, nextTick, reactive, toRefs } from 'vue';
import { type AttackDomain, type Technique, techniqueTacticIds } from '~/utils/attack';
import { type D3fendEvidence, isD3fendId } from '~/utils/d3fend-data';
import type { Plan, PlanView } from '~/utils/plan-file';
import { scoreStyle, validScore } from '~/utils/planning-state';
import { calculateRisk } from '~/utils/risk-calculation';

export type DefenseSource = 'attack' | 'd3fend' | 'custom';

export interface DefenseMapping {
  attack: Technique;
  source: string;
  mappingType?: string;
  evidence?: D3fendEvidence[];
}

export interface Defense {
  id: string;
  name: string;
  description: string;
  attackID: string;
  source: DefenseSource;
  /** D3FEND tactic, only for D3FEND defenses and only when present in the data. */
  d3fendTactic?: string;
  mappings: DefenseMapping[];
}

export interface ScoreEditor {
  id: string;
  name: string;
  defense: boolean;
}

const USER_DEFINED = 'User-defined mapping · Not an official ATT&CK relationship';

function readColorBlind(): boolean {
  try {
    return localStorage.getItem('attackwise-color-blind') === 'true';
  } catch {
    return false;
  }
}

export function createPlanner(plan: Plan, domain: AttackDomain) {
  const ui = useUi();
  const ws = useWorkspace();
  const d3 = useD3fend();
  void d3.load();

  const S = () => plan.state;

  const local = reactive({
    tacticFilter: '',
    columnLimits: {} as Record<string, number>,
    expanded: new Set<string>(),
    chartHover: null as number | null,
    colorBlind: readColorBlind(),
    storageMessage: '',
    exportMessage: '',
    editor: null as ScoreEditor | null,
    draft: null as number | null,
    customName: '',
    customDescription: '',
    customAttacks: [] as string[],
    customScore: null as number | null,
    customEditing: '',
    showCustom: false,
    customError: '',
    deleteCandidate: '',
    researchAttack: '',
    defenseFilter: 'All',
    defenseSearch: '',
  });

  /* ---------------------------------------------------------------- catalog */

  const tactics = domain.tactics;
  const tacticCounts = new Map(tactics.map((t) => [t.shortname, domain.catalog.filter((x) => !x.parent && x.tactics.includes(t.shortname)).length]));
  const mitigatedBy = new Map(domain.mitigations.map((m) => [m.id, new Set(m.mitigates)]));

  const selected = (t: Technique) => techniqueTacticIds(t).some((id) => plan.selected.has(id));
  const attacks = computed(() => domain.catalog.filter(selected));

  const columns = computed(() => {
    const q = ui.search.trim().toLowerCase();
    const result = new Map<string, Technique[]>();
    for (const tactic of tactics) {
      result.set(
        tactic.shortname,
        domain.catalog.filter(
          (t) =>
            !t.parent &&
            t.tactics.includes(tactic.shortname) &&
            (!q || [t, ...t.subtechniques].some((x) => (x.attackID + ' ' + x.name + ' ' + ui.name(x)).toLowerCase().includes(q))),
        ),
      );
    }
    return result;
  });
  const columnTechniques = (shortname: string) => columns.value.get(shortname) ?? [];
  const columnVisible = (shortname: string) => columnTechniques(shortname).slice(0, local.columnLimits[shortname] || 20);
  const showMore = (shortname: string) => (local.columnLimits[shortname] = (local.columnLimits[shortname] || 20) + 20);
  const displayedTactics = computed(() => (local.tacticFilter ? tactics.filter((t) => t.shortname === local.tacticFilter) : tactics));
  const tacticCount = (shortname: string) => tacticCounts.get(shortname) ?? 0;
  const selectedInTactic = (shortname: string) => attacks.value.filter((t) => t.tactics.includes(shortname)).length;
  const scoreLevel = (t: Technique) => (selected(t) ? scoreStyle(S().attackScores[t.attackID]).level : 'missing');
  const toggleExpanded = (id: string) => (local.expanded.has(id) ? local.expanded.delete(id) : local.expanded.add(id));
  const tacticNames = (t: Technique) =>
    t.tactics
      .map((name) => {
        const tactic = tactics.find((x) => x.shortname === name);
        return tactic ? ui.name(tactic) : name;
      })
      .join(' · ');

  /* --------------------------------------------------------------- defenses */

  /**
   * Every D3FEND technique, mapped to the selected attacks by exact ATT&CK ID (no parent →
   * sub-technique inheritance), plus any D3FEND defense referenced by the plan so saved choices never vanish.
   */
  function d3fendDefenses(selectedAttacks: Technique[]): Defense[] {
    const byId = new Map<string, Defense>();
    const index = d3.d3fend.index;
    const entry = (id: string) => {
      let d = byId.get(id);
      if (!d) {
        const info = index?.defenses.get(id);
        d = { id, name: info?.name || id.slice(4), description: info?.description || '', attackID: id, source: 'd3fend', d3fendTactic: info?.tactic || '', mappings: [] };
        byId.set(id, d);
      }
      return d;
    };
    for (const id of index?.defenses.keys() || []) entry(id);
    for (const attack of selectedAttacks)
      for (const rel of d3.relationsFor(attack.attackID))
        entry(rel.defense.id).mappings.push({ attack, source: 'MITRE D3FEND · ' + (rel.type || 'Mapping type not specified'), mappingType: rel.type, evidence: rel.evidence });
    const s = S();
    const referenced = [
      ...s.selectedDefenses,
      ...s.standaloneDefenses,
      ...Object.keys(s.defenseScores),
      ...Object.keys(s.manualDefenseMappings),
      ...Object.values(s.defenseSelections).flatMap(Object.keys),
      ...Object.values(s.ratings).flatMap(Object.keys),
    ];
    for (const id of referenced) if (isD3fendId(id)) entry(id);
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  const defenses = computed<Defense[]>(() => {
    const selectedAttacks = attacks.value;
    const official: Defense[] = domain.mitigations
      .filter((m) => !m.revoked && !m.deprecated)
      .map((m) => {
        const related = mitigatedBy.get(m.id) ?? new Set<string>();
        return {
          id: m.id,
          name: m.name,
          description: m.description,
          attackID: m.attackID,
          source: 'attack',
          mappings: selectedAttacks.flatMap((attack) => {
            const mappings: DefenseMapping[] = [];
            if (related.has(attack.id)) mappings.push({ attack, source: 'MITRE ATT&CK · Direct mapping' });
            if (attack.parent && related.has(attack.parent.id)) mappings.push({ attack, source: `MITRE ATT&CK · Parent mapping (${attack.parent.attackID})` });
            return mappings;
          }),
        };
      });
    const custom: Defense[] = S().customDefenses.map((m) => ({
      id: m.id,
      name: m.name,
      description: m.description,
      attackID: 'Custom',
      source: 'custom',
      mappings: selectedAttacks.filter((a) => m.attackIDs.includes(a.attackID)).map((attack) => ({ attack, source: USER_DEFINED })),
    }));
    const manual = S().manualDefenseMappings;
    return [...official, ...d3fendDefenses(selectedAttacks), ...custom].map((m) => ({
      ...m,
      mappings: [
        ...m.mappings,
        ...selectedAttacks
          .filter((t) => (manual[m.id] || []).includes(t.attackID) && !m.mappings.some((r) => r.attack.id === t.id))
          .map((attack) => ({ attack, source: USER_DEFINED })),
      ],
    }));
  });

  const mappedByAttack = computed(() => {
    const map = new Map<string, Defense[]>();
    for (const m of defenses.value)
      for (const r of m.mappings) {
        const list = map.get(r.attack.id) ?? [];
        if (!list.includes(m)) list.push(m);
        map.set(r.attack.id, list);
      }
    return map;
  });
  const mappedDefenses = (t: Technique) => mappedByAttack.value.get(t.id) ?? [];

  function isDefenseChosen(t: Technique, m: Defense): boolean {
    const explicit = S().defenseSelections[t.attackID]?.[m.id];
    if (typeof explicit === 'boolean') return explicit;
    const rating = S().ratings[t.attackID]?.[m.id];
    return rating ? rating !== 'none' : S().selectedDefenses.includes(m.id);
  }
  const selectedMappedDefenses = (t: Technique) => mappedDefenses(t).filter((m) => isDefenseChosen(t, m));
  const defenseContext = computed(() => (local.researchAttack ? attacks.value.find((t) => t.attackID === local.researchAttack) ?? null : null));
  const defenseTargets = (m: Defense) =>
    m.mappings.map((r) => r.attack).filter((t, i, list) => list.findIndex((x) => x.id === t.id) === i && (!local.researchAttack || t.attackID === local.researchAttack));

  function chosenForContext(m: Defense): boolean {
    const targets = defenseTargets(m);
    if (local.researchAttack) return targets.some((t) => isDefenseChosen(t, m));
    return S().standaloneDefenses.includes(m.id) || targets.some((t) => isDefenseChosen(t, m));
  }

  function chooseDefense(m: Defense) {
    const isSelected = !chosenForContext(m);
    for (const t of defenseTargets(m)) S().defenseSelections[t.attackID] = { ...S().defenseSelections[t.attackID], [m.id]: isSelected };
    if (!local.researchAttack) {
      S().standaloneDefenses = S().standaloneDefenses.filter((id) => id !== m.id);
      if (isSelected) S().standaloneDefenses.push(m.id);
    }
    if (isSelected) edit(m.id, m.name, true);
    else if (local.editor?.id === m.id) local.editor = null;
    changed();
  }

  const editingDefense = computed(() => (local.editor?.defense ? defenses.value.find((m) => m.id === local.editor!.id) ?? null : null));
  const hasManualMapping = (m: Defense, t: Technique) => (S().manualDefenseMappings[m.id] || []).includes(t.attackID);
  const officialMapping = (m: Defense, t: Technique) => m.mappings.some((r) => r.attack.id === t.id && !r.source.startsWith('User-defined'));

  function linkDefense(m: Defense, t: Technique, checked: boolean) {
    const targets = (S().manualDefenseMappings[m.id] || []).filter((id) => id !== t.attackID);
    if (checked) targets.push(t.attackID);
    S().manualDefenseMappings[m.id] = targets;
    S().defenseSelections[t.attackID] = { ...S().defenseSelections[t.attackID], [m.id]: checked };
    changed();
  }

  const sourceLabel = (m: Defense) => (m.source === 'd3fend' ? 'MITRE D3FEND' : m.source === 'custom' ? ui.tr('Custom', 'مخصص') : 'MITRE ATT&CK');

  const defenseCatalog = computed(() => {
    const q = local.defenseSearch.trim().toLowerCase();
    const f = local.defenseFilter;
    return defenses.value.filter(
      (m) =>
        (!local.researchAttack || m.mappings.some((r) => r.attack.attackID === local.researchAttack)) &&
        (!q || (m.attackID + ' ' + m.name + ' ' + ui.name(m) + ' ' + sourceLabel(m) + ' ' + (m.d3fendTactic || '')).toLowerCase().includes(q)) &&
        (f === 'All' ||
          (f === 'Selected' && chosenForContext(m)) ||
          (f === 'Official' && m.source === 'attack') ||
          (f === 'D3FEND' && m.source === 'd3fend') ||
          (f === 'Custom' && m.source === 'custom')),
    );
  });

  const evidenceText = (e: D3fendEvidence) =>
    [ui.tr('Defense ', 'الدفاع ') + (e.defenseRelation || '—'), ui.tr('attack ', 'الهجوم ') + (e.offensiveRelation || '—'), e.artifact || ui.tr('artifact not specified', 'الأداة غير محددة')].join(' · ');

  /** Shown when the selected technique has no D3FEND relation (absence of a mapping ≠ absence of a defense). */
  const d3fendNote = computed(() => {
    if (local.defenseFilter !== 'All' && local.defenseFilter !== 'D3FEND') return '';
    if (d3.d3fend.status === 'error') return ui.tr('D3FEND reference data could not be loaded.', 'تعذر تحميل بيانات D3FEND المرجعية.');
    if (d3.d3fend.status !== 'ready') return ui.tr('Loading D3FEND reference data…', 'جارٍ تحميل بيانات D3FEND المرجعية…');
    if (!local.researchAttack || d3.relationsFor(local.researchAttack).length) return '';
    return (
      ui.tr('No D3FEND mapping for ', 'لا توجد علاقة D3FEND للتقنية ') +
      local.researchAttack +
      ui.tr(' in the D3FEND data. This does not mean no effective defense exists.', ' في بيانات D3FEND. هذا لا يعني عدم وجود دفاع فعّال.')
    );
  });

  const relatedNames = (m: Defense) => [...new Set(m.mappings.map((r) => r.attack.attackID))].join(' · ');
  const selectedDefenses = () => defenses.value.filter((m) => S().selectedDefenses.includes(m.id));

  /* ------------------------------------------------------------ status/risk */

  const statusOf = (t: Technique) => (mappedDefenses(t).some((m) => isDefenseChosen(t, m)) ? 'covered' : 'gap');
  const statusText = (status: string) => (status === 'covered' ? ui.tr('Defense selected', 'دفاع مختار') : ui.tr('Gap — no defense selected', 'ثغرة — لا يوجد دفاع مختار'));
  const countStatus = (status: string) => attacks.value.filter((t) => statusOf(t) === status).length;
  const coveragePercent = (items: Technique[] = attacks.value) =>
    items.length ? Math.round((items.reduce((sum, t) => sum + (statusOf(t) === 'covered' ? 1 : 0), 0) / items.length) * 100) : 0;
  const reportTactics = () =>
    tactics
      .map((t) => {
        const items = attacks.value.filter((x) => x.tactics.includes(t.shortname));
        return { name: ui.name(t), total: items.length, pct: coveragePercent(items), covered: items.filter((x) => statusOf(x) === 'covered').length, partial: 0, gaps: items.filter((x) => statusOf(x) === 'gap').length };
      })
      .filter((t) => t.total);
  const posture = () =>
    coveragePercent() > 75 ? ui.tr('High selection coverage', 'تغطية اختيار مرتفعة') : coveragePercent() >= 40 ? ui.tr('Moderate selection coverage', 'تغطية اختيار متوسطة') : ui.tr('Defense gaps', 'فجوات دفاعية');

  const defenseScoreText = (value: unknown) =>
    validScore(value)
      ? value + '/10 · ' + (value <= 3 ? ui.tr('Weak Defense', 'دفاع ضعيف') : value <= 6 ? ui.tr('Moderate Defense', 'دفاع متوسط') : ui.tr('Strong Defense', 'دفاع قوي'))
      : ui.tr('Not Rated', 'غير مقيّم');
  const defenseLevel = (m: Defense) => (chosenForContext(m) ? scoreStyle(S().defenseScores[m.id], true).level : 'missing');
  const scoreText = (value: unknown) =>
    validScore(value)
      ? value + '/10 · ' + (value <= 3 ? ui.tr('Low Attack Risk', 'خطورة منخفضة') : value <= 6 ? ui.tr('Medium Attack Risk', 'خطورة متوسطة') : ui.tr('High Attack Risk', 'خطورة عالية'))
      : ui.tr('Not Rated', 'غير مقيّم');

  const calculation = (t: Technique) =>
    calculateRisk(
      S().attackScores[t.attackID],
      selectedMappedDefenses(t).map((m) => S().defenseScores[m.id]),
      S().riskFormula,
    );
  const residual = (t: Technique): number | null => calculation(t).risk;
  const formulaText = computed(() => (S().riskFormula === 'sum' ? 'A − sum(D)' : S().riskFormula === 'average' ? 'A − mean(D)' : 'A − max(D)'));

  const scoredTactics = computed(() =>
    tactics
      .map((t) => {
        const items = attacks.value.filter((x) => x.tactics.includes(t.shortname));
        const values = items.map((x) => calculation(x).result);
        const incomplete = values.filter((x) => x === null).length;
        return {
          name: ui.name(t),
          total: items.length,
          incomplete,
          result: incomplete || !items.length ? null : Math.round(((values as number[]).reduce((a, b) => a + b, 0) / items.length) * 100) / 100,
        };
      })
      .filter((t) => t.total),
  );
  const chartMinimum = computed(() => Math.min(-10, ...scoredTactics.value.filter((t) => t.result !== null).map((t) => Math.floor((t.result as number) / 5) * 5)));
  const chartPosition = (value: number) => ((value - chartMinimum.value) / (10 - chartMinimum.value)) * 100;
  const chartWidth = (value: number) => (Math.abs(value) / (10 - chartMinimum.value)) * 100;
  const chartTicks = computed(() => Array.from({ length: 5 }, (_, i) => Math.round((chartMinimum.value + ((10 - chartMinimum.value) * i) / 4) * 100) / 100));
  const resultTone = (value: number | null) => (value === null ? 'var(--muted-foreground)' : value <= 3 ? 'var(--success)' : value <= 6 ? 'var(--warning)' : 'var(--danger)');
  const resultLabel = (t: Technique) => {
    const value = calculation(t).result;
    return value === null
      ? ui.tr('Not Rated', 'غير مقيّم')
      : value <= 0
        ? ui.tr('Defense score meets attack', 'سكور الدفاع يغطي الهجوم')
        : value <= 3
          ? ui.tr('Low remaining risk', 'خطر متبقٍ منخفض')
          : value <= 6
            ? ui.tr('Medium remaining risk', 'خطر متبقٍ متوسط')
            : ui.tr('High remaining risk', 'خطر متبقٍ مرتفع');
  };
  const unscoredAttacks = computed(() => attacks.value.filter((t) => calculation(t).result === null).length);
  const fullyMitigated = computed(() => attacks.value.filter((t) => residual(t) === 0).length);
  const criticalGaps = computed(() => attacks.value.filter((t) => (residual(t) ?? -1) >= 7).length);
  const riskIndex = computed(() =>
    !attacks.value.length || attacks.value.some((t) => residual(t) === null)
      ? null
      : Math.round((attacks.value.reduce((sum, t) => sum + (residual(t) as number), 0) / attacks.value.length) * 10),
  );

  /* ---------------------------------------------------------------- editing */

  const editorDescription = computed(() =>
    local.editor?.defense ? defenses.value.find((m) => m.id === local.editor!.id)?.description : domain.catalog.find((t) => t.attackID === local.editor?.id)?.description,
  );
  const editorCode = computed(() => (local.editor?.defense ? defenses.value.find((m) => m.id === local.editor!.id)?.attackID : local.editor?.id));
  const plainDescription = (value = '') =>
    value
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/<[^>]*>/g, '')
      .replace(/\(Citation:[^)]*\)/g, '')
      .trim();

  function focus(selector: string) {
    void nextTick(() => (document.querySelector(selector) as HTMLElement | null)?.focus());
  }

  function edit(id: string, name: string, defense: boolean) {
    local.editor = { id, name, defense };
    local.draft = (defense ? S().defenseScores[id] : S().attackScores[id]) ?? null;
    focus('#scenario-score');
  }

  function saveScore() {
    if (!local.editor || !validScore(local.draft)) return;
    (local.editor.defense ? S().defenseScores : S().attackScores)[local.editor.id] = local.draft;
    local.editor = null;
    changed();
  }

  function clearScore() {
    if (!local.editor) return;
    delete (local.editor.defense ? S().defenseScores : S().attackScores)[local.editor.id];
    local.draft = null;
    changed();
  }

  function autosave() {
    local.storageMessage = ws.save(plan)
      ? ui.tr('Autosaved in this browser', 'تم الحفظ تلقائياً في المتصفح')
      : ui.tr('Browser storage unavailable. Download your plan to keep it.', 'التخزين غير متاح. نزّل الخطة لحفظها.');
  }

  function changed() {
    if (local.researchAttack && !attacks.value.some((t) => t.attackID === local.researchAttack)) local.researchAttack = '';
    S().finalized = false;
    autosave();
    local.exportMessage = '';
  }

  function switchView(view: PlanView) {
    plan.view = view;
    local.editor = null;
    autosave();
  }

  function toggle(t: Technique) {
    if (selected(t)) {
      for (const id of techniqueTacticIds(t)) plan.selected.delete(id);
      delete S().attackScores[t.attackID];
      if (local.editor?.id === t.attackID) local.editor = null;
      S().selectedDefenses = selectedDefenses().map((m) => m.id);
    } else {
      for (const id of techniqueTacticIds(t)) plan.selected.add(id);
      edit(t.attackID, t.name, false);
    }
    changed();
  }

  function clear() {
    plan.selected.clear();
    S().attackScores = {};
    S().selectedDefenses = [];
    S().defenseSelections = {};
    S().standaloneDefenses = [];
    S().ratings = {};
    local.editor = null;
    changed();
  }

  /* ------------------------------------------------------- custom defenses */

  function toggleCustomAttack(id: string, checked: boolean) {
    local.customAttacks = checked ? [...new Set([...local.customAttacks, id])] : local.customAttacks.filter((a) => a !== id);
  }

  function addCustom() {
    local.showCustom = true;
    local.customEditing = '';
    local.customName = '';
    local.customDescription = '';
    const active = attacks.value.find((t) => t.attackID === local.researchAttack) || attacks.value[0];
    local.customAttacks = active ? [active.attackID] : [];
    local.customScore = null;
    local.customError = '';
    focus('#custom-name');
  }

  function saveCustom() {
    const targets = local.customAttacks.filter((id) => attacks.value.some((a) => a.attackID === id));
    if (!local.customName.trim() || !targets.length) {
      local.customError = ui.tr('Enter a name and choose at least one attack.', 'أدخل اسماً واختر هجوماً واحداً على الأقل.');
      return;
    }
    const score = local.customScore as unknown;
    if (score !== null && score !== '' && !validScore(score)) {
      local.customError = ui.tr('Score must be a whole number from 0 to 10.', 'السكور رقم صحيح من 0 إلى 10.');
      return;
    }
    const id = local.customEditing || `custom-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const existing = S().customDefenses.find((m) => m.id === id);
    const value = { id, name: local.customName.trim(), description: local.customDescription.trim(), attackIDs: targets };
    for (const old of existing?.attackIDs || []) if (!targets.includes(old)) S().defenseSelections[old] = { ...S().defenseSelections[old], [id]: false };
    if (existing) Object.assign(existing, value);
    else S().customDefenses.push(value);
    if (!S().selectedDefenses.includes(id)) S().selectedDefenses.push(id);
    for (const attack of targets) S().defenseSelections[attack] = { ...S().defenseSelections[attack], [id]: true };
    if (validScore(score)) S().defenseScores[id] = score;
    else delete S().defenseScores[id];
    local.customName = local.customDescription = local.customEditing = '';
    local.customAttacks = [];
    local.customScore = null;
    local.showCustom = false;
    local.customError = '';
    changed();
  }

  function editCustom(id: string) {
    const m = S().customDefenses.find((d) => d.id === id);
    if (!m) return;
    local.showCustom = true;
    local.customError = '';
    focus('#custom-name');
    local.customEditing = id;
    local.customName = m.name;
    local.customDescription = m.description;
    local.customAttacks = [...m.attackIDs];
    local.customScore = S().defenseScores[id] ?? null;
  }

  function deleteCustom(id: string) {
    const s = S();
    s.customDefenses = s.customDefenses.filter((m) => m.id !== id);
    s.selectedDefenses = s.selectedDefenses.filter((value) => value !== id);
    delete s.defenseScores[id];
    s.standaloneDefenses = s.standaloneDefenses.filter((value) => value !== id);
    delete s.manualDefenseMappings[id];
    delete s.defenseStatus[id];
    for (const selections of Object.values(s.defenseSelections)) delete selections[id];
    for (const ratings of Object.values(s.ratings)) delete ratings[id];
    if (local.editor?.id === id) local.editor = null;
    if (local.customEditing === id) local.showCustom = false;
    local.deleteCandidate = '';
    changed();
  }

  /* ----------------------------------------------------------------- report */

  function preference() {
    try {
      localStorage.setItem('attackwise-color-blind', String(local.colorBlind));
    } catch {
      local.storageMessage = 'Preference applies this session; browser storage is unavailable.';
    }
  }

  function printReport() {
    window.print();
  }

  async function exportWord() {
    try {
      const { exportDocx } = await import('~/utils/reference-report');
      const tacticsScored = scoredTactics.value;
      const canvas = document.createElement('canvas');
      canvas.width = 1200;
      canvas.height = Math.max(260, tacticsScored.length * 54 + 60);
      const ctx = canvas.getContext('2d');
      let chart;
      if (ctx) {
        ctx.fillStyle = '#121726';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.font = '14px sans-serif';
        const zero = 350 + chartPosition(0) * 7.5;
        ctx.strokeStyle = '#64748b';
        ctx.beginPath();
        ctx.moveTo(zero, 10);
        ctx.lineTo(zero, canvas.height - 10);
        ctx.stroke();
        tacticsScored.forEach((t, i) => {
          const y = 30 + i * 54;
          ctx.fillStyle = '#e2e8f0';
          ctx.fillText(t.name, 20, y + 18);
          if (t.result !== null) {
            ctx.fillStyle = t.result <= 3 ? '#10b981' : t.result <= 6 ? '#f59e0b' : '#f43f5e';
            ctx.fillRect(350 + chartPosition(Math.min(0, t.result)) * 7.5, y, Math.max(2, chartWidth(t.result) * 7.5), 24);
          }
          ctx.fillStyle = '#e2e8f0';
          ctx.fillText(t.result === null ? 'Not Rated' : String(t.result), 1120, y + 18);
        });
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (blob) chart = { data: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height };
      }
      const notRated = ui.tr('Not Rated', 'غير مقيّم');
      await exportDocx({
        formula: formulaText.value,
        riskIndex: riskIndex.value,
        chart,
        lang: ui.lang,
        version: domain.version,
        d3fendSource: d3.sourceLabel(),
        coverage: coveragePercent(),
        posture: posture(),
        total: attacks.value.length,
        covered: countStatus('covered'),
        partial: countStatus('partial'),
        gaps: countStatus('gap'),
        tactics: reportTactics(),
        rows: attacks.value.map((t) => ({
          id: t.attackID,
          name:
            ui.name(t) +
            ' — A: ' +
            scoreText(S().attackScores[t.attackID]) +
            ' | D: ' +
            (calculation(t).defense ?? notRated) +
            ' | ' +
            formulaText.value +
            ' = ' +
            (calculation(t).result ?? notRated),
          tactic: tacticNames(t),
          status: resultLabel(t),
          defenses: selectedMappedDefenses(t)
            .map((m) => m.attackID + ' ' + ui.name(m) + ' — ' + defenseScoreText(S().defenseScores[m.id]))
            .join('; '),
        })),
        recommendations: attacks.value.filter((t) => statusOf(t) !== 'covered').map((t) => ui.tr('Review defenses for ', 'مراجعة الدفاعات للتقنية ') + t.attackID + ' ' + ui.name(t)),
      });
      local.exportMessage = ui.tr('Report downloaded', 'تم تنزيل التقرير');
    } catch {
      local.exportMessage = ui.tr('Export failed. Please try again.', 'فشل التصدير. حاول مرة أخرى.');
    }
  }

  function downloadPlan() {
    ws.downloadPlan(plan);
  }

  return reactive({
    ...toRefs(local),
    plan,
    domain,
    ui,
    tactics,
    attacks,
    displayedTactics,
    defenses,
    defenseCatalog,
    defenseContext,
    editingDefense,
    d3fendNote,
    formulaText,
    scoredTactics,
    chartTicks,
    unscoredAttacks,
    fullyMitigated,
    criticalGaps,
    riskIndex,
    editorDescription,
    editorCode,
    selected,
    columnTechniques,
    columnVisible,
    showMore,
    tacticCount,
    selectedInTactic,
    scoreLevel,
    toggleExpanded,
    tacticNames,
    isDefenseChosen,
    selectedMappedDefenses,
    chosenForContext,
    chooseDefense,
    hasManualMapping,
    officialMapping,
    linkDefense,
    sourceLabel,
    evidenceText,
    relatedNames,
    statusOf,
    statusText,
    defenseScoreText,
    defenseLevel,
    scoreText,
    calculation,
    chartPosition,
    chartWidth,
    resultTone,
    resultLabel,
    plainDescription,
    validScore,
    scoreStyle,
    edit,
    saveScore,
    clearScore,
    changed,
    switchView,
    toggle,
    clear,
    toggleCustomAttack,
    addCustom,
    saveCustom,
    editCustom,
    deleteCustom,
    preference,
    printReport,
    exportWord,
    downloadPlan,
  });
}

export type Planner = ReturnType<typeof createPlanner>;
export const PlannerKey: InjectionKey<Planner> = Symbol('planner');
