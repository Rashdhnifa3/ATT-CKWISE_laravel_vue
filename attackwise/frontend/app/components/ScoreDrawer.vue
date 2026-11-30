<script setup lang="ts">
import { PlannerKey } from '~/composables/usePlanner';

const p = inject(PlannerKey)!;
const ui = useUi();
const checked = (event: Event) => (event.target as HTMLInputElement).checked;
const onSlider = (event: Event) => (p.draft = Number((event.target as HTMLInputElement).value));
</script>

<template>
  <aside v-if="p.editor" class="glass score-drawer" aria-labelledby="score-title">
    <div class="drawer-heading">
      <AwIcon :name="p.editor.defense ? 'shield' : 'target'" />
      <button :aria-label="ui.tr('Close scoring panel', 'إغلاق لوحة التقييم')" @click="p.editor = null"><AwIcon name="close" /></button>
    </div>
    <span class="technique-id" dir="ltr">{{ p.editorCode }}</span>
    <h2 id="score-title">{{ p.editor.name }}</h2>
    <p>{{ p.plainDescription(p.editorDescription).slice(0, 300) }}</p>

    <form @submit.prevent="p.saveScore()">
      <label for="scenario-score">
        {{ p.editor.defense ? ui.tr('Defense Score (0–10) — optional', 'درجة الدفاع (0–10) — اختياري') : ui.tr('Attack Score (0–10) — optional', 'درجة الهجوم (0–10) — اختياري') }}
      </label>
      <input id="scenario-score" v-model="p.draft" name="score" type="number" min="0" max="10" step="1" />
      <input
        type="range"
        name="slider"
        :aria-label="p.editor.defense ? 'Defense score slider' : 'Attack score slider'"
        min="0"
        max="10"
        step="1"
        :value="p.draft ?? 0"
        @input="onSlider"
      />
      <p class="score-feedback" :style="{ color: p.validScore(p.draft) ? p.scoreStyle(p.draft, p.editor.defense).color : 'var(--muted-foreground)' }">
        {{ p.editor.defense ? p.defenseScoreText(p.draft) : p.scoreText(p.draft) }}
      </p>
      <button class="primary" type="submit" :disabled="!p.validScore(p.draft)"><AwIcon name="check" />{{ ui.tr('Save score', 'حفظ التقييم') }}</button>
      <button type="button" @click="p.clearScore()">{{ ui.tr('Clear score', 'مسح التقييم') }}</button>
      <button type="button" @click="p.editor = null">{{ ui.tr('Skip for now', 'تخطي الآن') }}</button>
    </form>

    <section v-if="p.editingDefense" class="defense-links">
      <h3>{{ ui.tr('Attack links', 'ربط الهجمات') }}</h3>
      <p>
        {{
          ui.tr(
            'Manual links are your scenario assumptions, not official MITRE mappings. A score is shared by this defense across its linked attacks.',
            'الربط اليدوي افتراض لخطة العمل وليس علاقة رسمية من MITRE. سكور الدفاع مشترك بين الهجمات المرتبطة به.',
          )
        }}
      </p>
      <label v-for="t in p.attacks" :key="t.id">
        <input
          type="checkbox"
          :checked="p.officialMapping(p.editingDefense, t) ? p.isDefenseChosen(t, p.editingDefense) : p.hasManualMapping(p.editingDefense, t)"
          @change="p.linkDefense(p.editingDefense, t, checked($event))"
        />
        <span>
          <b dir="ltr">{{ t.attackID }}</b> {{ ui.name(t) }}
          <small>
            {{
              p.officialMapping(p.editingDefense, t)
                ? p.editingDefense.source === 'd3fend'
                  ? ui.tr('D3FEND inferred mapping', 'علاقة D3FEND مستنتجة')
                  : ui.tr('MITRE mapping', 'علاقة MITRE')
                : ui.tr('Manual mapping', 'ربط يدوي')
            }}
          </small>
        </span>
      </label>
      <p v-if="!p.attacks.length">{{ ui.tr('Select attacks to link this defense. Its score is saved independently.', 'اختر هجمات لربط الدفاع بها. يُحفظ السكور بشكل مستقل.') }}</p>
    </section>
  </aside>
</template>
