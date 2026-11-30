<script setup lang="ts">
const ui = useUi();
const { workspace, active, importFile } = useWorkspace();
const { attack } = useAttack();

async function onFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = ''; // allow choosing the same file again
  if (file) await importFile(file);
}
</script>

<template>
  <div class="attackwise">
    <AppHeader />
    <p v-if="workspace.notice" class="wise-banner" role="status">{{ workspace.notice }}</p>

    <HomeView v-if="!active" />
    <template v-else>
      <WorkspaceTools />
      <PlanningView v-if="attack.domain" :key="active.id" :plan="active" :domain="attack.domain" />
    </template>

    <input id="uploader" type="file" accept=".json,application/json" hidden @change="onFile" />
    <footer class="wise-attribution">
      ATT&amp;CKWISE · {{ ui.tr('Independent threat modeling using', 'نمذجة تهديدات مستقلة باستخدام') }}
      <a href="https://attack.mitre.org/" target="_blank" rel="noopener">MITRE ATT&amp;CK®</a>
      {{ ui.tr('and', 'و') }}
      <a href="https://d3fend.mitre.org/" target="_blank" rel="noopener">MITRE D3FEND™</a>.
      {{ ui.tr('Not an official MITRE product.', 'ليس منتجاً رسمياً من MITRE.') }}
    </footer>
  </div>
</template>
