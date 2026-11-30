<script setup lang="ts">
import { PlannerKey } from '~/composables/usePlanner';

const p = inject(PlannerKey)!;
const ui = useUi();
const notRated = computed(() => ui.tr('Not Rated', 'غير مقيّم'));
const gaugeTone = computed(() => p.resultTone(p.riskIndex === null ? null : p.riskIndex / 10));
const postureText = computed(() =>
  p.riskIndex === null
    ? notRated.value
    : p.riskIndex <= 30
      ? ui.tr('Low risk', 'خطر منخفض')
      : p.riskIndex <= 60
        ? ui.tr('Medium risk', 'خطر متوسط')
        : ui.tr('High risk', 'خطر مرتفع'),
);
const onFormula = () => p.changed();
</script>

<template>
  <section class="report-page">
    <header class="report-heading">
      <h1>{{ ui.tr('Executive Report', 'التقرير التنفيذي') }}</h1>
      <button class="primary" @click="p.exportWord()"><AwIcon name="report" />{{ ui.tr('Export Word report (.docx)', 'تصدير تقرير Word (.docx)') }}</button>
    </header>
    <p role="status">{{ p.exportMessage }}</p>

    <div class="formula-toolbar glass">
      <label>
        {{ ui.tr('Risk formula', 'معادلة الخطر') }}
        <select v-model="p.plan.state.riskFormula" :aria-label="ui.tr('Risk formula', 'معادلة الخطر')" @change="onFormula">
          <option value="strongest">{{ ui.tr('Attack − strongest defense', 'الهجوم − أعلى سكور دفاع') }}</option>
          <option value="average">{{ ui.tr('Attack − average defense', 'الهجوم − متوسط سكورات الدفاع') }}</option>
          <option value="sum">{{ ui.tr('Attack − sum of defenses', 'الهجوم − مجموع سكورات الدفاع') }}</option>
        </select>
      </label>
      <code dir="ltr">{{ p.formulaText }}</code>
      <span>{{ ui.tr('Updates the chart, table and export', 'يحدّث الرسم والجدول والتصدير') }}</span>
    </div>
    <p class="report-method">
      {{
        ui.tr(
          'A = attack score; D = scores of selected, linked defenses. No selected defense means D = 0; any missing score leaves the result Not Rated. Negative results mean defense exceeds attack in this model. The 0–100 risk index averages max(0, result) × 10 and requires every attack to be rated.',
          'A = سكور الهجوم؛ D = سكورات الدفاعات المختارة المرتبطة. دون دفاع مختار تكون D = 0؛ وأي سكور مفقود يجعل النتيجة غير مقيّمة. النتيجة السالبة تعني تفوق سكور الدفاع في هذا النموذج. مؤشر الخطر 0–100 هو متوسط max(0, النتيجة) × 10 ويحتاج تقييم كل الهجمات.',
        )
      }}
    </p>

    <div class="report-grid">
      <section class="glass coverage-gauge">
        <div class="gauge">
          <svg
            viewBox="0 0 180 180"
            :style="{ filter: 'drop-shadow(0 0 12px ' + gaugeTone + ')' }"
            role="img"
            :aria-label="ui.tr('Residual risk index', 'مؤشر الخطر المتبقي') + ': ' + (p.riskIndex === null ? notRated : p.riskIndex + '/100')"
          >
            <circle cx="90" cy="90" r="70" fill="none" stroke="var(--secondary)" stroke-width="14" />
            <circle
              cx="90"
              cy="90"
              r="70"
              fill="none"
              :stroke="gaugeTone"
              stroke-width="14"
              stroke-linecap="round"
              stroke-dasharray="439.823"
              :stroke-dashoffset="439.823 * (1 - (p.riskIndex || 0) / 100)"
            />
          </svg>
          <div>
            <strong>{{ p.riskIndex === null ? '—' : p.riskIndex }}</strong>
            <small>{{ ui.tr('Residual risk / 100', 'الخطر المتبقي / 100') }}</small>
          </div>
        </div>
        <span class="posture" :style="{ color: gaugeTone }">{{ postureText }}</span>
        <div class="gauge-counts">
          <div>
            <strong class="success">{{ p.fullyMitigated }}</strong>
            <small>{{ ui.tr('Result ≤ 0', 'النتيجة ≤ 0') }}</small>
          </div>
          <div>
            <strong class="warning">{{ p.unscoredAttacks }}</strong>
            <small>{{ notRated }}</small>
          </div>
          <div>
            <strong class="danger">{{ p.criticalGaps }}</strong>
            <small>{{ ui.tr('High risk', 'خطر مرتفع') }}</small>
          </div>
        </div>
      </section>

      <section class="glass tactic-chart">
        <h2>{{ ui.tr('Attack − defense by tactic', 'الهجوم − الدفاع حسب التكتيك') }}</h2>
        <p class="chart-description">{{ ui.tr('Mean formula result per tactic. Lower is better.', 'متوسط نتيجة المعادلة لكل تكتيك. الأقل أفضل.') }}</p>
        <div class="chart-plot" :style="{ minHeight: Math.max(220, p.scoredTactics.length * 72) + 'px' }" dir="ltr">
          <div class="chart-gridlines" aria-hidden="true"></div>
          <div
            v-for="(t, i) in p.scoredTactics"
            :key="t.name"
            class="chart-row"
            tabindex="0"
            role="group"
            :aria-label="t.name + ': ' + (t.result === null ? notRated : t.result)"
            :aria-describedby="p.chartHover === i ? 'tactic-tooltip-' + i : undefined"
            @mouseenter="p.chartHover = i"
            @mouseleave="p.chartHover = null"
            @focus="p.chartHover = i"
            @blur="p.chartHover = null"
            @keydown.escape="p.chartHover = null"
          >
            <span>{{ t.name }}</span>
            <div class="chart-track signed-track">
              <span class="zero-line" :style="{ left: p.chartPosition(0) + '%' }"></span>
              <div
                v-if="t.result !== null"
                class="signed-bar"
                :style="{ left: p.chartPosition(Math.min(0, t.result)) + '%', width: p.chartWidth(t.result) + '%', background: p.resultTone(t.result) }"
              ></div>
              <span v-if="t.result === null" class="unrated-bar">{{ notRated }}</span>
              <span v-if="t.result !== null" class="result-number">{{ t.result }}</span>
            </div>
            <div v-if="p.chartHover === i" :id="'tactic-tooltip-' + i" class="chart-tooltip glass" role="tooltip" :dir="ui.lang === 'ar' ? 'rtl' : 'ltr'">
              <strong>{{ t.name }}</strong>
              <span dir="ltr">{{ p.formulaText }}</span>
              <span>{{ ui.tr('Result', 'النتيجة') }}: {{ t.result === null ? notRated : t.result }}</span>
              <span>{{ ui.tr('Unrated attacks', 'هجمات غير مقيّمة') }}: {{ t.incomplete }}</span>
              <span>{{ ui.tr('Attacks', 'الهجمات') }}: {{ t.total }}</span>
            </div>
          </div>
        </div>
        <div class="chart-axis" dir="ltr">
          <span v-for="tick in p.chartTicks" :key="tick">{{ tick }}</span>
        </div>
      </section>
    </div>

    <div class="glass report-table">
      <table>
        <thead>
          <tr>
            <th>ID</th>
            <th>{{ ui.tr('Technique', 'التقنية') }}</th>
            <th>{{ ui.tr('Tactic', 'التكتيك') }}</th>
            <th>{{ ui.tr('Status', 'الحالة') }}</th>
            <th>{{ ui.tr('Defenses', 'الدفاعات') }}</th>
            <th>{{ ui.tr('Attack Score', 'درجة الهجوم') }}</th>
            <th>{{ ui.tr('Combined defense score', 'سكور الدفاع المحسوب') }}</th>
            <th>{{ ui.tr('Formula result', 'نتيجة المعادلة') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="t in p.attacks" :key="t.id" :data-risk="p.scoreLevel(t)">
            <td class="technique-id" dir="ltr">{{ t.attackID }}</td>
            <td>{{ ui.name(t) }}</td>
            <td>{{ p.tacticNames(t) }}</td>
            <td>
              <span class="status formula-status" :style="{ color: p.resultTone(p.calculation(t).result) }">{{ p.resultLabel(t) }}</span>
            </td>
            <td>
              <details>
                <summary>{{ p.selectedMappedDefenses(t).length }}</summary>
                <p v-for="m in p.selectedMappedDefenses(t)" :key="m.id" :data-source="m.source">
                  {{ m.attackID }} {{ ui.name(m) }} <small class="defense-source">{{ p.sourceLabel(m) }}</small>
                  <button class="score-link" @click="p.edit(m.id, m.name, true)">{{ p.defenseScoreText(p.plan.state.defenseScores[m.id]) }}</button>
                </p>
              </details>
            </td>
            <td>
              <button class="score-link" @click="p.edit(t.attackID, t.name, false)">{{ p.scoreText(p.plan.state.attackScores[t.attackID]) }}</button>
            </td>
            <td class="combined-defense">{{ p.calculation(t).defense === null ? notRated : p.calculation(t).defense }}</td>
            <td class="formula-result" :style="{ color: p.resultTone(p.calculation(t).result) }">
              {{ p.calculation(t).result === null ? notRated : p.calculation(t).result }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="report-tools">
      <button @click="p.downloadPlan()"><AwIcon name="download" />{{ ui.tr('Download plan JSON', 'تنزيل الخطة JSON') }}</button>
      <button @click="p.printReport()">{{ ui.tr('Print / PDF', 'طباعة / PDF') }}</button>
      <label><input v-model="p.colorBlind" type="checkbox" @change="p.preference()" />{{ ui.tr('Color Blind Friendly', 'ملائم لعمى الألوان') }}</label>
    </div>
  </section>
</template>
