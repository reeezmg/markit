<script setup lang="ts">
const scope = useCompanyScope()
const channels = [
  { label: 'WhatsApp connection settings', path: '/connect/whatsapp' },
  { label: 'Instagram account settings', path: '/connect/instagram' },
]
</script>
<template>
  <section class="space-y-4">
    <h1 class="text-xl font-semibold">Connect settings</h1>
    <div class="flex flex-wrap gap-3">
      <UButton v-for="channel in channels" :key="channel.path" color="gray" variant="outline"
        :to="{ path: channel.path, query: { entryCompany: scope.companyId.value, tab: 'Settings' } }">{{ channel.label }}</UButton>
    </div>
  </section>
</template>
