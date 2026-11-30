<script setup lang="ts">
import type { SavedPlan } from '~/utils/plan-storage';

const ui = useUi();
const { workspace, createPlan, resumePlan, deleteSavedPlan, openUploadPrompt } = useWorkspace();

const planName = ref('');
const deleteCandidate = ref('');

async function submit() {
  if (await createPlan(planName.value)) planName.value = '';
}

function remove(plan: SavedPlan) {
  deleteSavedPlan(plan);
  deleteCandidate.value = '';
}

const savedPlanDate = (plan: SavedPlan) =>
  new Date(plan.updated).toLocaleString(ui.lang === 'ar' ? 'ar' : undefined, { dateStyle: 'medium', timeStyle: 'short' });
</script>

<template>
  <main class="wise-home">
    <span class="wise-eyebrow">THREAT-INFORMED PLANNING · ATT&amp;CKWISE</span>
    <h1>
      {{ ui.tr('Understand Attacks.', 'افهم الهجمات.') }}<br />
      <em>{{ ui.tr('Build Smarter Defenses.', 'ابنِ دفاعات أذكى.') }}</em>
    </h1>
    <p class="wise-tagline">{{ ui.tr('MITRE ATT&CK Enterprise threat modeling.', 'نمذجة التهديدات باستخدام MITRE ATT&CK Enterprise.') }}</p>

    <form class="wise-create" novalidate @submit.prevent="submit">
      <span class="wise-eyebrow">YOUR NEXT SCENARIO</span>
      <h2>{{ ui.tr('Create New Threat Plan', 'إنشاء خطة تهديد جديدة') }}</h2>
      <p>A clearer picture of your security posture starts here.</p>
      <label for="plan-name">{{ ui.tr('Plan Name', 'اسم الخطة') }}</label>
      <input
        id="plan-name"
        v-model="planName"
        name="planName"
        maxlength="100"
        required
        placeholder="e.g. Financial Threat Plan"
        :aria-invalid="!!workspace.error"
        aria-describedby="plan-error"
        :disabled="workspace.busy"
      />
      <p class="enterprise-only" dir="ltr">Enterprise ATT&amp;CK</p>
      <p v-if="workspace.error" id="plan-error" role="alert" class="wise-error">{{ workspace.error }}</p>
      <button class="wise-primary" type="submit" :disabled="workspace.busy">
        {{ workspace.busy ? ui.tr('Loading ATT&CK…', 'جارٍ تحميل ATT&CK…') : ui.tr('Start Threat Assessment', 'ابدأ تقييم التهديدات') }}
      </button>
      <button class="wise-import" type="button" @click="openUploadPrompt()">↑ Open existing .json plan</button>
    </form>

    <section v-if="workspace.savedPlans.length" class="wise-saved-plans" :aria-label="ui.tr('Saved plans', 'الخطط المحفوظة')">
      <span class="wise-eyebrow">{{ ui.tr('CONTINUE WHERE YOU LEFT OFF', 'أكمل من حيث توقفت') }}</span>
      <h2>{{ ui.tr('Your saved plans', 'خططك المحفوظة') }}</h2>
      <p>{{ ui.tr('Plans are saved automatically in this browser.', 'تُحفظ الخطط تلقائياً في هذا المتصفح.') }}</p>
      <ul>
        <li v-for="plan in workspace.savedPlans" :key="plan.id">
          <button class="saved-plan-open" type="button" :disabled="workspace.busy" @click="resumePlan(plan)">
            <strong>{{ plan.name }}</strong>
            <small>{{ ui.tr('Last saved', 'آخر حفظ') }} · {{ savedPlanDate(plan) }}</small>
          </button>
          <button
            v-if="deleteCandidate !== plan.id"
            class="saved-plan-delete"
            type="button"
            :aria-label="ui.tr('Delete plan', 'حذف الخطة') + ' ' + plan.name"
            @click="deleteCandidate = plan.id"
          >
            <AwIcon name="close" />
          </button>
          <span v-else class="saved-plan-confirm">
            <button type="button" class="danger" @click="remove(plan)">{{ ui.tr('Delete', 'حذف') }}</button>
            <button type="button" @click="deleteCandidate = ''">{{ ui.tr('Cancel', 'إلغاء') }}</button>
          </span>
        </li>
      </ul>
    </section>

    <div class="wise-workflow-preview">
      <article>
        <b>01</b>
        <h3>Map the adversary</h3>
        <p>Explore tactics and techniques. Define the threats that matter to your organization.</p>
      </article>
      <article>
        <b>02</b>
        <h3>Design your defense</h3>
        <p>Connect attacks to relevant mitigations and assess your implementation.</p>
      </article>
      <article>
        <b>03</b>
        <h3>Make risk visible</h3>
        <p>Identify exposure, prioritize gaps, and share an executive assessment.</p>
      </article>
    </div>
  </main>
</template>
