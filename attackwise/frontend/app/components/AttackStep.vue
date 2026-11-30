<script setup lang="ts">
import { PlannerKey } from '~/composables/usePlanner';

const p = inject(PlannerKey)!;
const ui = useUi();
</script>

<template>
  <section class="attack-page">
    <label class="mobile-search">
      <AwIcon name="search" />
      <input v-model="ui.search" :aria-label="ui.tr('Search techniques', 'البحث عن التقنيات')" :placeholder="ui.tr('Search T1566, phishing…', 'ابحث T1566، تصيد…')" />
    </label>

    <div class="tactic-pills">
      <button :class="{ 'active-filter': !p.tacticFilter }" :aria-pressed="!p.tacticFilter" @click="p.tacticFilter = ''">
        {{ ui.tr('All tactics', 'كل التكتيكات') }}
      </button>
      <button
        v-for="t in p.tactics"
        :key="t.id"
        :class="{ 'active-filter': p.tacticFilter === t.shortname, selected: !!p.selectedInTactic(t.shortname) }"
        :aria-pressed="p.tacticFilter === t.shortname"
        @click="p.tacticFilter = t.shortname"
      >
        <AwIcon name="target" />{{ ui.name(t) }}<b v-if="p.selectedInTactic(t.shortname)">{{ p.selectedInTactic(t.shortname) }}</b>
      </button>
    </div>

    <div class="matrix-columns" :class="{ 'filtered-matrix': !!p.tacticFilter }">
      <section v-for="t in p.displayedTactics" :key="t.id" class="tactic-column" :data-tactic="t.shortname">
        <header class="glass tactic-heading">
          <div>
            <AwIcon name="target" />
            <span>{{ p.tacticCount(t.shortname) }}</span>
          </div>
          <h2>{{ ui.name(t) }}</h2>
          <small dir="ltr">{{ t.attackID }}</small>
        </header>

        <div class="technique-grid">
          <div
            v-for="item in p.columnVisible(t.shortname)"
            :key="item.id"
            class="technique-card glass"
            :class="{ selected: p.selected(item) }"
            :data-risk="p.scoreLevel(item)"
          >
            <button class="technique-select" :aria-pressed="p.selected(item)" @click="p.toggle(item)">
              <span class="technique-id" dir="ltr">{{ item.attackID }}</span>
              <span v-if="p.selected(item)" class="selected-check"><AwIcon name="check" /></span>
              <strong>{{ ui.name(item) }}</strong>
              <small v-if="ui.lang === 'ar'" dir="ltr">{{ item.name }}</small>
              <span class="platforms">
                <span v-for="platform in item.platforms.slice(0, 3)" :key="platform" dir="ltr">{{ platform }}</span>
              </span>
            </button>
            <div class="card-options">
              <button v-if="item.subtechniques.length" :aria-expanded="p.expanded.has(item.id)" @click="p.toggleExpanded(item.id)">
                {{ p.expanded.has(item.id) ? '−' : '+' }} {{ item.subtechniques.length }} {{ ui.tr('sub-techniques', 'تقنيات فرعية') }}
              </button>
              <button v-if="p.selected(item)" class="score-link" @click="p.edit(item.attackID, item.name, false)">
                {{ p.scoreText(p.plan.state.attackScores[item.attackID]) }}
              </button>
            </div>
            <div v-if="p.expanded.has(item.id)" class="subtechniques">
              <div v-for="child in item.subtechniques" :key="child.id" :data-risk="p.scoreLevel(child)">
                <button class="child-select" :aria-pressed="p.selected(child)" @click="p.toggle(child)">
                  <AwIcon v-if="p.selected(child)" name="check" /><span dir="ltr">{{ child.attackID }}</span>{{ ui.name(child) }}
                </button>
                <button v-if="p.selected(child)" @click="p.edit(child.attackID, child.name, false)">
                  {{ p.scoreText(p.plan.state.attackScores[child.attackID]) }}
                </button>
              </div>
            </div>
          </div>
        </div>

        <p v-if="!p.columnTechniques(t.shortname).length" class="filter-empty">{{ ui.tr('No matching techniques', 'لا توجد تقنيات مطابقة') }}</p>
        <button v-if="p.columnVisible(t.shortname).length < p.columnTechniques(t.shortname).length" class="load-more" @click="p.showMore(t.shortname)">
          {{ ui.tr('Show more techniques', 'عرض المزيد من التقنيات') }}
        </button>
      </section>
    </div>
  </section>
</template>
