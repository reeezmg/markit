<script setup lang="ts">
import { billingErrorMessage } from '~/apps/erp/features/erp/billing/shared/utils/billing-error'
import { stockMovementLabels, type StockHistory, type StockMovement } from '../utils/stock-movement-types'

const props = defineProps<{
  productId: string
  companyId: string
  variantId?: string
  itemId?: string
  fetcher: <T>(url: string, options?: any) => Promise<T>
}>()
const emit = defineEmits<{ 'clear-selection': [] }>()
const emptyFilters = { branch: '', variant: '', item: '', kind: '', from: '', to: '' }
const draft = reactive({ ...emptyFilters })
const filters = shallowRef({ ...emptyFilters })
const page = ref(1)
const result = shallowRef<StockHistory>()
const loading = ref(false)
const error = ref('')
const movementOptions = Object.entries(stockMovementLabels).map(([value, label]) => ({ value, label }))
const branchOptions = computed(() => result.value?.branches.map(({ id, name }) => ({ value: id, label: name })) || [])
const dateTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })
let request: AbortController | undefined

async function load() {
  request?.abort()
  const current = request = new AbortController()
  loading.value = true
  error.value = ''
  try {
    const query = Object.fromEntries(Object.entries(filters.value).filter(([, value]) => value.trim()))
    const next = await props.fetcher<StockHistory>('/api/erp/stock-history', {
      query: { ...query, productId: props.productId, companyId: props.companyId, page: page.value,
        variantId: props.variantId, itemId: props.itemId },
      signal: current.signal,
    })
    if (!current.signal.aborted) result.value = next
  } catch (cause) {
    if (!current.signal.aborted) error.value = billingErrorMessage(cause, 'Could not load stock history.')
  } finally {
    if (!current.signal.aborted) loading.value = false
  }
}

function applyFilters() {
  filters.value = { ...draft }
  page.value = 1
}

function clearFilters() {
  Object.assign(draft, emptyFilters)
  applyFilters()
  emit('clear-selection')
}

function movementSource(row: StockMovement) {
  return row.sourceReference || row.sourceId || ''
}

watch([page, filters, () => props.variantId, () => props.itemId], load, { immediate: true })
onBeforeUnmount(() => request?.abort())
</script>

<template>
  <div class="space-y-4 p-4 text-sm">
    <form class="grid gap-3 sm:grid-cols-2" @submit.prevent="applyFilters">
      <UFormGroup label="Branch">
        <USelect v-model="draft.branch" :options="[{ value: '', label: 'All available branches' }, ...branchOptions]" />
      </UFormGroup>
      <UFormGroup label="Movement">
        <USelect v-model="draft.kind" :options="[{ value: '', label: 'All movements' }, ...movementOptions]" />
      </UFormGroup>
      <UFormGroup label="Variant"><UInput v-model.trim="draft.variant" maxlength="128" /></UFormGroup>
      <UFormGroup label="Barcode"><UInput v-model.trim="draft.item" maxlength="128" /></UFormGroup>
      <UFormGroup label="From date"><UInput v-model="draft.from" type="date" :max="draft.to || undefined" /></UFormGroup>
      <UFormGroup label="To date"><UInput v-model="draft.to" type="date" :min="draft.from || undefined" /></UFormGroup>
      <div class="flex flex-wrap items-center gap-2 sm:col-span-2">
        <UButton type="submit" size="sm">Apply filters</UButton>
        <UButton type="button" size="sm" color="gray" variant="ghost" @click="clearFilters">Clear filters</UButton>
        <UButton v-if="variantId || itemId" type="button" size="sm" color="gray" variant="soft" @click="page = 1; emit('clear-selection')">Show all product items</UButton>
      </div>
    </form>
    <p v-if="loading" role="status">Loading stock history…</p>
    <div v-else-if="error" class="space-y-2">
      <UAlert color="red" :description="error" />
      <UButton type="button" size="sm" color="gray" @click="load">Retry</UButton>
    </div>
    <p v-else-if="!result?.rows.length" class="text-gray-500">No stock movements match this view.</p>
    <div v-else class="overflow-x-auto">
      <table class="w-full text-left text-xs">
        <thead class="border-b border-gray-200 dark:border-gray-800">
          <tr>
            <th class="p-2" scope="col">Date and branch</th>
            <th class="p-2" scope="col">Movement and item</th>
            <th class="p-2 text-right" scope="col">Change</th>
            <th class="p-2 text-right" scope="col">Before</th>
            <th class="p-2 text-right" scope="col">After</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100 dark:divide-gray-800">
          <tr v-for="row in result.rows" :key="row.id">
            <td class="p-2 align-top">
              <div>{{ dateTime.format(new Date(row.changedAt)) }}</div>
              <div class="text-gray-500">{{ row.companyName }}</div>
            </td>
            <td class="p-2 align-top">
              <div class="font-medium">{{ stockMovementLabels[row.kind] || 'Stock change' }}</div>
              <div>{{ [row.variantName, row.size, row.barcode].filter(Boolean).join(' · ') }}</div>
              <div v-if="movementSource(row)" class="break-all text-gray-500">{{ movementSource(row) }}</div>
              <div v-if="row.actorName || row.reason" class="text-gray-500">{{ [row.actorName, row.reason].filter(Boolean).join(' · ') }}</div>
            </td>
            <td class="p-2 text-right tabular-nums align-top" :class="row.afterQty > row.beforeQty ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400'">
              {{ row.afterQty > row.beforeQty ? '+' : '' }}{{ row.afterQty - row.beforeQty }}
            </td>
            <td class="p-2 text-right tabular-nums align-top">{{ row.beforeQty }}</td>
            <td class="p-2 text-right tabular-nums align-top">{{ row.afterQty }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <UPagination v-if="result && result.total > result.pageSize" v-model="page" :total="result.total" :page-count="result.pageSize" />
  </div>
</template>
