import { computed, reactive } from 'vue';
import { saveAs } from 'file-saver';
import { type Plan, type PlanView, PlanFileError, newPlan, parsePlan, parsePlanFile, serializePlan } from '~/utils/plan-file';
import { type SavedPlan, listPlans, migrateLegacyDraft, removePlan, savePlan } from '~/utils/plan-storage';

const workspace = reactive({
  /** Plans open in this session. */
  plans: [] as Plan[],
  /** Id of the plan on screen; empty shows the home page. */
  activeId: '',
  savedPlans: [] as SavedPlan[],
  busy: false,
  /** Error shown on the home page (create, resume, import). */
  error: '',
  /** One-line notice shown under the header (e.g. after importing a plan). */
  notice: '',
});

let initialised = false;

/** Open plans, saving and loading. One instance for the whole app. */
export function useWorkspace() {
  const ui = useUi();
  const { attack, load } = useAttack();

  if (!initialised && typeof window !== 'undefined') {
    initialised = true;
    migrateLegacyDraft();
    workspace.savedPlans = listPlans();
    const saveAll = () => {
      for (const plan of workspace.plans) save(plan);
    };
    window.addEventListener('pagehide', saveAll);
    document.addEventListener('visibilitychange', saveAll);
  }

  const active = computed(() => workspace.plans.find((p) => p.id === workspace.activeId) ?? null);

  const selectedCount = computed(() => new Set([...(active.value?.selected ?? [])].map((id) => id.split('^')[0])).size);

  function refreshSaved() {
    workspace.savedPlans = listPlans();
  }

  /** Saves a plan in this browser. Returns false when storage is unavailable. */
  function save(plan: Plan): boolean {
    const ok = savePlan(plan, attack.domain?.version ?? plan.attackVersion);
    refreshSaved();
    return ok;
  }

  function open(plan: Plan) {
    const existing = workspace.plans.find((p) => p.id === plan.id);
    if (existing) {
      workspace.activeId = existing.id;
      return existing;
    }
    const reactivePlan = reactive(plan) as Plan;
    workspace.plans.push(reactivePlan);
    workspace.activeId = reactivePlan.id;
    return reactivePlan;
  }

  async function ensureAttack(): Promise<boolean> {
    try {
      await load();
      return true;
    } catch {
      workspace.error = ui.tr('Unable to load ATT&CK. Check your connection and try again.', 'تعذر تحميل ATT&CK. تحقق من الاتصال وحاول مرة أخرى.');
      return false;
    }
  }

  async function createPlan(name: string): Promise<boolean> {
    if (workspace.busy) return false;
    const trimmed = name.trim();
    workspace.error = '';
    if (!trimmed || trimmed.length > 100) {
      workspace.error = ui.tr('Enter a plan name between 1 and 100 characters.', 'أدخل اسماً للخطة بين 1 و100 حرف.');
      return false;
    }
    workspace.busy = true;
    try {
      if (!(await ensureAttack())) return false;
      const plan = open(newPlan(trimmed));
      save(plan);
      return true;
    } finally {
      workspace.busy = false;
    }
  }

  /** Reopens an autosaved plan, or switches to it if it is already open. */
  async function resumePlan(saved: SavedPlan) {
    const existing = workspace.plans.find((p) => p.id === saved.id);
    if (existing) {
      workspace.activeId = existing.id;
      return;
    }
    workspace.error = '';
    workspace.busy = true;
    try {
      if (!(await ensureAttack())) return;
      const plan = parsePlan(JSON.parse(saved.data));
      plan.id = saved.id;
      open(plan);
      noteVersion(plan);
    } catch {
      workspace.error = ui.tr('This saved plan could not be opened.', 'تعذر فتح الخطة المحفوظة.');
    } finally {
      workspace.busy = false;
    }
  }

  function deleteSavedPlan(saved: SavedPlan) {
    removePlan(saved.id);
    refreshSaved();
  }

  /** Opens plans from a .json file (one layer or an array of layers). */
  async function importFile(file: File) {
    workspace.error = '';
    workspace.notice = '';
    let plans: Plan[];
    try {
      plans = parsePlanFile(await file.text());
    } catch (error) {
      workspace.error =
        error instanceof PlanFileError && error.message === 'not-enterprise'
          ? ui.tr('Only Enterprise ATT&CK plans are supported in this workspace.', 'هذه الواجهة تدعم خطط Enterprise ATT&CK فقط.')
          : ui.tr('This file is not a valid plan.', 'هذا الملف ليس خطة صالحة.');
      workspace.notice = workspace.error;
      return;
    }
    workspace.busy = true;
    try {
      if (!(await ensureAttack())) return;
      for (const plan of plans) {
        const opened = open(plan);
        save(opened);
        noteVersion(opened);
      }
    } finally {
      workspace.busy = false;
    }
  }

  /** Tells the user when a plan was made with another ATT&CK release than the one loaded. */
  function noteVersion(plan: Plan) {
    const current = attack.domain?.version;
    if (!plan.attackVersion || !current || plan.attackVersion === current) return;
    const missing = [...plan.selected].filter((id) => !attack.domain!.catalog.some((t) => id.startsWith(t.attackID + '^') && t.tactics.includes(id.split('^')[1] ?? ''))).length;
    workspace.notice =
      ui.tr(`"${plan.name}" was made with ATT&CK v${plan.attackVersion} and opened with v${current}.`, `الخطة "${plan.name}" أُنشئت على ATT&CK v${plan.attackVersion} وفُتحت على v${current}.`) +
      (missing ? ui.tr(` ${missing} selection(s) no longer exist in this release.`, ` ${missing} من الاختيارات لم تعد موجودة في هذا الإصدار.`) : '');
  }

  function downloadPlan(plan: Plan) {
    const json = serializePlan(plan, attack.domain?.version ?? plan.attackVersion);
    saveAs(new Blob([json], { type: 'application/json' }), plan.name.toLowerCase().replace(/ /g, '_') + '.json');
  }

  function setView(view: PlanView) {
    const plan = active.value;
    if (!plan) return;
    plan.view = view;
    save(plan);
  }

  function nextStep() {
    const plan = active.value;
    if (plan) setView(plan.view === 'attack' ? 'defensive' : 'final');
  }

  /** Opens the file picker of the hidden #uploader input (rendered by app.vue). */
  function openUploadPrompt() {
    (document.getElementById('uploader') as HTMLInputElement | null)?.click();
  }

  /** Shows the home page; open plans stay available in the plan picker. */
  function goHome() {
    workspace.activeId = '';
    refreshSaved();
  }

  return {
    workspace,
    active,
    selectedCount,
    save,
    createPlan,
    resumePlan,
    deleteSavedPlan,
    importFile,
    downloadPlan,
    setView,
    nextStep,
    goHome,
    openUploadPrompt,
  };
}
