<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { format, subDays } from 'date-fns'
import { billingErrorMessage } from '~/apps/erp/features/erp/billing/shared/utils/billing-error'

type SourceRow = {
  id: string
  category: string
  date: string
  label: string
  reference?: string
  detail?: string
  amount: number | null
  currency: string
  status?: string
}
type Activity = { rows: SourceRow[]; total: number; categories: { value: string; label: string }[] }
const props = defineProps<{ party: { id: string; companyId: string; kind: string }; active: boolean }>()
const company = useCompanyScope()
const page = ref(1)
const size = ref(20)
const source = ref('all')
const dateMode = ref('all')
const dateRange = ref({ start: subDays(new Date(), 29), end: new Date() })
const filters = computed(() => ({
  kind: props.party.kind, id: props.party.id, source: source.value, size: size.value,
  ...(dateMode.value === 'range' ? {
    from: format(dateRange.value.start, 'yyyy-MM-dd'), to: format(dateRange.value.end, 'yyyy-MM-dd'),
  } : {}),
}))
watch(filters, () => { page.value = 1 }, { flush: 'sync' })
const { data, isFetching, isError, error, isPlaceholderData, refetch } = useQuery({
  queryKey: ['erp-party-activity', computed(() => props.party.companyId), filters, page] as const,
  queryFn: ({ queryKey: [, companyId, query, currentPage], signal }) =>
    company.fetch<Activity>('/api/erp/party-activity', {
      headers: { 'x-company-id': companyId, 'x-company-filter': companyId },
      query: { ...query, page: currentPage }, signal,
    }),
  enabled: computed(() => props.active),
  placeholderData: (previous, request) => request?.queryKey[1] === props.party.companyId &&
    request.queryKey[2].kind === props.party.kind && request.queryKey[2].id === props.party.id ? previous : undefined,
  staleTime: 0,
  gcTime: 0,
  retry: false,
})
const rows = computed(() => isPlaceholderData.value ? [] : (data.value?.rows ?? []).map(row => ({ ...row, key: `${row.category}:${row.id}` })))
const total = computed(() => data.value?.total ?? 0)
const first = computed(() => rows.value.length ? (page.value - 1) * size.value + 1 : 0)
const sourceOptions = computed(() => [{ value: 'all', label: 'All types' }, ...(data.value?.categories ?? [])])
watch([total, isPlaceholderData], ([count, placeholder]) => {
  if (data.value && !placeholder) page.value = Math.min(page.value, Math.max(1, Math.ceil(count / size.value)))
})
function setDateRange(range: { start?: Date | null; end?: Date | null } | null) {
  if (range?.start && range.end) dateRange.value = { start: range.start, end: range.end }
}
const dateFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' })
const money = (row: SourceRow) => row.amount == null ? '—'
  : new Intl.NumberFormat('en-IN', { style: 'currency', currency: row.currency }).format(row.amount)
const columns = [
  { key: 'date', label: 'Date' }, { key: 'label', label: 'Record type' }, { key: 'reference', label: 'Reference' },
  { key: 'detail', label: 'Details' }, { key: 'status', label: 'Status' },
  { key: 'amount', label: 'Amount', class: 'text-right', rowClass: 'text-right tabular-nums' },
]
const paginationUi = { rounded: '!rounded-full min-w-8 justify-center', default: { activeButton: { variant: 'outline' as const } } }
</script>

<template>
  <div class="min-w-0 space-y-3 p-3 sm:p-4 lg:max-h-[75vh] lg:overflow-y-auto">
    <UCard :ui="{ body: { padding: '' }, footer: { padding: 'p-3' } }">
      <div class="flex flex-wrap items-center gap-2 border-b border-gray-200 px-3 py-2.5 dark:border-gray-800">
        <USelect v-model="source" :options="sourceOptions" aria-label="Activity type" class="min-w-36" />
        <USelect v-model="dateMode" :options="[{ value: 'all', label: 'All dates' }, { value: 'range', label: 'Date range' }]"
          aria-label="Activity date filter" class="w-32" />
        <UPopover v-if="dateMode === 'range'" :popper="{ placement: 'bottom-start' }">
          <UButton color="gray" variant="outline" icon="i-heroicons-calendar-days">
            {{ format(dateRange.start, 'd MMM yyyy') }} – {{ format(dateRange.end, 'd MMM yyyy') }}
          </UButton>
          <template #panel="{ close }">
            <DatePicker :model-value="dateRange" @update:model-value="setDateRange" @close="close" />
          </template>
        </UPopover>
      </div>
      <div class="flex items-center gap-2 border-b border-gray-200 px-3 py-2.5 text-sm dark:border-gray-800">
        <label for="party-activity-page-size">Rows per page</label>
        <USelect id="party-activity-page-size" v-model.number="size" size="xs" :options="[5, 10, 20, 30, 50]" />
      </div>
      <div v-if="isError" class="space-y-3 p-4" role="alert">
        <UAlert color="red" title="Could not load party activity" :description="billingErrorMessage(error)" />
        <UButton label="Retry" color="gray" variant="outline" @click="refetch()" />
      </div>
      <UTable v-else :columns="columns" :rows="rows" by="key" :loading="isFetching" :aria-busy="isFetching"
        :ui="{ th: { padding: 'px-3 py-2.5' }, td: { padding: 'px-3 py-2.5' } }"
        :empty-state="{ icon: 'i-heroicons-clock', label: 'No linked records in this period' }">
        <template #date-data="{ row }">{{ dateFormat.format(new Date(row.date)) }}</template>
        <template #label-data="{ row }"><span class="font-medium">{{ row.label }}</span></template>
        <template #reference-data="{ row }"><span class="font-mono text-xs">{{ row.reference || '—' }}</span></template>
        <template #detail-data="{ row }"><span class="block min-w-32 max-w-56 whitespace-normal">{{ row.detail || '—' }}</span></template>
        <template #status-data="{ row }">
          <span class="capitalize">{{ row.status ? row.status.toLowerCase().replaceAll('_', ' ') : '—' }}</span>
        </template>
        <template #amount-data="{ row }">{{ money(row) }}</template>
      </UTable>
      <template v-if="!isError" #footer>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p class="text-sm text-gray-500" role="status">
            {{ isFetching ? 'Loading activity…' : first ? `Showing ${first} to ${first + rows.length - 1} of ${total} records` : '0 records' }}
          </p>
          <UPagination v-if="total > size" v-model="page" :page-count="size" :total="total" :max="5" :ui="paginationUi" />
        </div>
      </template>
    </UCard>
  </div>
</template>
