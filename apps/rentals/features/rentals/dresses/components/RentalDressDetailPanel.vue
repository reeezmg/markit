<script setup lang="ts">
import { Tab, TabGroup, TabList, TabPanel, TabPanels } from '@headlessui/vue'
import type { RentalDressPerformance, RentalDressSelection } from '../utils/rental-dress-selection'

type RentalVisit = { id: string; order_id: string; number: number; issued_at: string; due_at: string; returned_at: string | null; overdue: boolean }
const { dress } = defineProps<{ dress: RentalDressSelection }>()
defineEmits<{ close: [] }>()
const { get, companyId, allows, link } = useRentalsWorkspace()
const heading = ref<HTMLElement>()
const page = ref(1)
const tabs = computed(() => [
  { key: 'performance', label: 'Performance', allowed: allows('rentals.performance.view') },
  { key: 'history', label: 'History', allowed: allows('rentals.activity.view') },
].filter(tab => tab.allowed))
const selectedTab = ref('performance')
const tabIndex = computed(() => Math.max(0, tabs.value.findIndex(tab => tab.key === selectedTab.value)))
const activeTab = computed(() => tabs.value[tabIndex.value]?.key)
const metrics = [
  { key: 'uses', label: 'Times rented' }, { key: 'revenue', label: 'Rental revenue' },
  { key: 'charges', label: 'Deductions' }, { key: 'costs', label: 'Care costs' },
  { key: 'margin', label: 'Rental margin' }, { key: 'purchase_cost', label: 'Purchase cost' },
  { key: 'profit', label: 'Lifetime profit' },
] as const
const performance = useAsyncData(`rental-dress-performance:${companyId}:${dress.id}`, () =>
  get<{ rows: RentalDressPerformance[] }>('performance', { group: 'dress', unitId: dress.id }), { immediate: false })
const { data, status, error, refresh } = useAsyncData(`rental-dress-history:${companyId}:${dress.id}`, () =>
  get<{ rows: RentalVisit[]; hasMore: boolean }>('activity', { filter: 'all', unitId: dress.id, page: page.value }), { immediate: false })
const result = computed(() => performance.data.value?.rows[0])
watch(activeTab, tab => {
  if (tab === 'performance') void performance.refresh({ dedupe: 'cancel' })
}, { immediate: true })
watch([activeTab, page], ([tab]) => {
  if (tab === 'history') void refresh({ dedupe: 'cancel' })
}, { immediate: true })
onMounted(() => heading.value?.focus())
</script>

<template>
  <UCard class="dress-detail min-w-0" aria-label="Dress details"
    :ui="{ header: { base: 'bg-gray-50 dark:bg-gray-800/50', padding: 'px-4 py-3' }, body: { padding: '' } }">
    <template #header>
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <h2 ref="heading" tabindex="-1" class="break-words font-semibold">{{ dress.label }}</h2>
          <p class="break-all font-mono text-xs text-gray-500">{{ dress.barcode }}</p>
        </div>
        <UButton type="button" color="gray" variant="ghost" icon="i-heroicons-x-mark" aria-label="Close dress details" @click="$emit('close')" />
      </div>
    </template>
    <TabGroup v-if="tabs.length" as="div" :selected-index="tabIndex" @change="selectedTab = tabs[$event]?.key ?? 'performance'">
      <TabList class="flex gap-3 border-b border-gray-200 px-4 dark:border-gray-800" aria-label="Dress details">
        <Tab v-for="tab in tabs" :key="tab.key" v-slot="{ selected }" as="template">
          <button type="button" class="border-b-2 px-3 py-3 text-sm font-medium focus-visible:outline-primary-500"
            :class="selected ? 'border-primary-500 text-primary-600 dark:text-primary-400' : 'border-transparent text-gray-500 dark:text-gray-400'">
            {{ tab.label }}
          </button>
        </Tab>
      </TabList>
      <TabPanels class="max-h-[75vh] overflow-auto">
        <TabPanel v-for="tab in tabs" :key="tab.key" class="space-y-3 p-4">
          <template v-if="tab.key === 'performance'">
            <h3 class="font-semibold">Lifetime performance</h3>
            <p v-if="performance.status.value === 'pending'" role="status" class="text-sm text-gray-500">Loading performance…</p>
            <template v-else-if="performance.error.value">
              <UAlert color="red" title="Could not load dress performance" :description="rentalErrorText(performance.error.value)" />
              <UButton color="gray" @click="performance.refresh()">Retry</UButton>
            </template>
            <dl v-else-if="result" class="divide-y divide-gray-200 dark:divide-gray-800">
              <div v-for="metric in metrics" :key="metric.key" class="flex justify-between gap-3 py-2 text-sm tabular-nums"
                :class="{ 'font-semibold': metric.key === 'profit' }">
                <dt>{{ metric.label }}</dt>
                <dd>{{ metric.key === 'uses' ? result.uses : rentalMoney(result[metric.key], dress.currency) }}</dd>
              </div>
            </dl>
            <p v-else class="text-sm text-gray-500">No performance data for this dress.</p>
          </template>
          <template v-else>
            <p v-if="status === 'pending'" role="status" class="text-sm text-gray-500">Loading rental history…</p>
            <template v-else-if="error">
              <UAlert color="red" title="Could not load rental history" :description="rentalErrorText(error)" />
              <UButton type="button" color="gray" @click="refresh()">Retry</UButton>
            </template>
            <p v-else-if="!data?.rows.length" class="text-sm text-gray-500">No rentals for this dress yet.</p>
            <ul v-else class="divide-y divide-gray-200 dark:divide-gray-800">
              <li v-for="visit in data.rows" :key="visit.id" class="space-y-1 py-2 text-sm">
                <div class="flex items-center justify-between gap-2">
                  <NuxtLink :to="link('/rentals/receipt/' + visit.order_id)" class="font-medium text-primary-600 hover:underline dark:text-primary-400">Rental {{ visit.number }}</NuxtLink>
                  <UBadge color="gray" variant="soft">{{ visit.returned_at ? 'Returned' : visit.overdue ? 'Overdue' : 'Out' }}</UBadge>
                </div>
                <p class="text-xs text-gray-500">Issued {{ rentalDate(visit.issued_at) }}</p>
                <p class="text-xs text-gray-500">{{ visit.returned_at ? 'Returned' : 'Due' }} {{ rentalDate(visit.returned_at ?? visit.due_at) }}</p>
              </li>
            </ul>
            <RentalPager :page="page" :has-more="data?.hasMore" :busy="status === 'pending'" @change="page = $event" />
          </template>
        </TabPanel>
      </TabPanels>
    </TabGroup>
    <dl v-if="dress.condition" class="space-y-3 border-t border-gray-200 p-4 text-sm dark:border-gray-800" aria-label="Inventory details">
      <div class="flex justify-between gap-3"><dt>Status</dt><dd>{{ dress.is_out ? 'Out' : rentalConditionOptions.find(option => option.value === dress.condition)?.label }}</dd></div>
      <div class="flex justify-between gap-3"><dt>Rental fee</dt><dd>{{ rentalMoney(dress.rental_fee, dress.currency) }}</dd></div>
      <div class="flex justify-between gap-3"><dt>Deposit</dt><dd>{{ rentalMoney(dress.deposit, dress.currency) }}</dd></div>
    </dl>
  </UCard>
</template>

<style scoped>
.dress-detail { animation: dress-detail-in 220ms ease-out both; }
@keyframes dress-detail-in {
  from { opacity: 0; transform: translateX(1rem); }
  to { opacity: 1; transform: translateX(0); }
}
@media (prefers-reduced-motion: reduce) {
  .dress-detail { animation: none; }
}
</style>
