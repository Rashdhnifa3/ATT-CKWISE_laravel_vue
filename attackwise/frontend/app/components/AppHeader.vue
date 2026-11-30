<script setup lang="ts">
import type { PlanView } from '~/utils/plan-file';
import type { Theme } from '~/composables/useUi';

const ui = useUi();
const { active, selectedCount, setView, nextStep, goHome } = useWorkspace();
const { attack } = useAttack();

const steps: { view: PlanView; icon: string; en: string; ar: string }[] = [
  { view: 'attack', icon: 'target', en: 'Attack Plan', ar: 'حدد الهجمات' },
  { view: 'defensive', icon: 'shield', en: 'Defensive Plan', ar: 'خطة الدفاع' },
  { view: 'final', icon: 'chart', en: 'Final Plan', ar: 'التقرير النهائي' },
];

const version = computed(() => (active.value && attack.domain ? 'v' + attack.domain.version : ''));
const onTheme = (event: Event) => ui.setTheme((event.target as HTMLSelectElement).value as Theme);
</script>

<template>
  <header class="wise-header">
    <div class="reference-header">
      <a class="wise-brand" href="#" @click.prevent="goHome()">
        <span class="brand-icon"><AwIcon name="shield" /></span>
        <strong dir="ltr">ATT&amp;CKWISE</strong>
        <span class="matrix-version" dir="ltr">Enterprise Matrix {{ version }}</span>
      </a>
      <nav v-if="active" class="reference-nav" aria-label="Plan views">
        <button
          v-for="(step, i) in steps"
          :key="step.view"
          :class="{ active: active.view === step.view }"
          :aria-current="active.view === step.view ? 'step' : undefined"
          @click="setView(step.view)"
        >
          <AwIcon :name="step.icon" />
          <span class="step-index">{{ i + 1 }}</span>{{ ui.tr(step.en, step.ar) }}
        </button>
      </nav>
      <div class="reference-header-actions">
        <select class="theme-picker" :aria-label="ui.tr('Color theme', 'ألوان الواجهة')" :value="ui.theme" @change="onTheme">
          <option value="indigo">{{ ui.tr('Midnight Indigo', 'نيلي ليلي') }}</option>
          <option value="ember">{{ ui.tr('Black & Orange', 'أسود وبرتقالي') }}</option>
        </select>
        <label v-if="active?.view === 'attack'" class="header-search">
          <AwIcon name="search" />
          <input v-model="ui.search" :aria-label="ui.tr('Search techniques', 'البحث عن التقنيات')" :placeholder="ui.tr('Search T1566, phishing…', 'ابحث T1566، تصيد…')" />
        </label>
        <span v-if="active" class="selected-pill">{{ selectedCount }} {{ ui.tr('Selected', 'محدد') }}</span>
        <button aria-label="Language" @click="ui.toggle()">{{ ui.lang === 'ar' ? 'EN' : 'ع' }}</button>
        <button v-if="active && active.view !== 'final'" class="reference-primary" :disabled="!selectedCount" @click="nextStep()">
          {{ ui.tr('Next Step', 'الخطوة التالية') }}<AwIcon name="arrow" />
        </button>
      </div>
    </div>
  </header>
</template>
