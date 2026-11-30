<script setup lang="ts">
const ui = useUi();
const { workspace, active, goHome, openUploadPrompt } = useWorkspace();
const onSelect = (event: Event) => (workspace.activeId = (event.target as HTMLSelectElement).value);
</script>

<template>
  <div v-if="active" class="workspace-tools">
    <span>{{ active.name }}</span>
    <button @click="goHome()">{{ ui.tr('New plan', 'خطة جديدة') }}</button>
    <button @click="openUploadPrompt()">{{ ui.tr('Open plan', 'فتح خطة') }}</button>
    <select aria-label="Plan" :value="active.id" @change="onSelect">
      <option v-for="plan in workspace.plans" :key="plan.id" :value="plan.id">{{ plan.name }}</option>
    </select>
  </div>
</template>
