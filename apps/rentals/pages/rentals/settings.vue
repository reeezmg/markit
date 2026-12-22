<script setup lang="ts">
const { accounts, link, currency, options } = useRentalsWorkspace()
const accountGroups = [
  { label: 'Payment and refund accounts', types: ['CASH', 'BANK'] },
  { label: 'Rental income accounts', types: ['INCOME', 'OTHER_INCOME'] },
  { label: 'Deposit and tax liability accounts', types: ['OTHER_CURRENT_LIABILITY'] },
  { label: 'Cleaning and repair expense accounts', types: ['EXPENSE', 'OTHER_EXPENSE'] },
]
</script>
<template>
  <section class="max-w-3xl space-y-4">
    <h1 class="text-2xl font-semibold">Rentals settings</h1>
    <UCard>
      <template #header><h2 class="font-semibold">Available Finance accounts ({{ currency }})</h2></template>
      <dl class="space-y-4 text-sm">
        <div v-for="group in accountGroups" :key="group.label">
          <dt class="font-medium">{{ group.label }}</dt>
          <dd class="mt-1 text-gray-600 dark:text-gray-300">{{ accounts(...group.types).map(account => account.label).join(', ') || 'No active accounts' }}</dd>
        </div>
      </dl>
      <template #footer>
        <div class="flex flex-wrap gap-2">
          <UButton :to="link('/accountant/chart-of-accounts')" color="gray" variant="outline">Open Chart of Accounts</UButton>
          <UButton color="gray" variant="ghost" @click="options.refresh()">Refresh accounts</UButton>
        </div>
      </template>
    </UCard>
    <UButton :to="link('/settings/sidebar')" color="gray" variant="outline">Sidebar visibility</UButton>
  </section>
</template>
