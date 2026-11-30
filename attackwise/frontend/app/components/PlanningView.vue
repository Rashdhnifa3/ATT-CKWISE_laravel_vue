<script setup lang="ts">
import type { AttackDomain } from '~/utils/attack';
import type { Plan } from '~/utils/plan-file';
import { createPlanner, PlannerKey } from '~/composables/usePlanner';

const props = defineProps<{ plan: Plan; domain: AttackDomain }>();
const ui = useUi();
// One planner per plan: app.vue keys this component by plan id, so switching plans starts fresh.
const p = createPlanner(props.plan, props.domain);
provide(PlannerKey, p);
</script>

<template>
  <div class="wise-planning">
    <section class="planner" :class="{ 'color-blind': p.colorBlind }">
      <AttackStep v-if="plan.view === 'attack'" />

      <section v-if="plan.view === 'final' && !p.attacks.length" class="empty-state">
        <AwIcon name="chart" />
        <h1>{{ ui.tr('Nothing to report yet', 'لا توجد بيانات للتقرير بعد') }}</h1>
        <button class="primary" @click="p.switchView('attack')">{{ ui.tr('Open Attack Matrix', 'افتح مصفوفة الهجمات') }}</button>
      </section>

      <DefenseStep v-if="plan.view === 'defensive'" />
      <ReportStep v-if="plan.view === 'final' && p.attacks.length" />
      <ScoreDrawer v-if="p.editor" />

      <div v-if="plan.view === 'attack'" class="floating-bottom">
        <div class="glass">
          <div>
            <strong>{{ p.attacks.length }}</strong>
            <small>{{ ui.tr('techniques selected', 'تقنيات محددة') }}</small>
          </div>
          <span class="draft-status" role="status">{{ p.storageMessage }}</span>
          <div class="bottom-actions">
            <button v-if="p.attacks.length" @click="p.clear()"><AwIcon name="close" />{{ ui.tr('Clear', 'مسح') }}</button>
            <button class="primary" :disabled="!p.attacks.length" @click="p.switchView('defensive')">
              <AwIcon name="shield" />{{ ui.tr('Build Defense Plan', 'انتقل لخطة الدفاع') }}<AwIcon name="arrow" />
            </button>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
