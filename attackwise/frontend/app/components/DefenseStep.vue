<script setup lang="ts">
import { PlannerKey } from '~/composables/usePlanner';

const p = inject(PlannerKey)!;
const ui = useUi();
const checked = (event: Event) => (event.target as HTMLInputElement).checked;
</script>

<template>
  <section class="defense-page">
    <div class="defense-grid">
      <nav class="attack-list" :aria-label="ui.tr('Selected attacks', 'الهجمات المحددة')">
        <button class="glass" :class="{ active: !p.researchAttack }" @click="p.researchAttack = ''">
          <strong>{{ ui.tr('All mitigations', 'كل أنواع الميتيجيشن') }}</strong>
          <small>{{ ui.tr('Browse all official and custom defenses', 'استعرض جميع الدفاعات الرسمية والمخصصة') }}</small>
        </button>
        <button v-for="t in p.attacks" :key="t.id" class="glass" :class="{ active: p.researchAttack === t.attackID }" @click="p.researchAttack = t.attackID">
          <div>
            <span class="technique-id" dir="ltr">{{ t.attackID }}</span>
            <span class="status" :data-status="p.statusOf(t)">{{ p.statusText(p.statusOf(t)) }}</span>
          </div>
          <strong>{{ ui.name(t) }}</strong>
          <small>{{ p.tacticNames(t) }}</small>
        </button>
      </nav>

      <section class="glass defense-details">
        <div class="details-heading">
          <div>
            <span class="technique-id" dir="ltr">{{ p.defenseContext?.attackID || 'MITRE ATT&CK' }}</span>
            <h2>{{ p.defenseContext ? ui.name(p.defenseContext) : ui.tr('All mitigations', 'كل أنواع الميتيجيشن') }}</h2>
            <p class="selection-note">
              {{ ui.tr('Choose the defenses for your plan. Selection does not imply deployment.', 'اختر الدفاعات لخطة العمل. الاختيار لا يعني أن الدفاع مطبّق فعلياً.') }}
            </p>
          </div>
          <button :disabled="!p.attacks.length" @click="p.addCustom()"><AwIcon name="add" />{{ ui.tr('Add defense', 'إضافة دفاع مخصص') }}</button>
        </div>

        <div class="defense-filters">
          <label class="defense-search">
            <AwIcon name="search" />
            <input
              v-model="p.defenseSearch"
              :aria-label="ui.tr('Search mitigations', 'البحث عن الميتيجيشن')"
              :placeholder="ui.tr('Search name or mitigation ID…', 'ابحث بالاسم أو معرف الميتيجيشن…')"
            />
          </label>
          <select v-model="p.defenseFilter" :aria-label="ui.tr('Mitigation filter', 'فلترة الميتيجيشن')">
            <option value="All">{{ ui.tr('All types', 'كل الأنواع') }}</option>
            <option value="Official">MITRE ATT&amp;CK</option>
            <option value="D3FEND">MITRE D3FEND</option>
            <option value="Custom">{{ ui.tr('Custom', 'المخصصة') }}</option>
            <option value="Selected">{{ ui.tr('Selected only', 'المختارة فقط') }}</option>
          </select>
        </div>

        <form v-if="p.showCustom" class="custom-editor" @submit.prevent="p.saveCustom()">
          <h3>{{ p.customEditing ? ui.tr('Edit custom mitigation', 'تعديل ميتيجيشن مخصص') : ui.tr('Custom mitigation', 'ميتيجيشن مخصص') }}</h3>
          <label>{{ ui.tr('Defense name', 'اسم الدفاع') }}<input id="custom-name" v-model="p.customName" name="customName" required maxlength="200" /></label>
          <fieldset class="custom-attacks">
            <legend>{{ ui.tr('Related attacks', 'الهجمات المرتبطة') }}</legend>
            <label v-for="attack in p.attacks" :key="attack.id">
              <input
                type="checkbox"
                :name="'customAttack-' + attack.attackID"
                :checked="p.customAttacks.includes(attack.attackID)"
                @change="p.toggleCustomAttack(attack.attackID, checked($event))"
              />
              <b dir="ltr">{{ attack.attackID }}</b> {{ ui.name(attack) }}
            </label>
          </fieldset>
          <label>
            {{ ui.tr('Defense Score (0–10) — optional', 'درجة الدفاع (0–10) — اختياري') }}
            <input id="custom-score" v-model="p.customScore" name="customScore" type="number" min="0" max="10" step="1" />
          </label>
          <label>{{ ui.tr('Defense mechanism', 'طريقة الصد') }}<textarea v-model="p.customDescription" name="customDescription" rows="3"></textarea></label>
          <p role="alert">{{ p.customError }}</p>
          <button class="primary" type="submit">{{ ui.tr('Save defense', 'حفظ الدفاع') }}</button>
          <button type="button" @click="p.showCustom = false">{{ ui.tr('Cancel', 'إلغاء') }}</button>
        </form>

        <p class="results-count">{{ p.defenseCatalog.length }} {{ ui.tr('mitigations', 'ميتيجيشن') }}</p>
        <p v-if="p.d3fendNote" class="d3fend-empty" role="status">{{ p.d3fendNote }}</p>

        <article
          v-for="m in p.defenseCatalog"
          :key="m.id"
          class="mitigation"
          :class="{ custom: m.source === 'custom', d3fend: m.source === 'd3fend', chosen: p.chosenForContext(m) }"
          :data-defense="p.defenseLevel(m)"
          :data-source="m.source"
        >
          <div class="mitigation-title">
            <span class="mitigation-id" dir="ltr">{{ m.attackID }}</span>
            <strong>{{ ui.name(m) }}</strong>
            <span class="source-badge" :data-source="m.source">{{ p.sourceLabel(m) }}</span>
            <button class="choose-defense" :aria-pressed="p.chosenForContext(m)" @click="p.chooseDefense(m)">
              <AwIcon :name="p.chosenForContext(m) ? 'check' : 'add'" />{{ p.chosenForContext(m) ? ui.tr('Selected', 'مختار') : ui.tr('Select defense', 'اختيار الدفاع') }}
            </button>
          </div>
          <button v-if="p.chosenForContext(m)" class="defense-score score-link" @click="p.edit(m.id, m.name, true)">
            {{ p.defenseScoreText(p.plan.state.defenseScores[m.id]) }}
          </button>
          <p>
            {{
              m.description
                ? p.plainDescription(m.description).slice(0, 280)
                : m.source === 'd3fend'
                  ? ui.tr('No description in the D3FEND data.', 'لا يوجد وصف في بيانات D3FEND.')
                  : ''
            }}
          </p>
          <small v-if="m.source === 'd3fend'">
            {{ ui.tr('D3FEND tactic: ', 'تكتيك D3FEND: ') }}<span dir="ltr">{{ m.d3fendTactic || ui.tr('not specified', 'غير محدد') }}</span>
          </small>
          <p v-if="m.mappings.length" class="related-attacks">
            {{ ui.tr('Related attacks: ', 'الهجمات المرتبطة: ') }}{{ p.relatedNames(m) }}
            <template v-for="(link, i) in m.mappings" :key="i">
              <small>{{ link.attack.attackID }} · {{ link.source }}</small>
              <small v-for="(e, j) in link.evidence ?? []" :key="j" class="d3fend-evidence" dir="ltr">{{ p.evidenceText(e) }}</small>
            </template>
          </p>
          <div v-if="m.source === 'custom'" class="custom-actions">
            <button @click="p.editCustom(m.id)">{{ ui.tr('Edit', 'تعديل') }}</button>
            <button :aria-label="ui.tr('Remove ', 'حذف ') + m.name" @click="p.deleteCandidate = m.id"><AwIcon name="close" /></button>
            <span v-if="p.deleteCandidate === m.id">
              <button @click="p.deleteCustom(m.id)">{{ ui.tr('Confirm delete', 'تأكيد الحذف') }}</button>
              <button @click="p.deleteCandidate = ''">{{ ui.tr('Cancel', 'إلغاء') }}</button>
            </span>
          </div>
        </article>
        <p v-if="!p.defenseCatalog.length">{{ ui.tr('No matching mitigations. Adjust your filters.', 'لا توجد نتائج مطابقة. غيّر الفلاتر.') }}</p>
      </section>
    </div>
  </section>
</template>
