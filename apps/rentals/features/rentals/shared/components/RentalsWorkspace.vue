<script setup lang="ts">
const props = defineProps<{ companyId: string }>()
const { options } = provideRentalsWorkspace(props.companyId)
const { status, data, error, refresh } = options
</script>

<template>
  <main class="flex-1 overflow-auto p-4 sm:p-6 print:overflow-visible print:p-0">
    <div v-if="error" class="space-y-3">
      <UAlert color="red" title="Rentals is unavailable" :description="rentalErrorText(error)" />
      <UButton color="gray" @click="refresh()">Retry</UButton>
    </div>
    <p v-else-if="status === 'pending'">Loading Rentals…</p>
    <div v-else-if="data" class="mx-auto max-w-7xl">
      <NuxtPage />
    </div>
  </main>
</template>
