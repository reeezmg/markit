<script setup lang="ts">
import { useErpAccess } from '~/apps/erp/features/erp/shared/composables/useErpAccess'
definePageMeta({ auth: true })

type StockItem = {
  id: string
  productName: string
  variantName: string | null
  size: string | null
  barcode: string | null
  qty: number
}
type Adjustment = {
  id: string
  item: StockItem
  delta: number
  beforeQty: number
  afterQty: number
  reason: string
  createdAt: string
}

const scope = useCompanyScope('form', true)
const allows = await useErpAccess(scope);
const { invalidateModels } = useModelCache()
const canView = computed(() => allows('viewStockAdjustments'))
const endpoint = '/api/stock-adjustments'
const dateFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
const query = ref('')
const items = ref<StockItem[]>([])
const selected = ref<StockItem | null>(null)
const direction = ref('increase')
const quantity = ref<number | string>('')
const reason = ref('')
const history = ref<Adjustment[]>([])
const historyLoading = ref(true)
const historyError = ref('')
const searching = ref(false)
const searched = ref(false)
const saving = ref(false)
const searchError = ref('')
const saveError = ref('')
const saved = ref('')
let lastRequest: { payload: string; key: string } | undefined

const maxQuantity = 2_147_483_647
const count = computed(() => Number(quantity.value))
const validCount = computed(() => Number.isInteger(count.value) && count.value > 0 && count.value <= maxQuantity)
const delta = computed(() => direction.value === 'increase' ? count.value : -count.value)
const afterQty = computed(() => selected.value && validCount.value ? selected.value.qty + delta.value : null)
const quantityError = computed(() => {
  if (afterQty.value === null) return ''
  if (delta.value < 0 && afterQty.value < 0) return 'Decrease cannot exceed the available quantity.'
  if (afterQty.value > maxQuantity) return 'The new quantity is too large.'
  return ''
})
const canSave = computed(() => allows('recordStockAdjustments') && afterQty.value !== null && !quantityError.value && !!reason.value.trim() && !historyLoading.value && !historyError.value)

function itemLabel(item: StockItem) {
  return [item.productName, item.variantName, item.size].filter(Boolean).join(' · ')
}

function errorMessage(error: any, fallback: string) {
  return error?.data?.statusMessage || fallback
}

async function loadHistory() {
  historyLoading.value = true
  historyError.value = ''
  try {
    history.value = await scope.fetch<Adjustment[]>(endpoint)
  } catch (error) {
    historyError.value = errorMessage(error, 'Could not load adjustments.')
  } finally {
    historyLoading.value = false
  }
}

onMounted(async () => {
  if (!canView.value) return
  try {
    await scope.ready
    await loadHistory()
  } catch (error) {
    historyError.value = errorMessage(error, 'Could not load the selected company.')
    historyLoading.value = false
  }
})

async function search() {
  if (searching.value || saving.value || !query.value.trim()) return
  searching.value = true
  searched.value = false
  searchError.value = ''
  try {
    items.value = await scope.fetch<StockItem[]>(endpoint, { query: { q: query.value.trim() } })
    searched.value = true
  } catch (error) {
    items.value = []
    searchError.value = errorMessage(error, 'Could not search stock.')
  } finally {
    searching.value = false
  }
}

function selectItem(item: StockItem) {
  selected.value = item
  saveError.value = ''
  saved.value = ''
}

async function save() {
  if (!selected.value || !canSave.value || saving.value) return
  const body = {
    itemId: selected.value.id,
    delta: delta.value,
    expectedQty: selected.value.qty,
    reason: reason.value.trim(),
  }
  const payload = JSON.stringify(body)
  if (lastRequest?.payload !== payload) lastRequest = { payload, key: crypto.randomUUID() }
  saving.value = true
  saveError.value = ''
  saved.value = ''
  try {
    const receipt = await scope.fetch<Adjustment>(endpoint, {
      method: 'POST', body: { ...body, requestKey: lastRequest.key },
    })
    lastRequest = undefined
    selected.value = null
    quantity.value = ''
    reason.value = ''
    items.value = []
    searched.value = false
    saved.value = `Adjustment saved. ${itemLabel(receipt.item)}: ${receipt.beforeQty} → ${receipt.afterQty}.`
    void invalidateModels('Product', 'Variant', 'Item')
    clearNuxtData(key => key.startsWith('stock-aggregate:'))
    await loadHistory()
  } catch (error: any) {
    saveError.value = errorMessage(error, 'Could not confirm the adjustment. Retry to check whether it was saved.')
    const currentQty = error?.data?.data?.currentQty
    if (selected.value && Number.isInteger(currentQty)) {
      selected.value = { ...selected.value, qty: currentQty }
      items.value = items.value.map(item => item.id === body.itemId ? { ...item, qty: currentQty } : item)
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <UDashboardPanelContent class="pb-8">
    <div class="mx-auto w-full max-w-6xl space-y-6">
      <h1 class="text-2xl font-semibold">Stock Adjustment</h1>
      <UAlert v-if="!canView" color="red" title="Stock Adjustment access is required for this branch." />
      <template v-else>
        <CompanyFormField :locked="saving" />
        <div class="grid gap-5 lg:grid-cols-2">
          <UCard>
            <template #header><h2 class="font-semibold">Find an item</h2></template>
            <form class="flex items-end gap-2" @submit.prevent="search">
              <UFormGroup label="Product name or barcode" class="flex-1">
                <UInput v-model="query" maxlength="120" :disabled="saving" />
              </UFormGroup>
              <UButton type="submit" :loading="searching" :disabled="saving || historyLoading || !query.trim()">Search</UButton>
            </form>
            <p v-if="searchError" role="alert" class="mt-3 text-sm text-red-600">{{ searchError }}</p>
            <p v-else-if="searched && !items.length" class="mt-3 text-sm text-gray-500">No matching items.</p>
            <ul v-if="items.length" class="mt-3 divide-y divide-gray-200 dark:divide-gray-800">
              <li v-for="item in items" :key="item.id">
                <UButton block color="gray" :variant="selected?.id === item.id ? 'soft' : 'ghost'"
                  class="justify-between py-3 text-left" :disabled="saving || searching"
                  :aria-pressed="selected?.id === item.id" @click="selectItem(item)">
                  <span>
                    <span class="block font-medium">{{ itemLabel(item) }}</span>
                    <span v-if="item.barcode" class="block text-xs text-gray-500">{{ item.barcode }}</span>
                  </span>
                  <span class="shrink-0 tabular-nums">{{ item.qty }} available</span>
                </UButton>
              </li>
            </ul>
          </UCard>

          <UCard>
            <template #header><h2 class="font-semibold">Adjust quantity</h2></template>
            <p v-if="!selected" class="text-sm text-gray-500">Select the item and size you want to adjust.</p>
            <form v-else class="space-y-4" @submit.prevent="save">
              <p class="font-medium">{{ itemLabel(selected) }}<span v-if="selected.barcode"> · {{ selected.barcode }}</span></p>
              <div class="grid grid-cols-2 gap-3">
                <UFormGroup label="Adjustment" required>
                  <USelect v-model="direction" :options="[{ label: 'Increase', value: 'increase' }, { label: 'Decrease', value: 'decrease' }]" :disabled="saving" />
                </UFormGroup>
                <UFormGroup label="Quantity" required :error="quantityError || undefined">
                  <UInput v-model="quantity" type="number" min="1" :max="maxQuantity" step="1" required :disabled="saving" />
                </UFormGroup>
              </div>
              <UFormGroup label="Reason" required>
                <UTextarea v-model="reason" placeholder="For example, damaged item or physical count correction" maxlength="250" :rows="2" required :disabled="saving" />
              </UFormGroup>
              <dl class="grid grid-cols-2 gap-3 rounded-lg bg-gray-50 p-3 tabular-nums dark:bg-gray-900">
                <div><dt class="text-sm text-gray-500">Available now</dt><dd class="text-lg font-semibold">{{ selected.qty }}</dd></div>
                <div><dt class="text-sm text-gray-500">After adjustment</dt><dd class="text-lg font-semibold">{{ afterQty ?? '—' }}</dd></div>
              </dl>
              <UButton type="submit" :disabled="!canSave" :loading="saving">Save adjustment</UButton>
            </form>
            <p v-if="saveError" role="alert" class="mt-3 text-sm text-red-600">{{ saveError }}</p>
            <p v-if="saved" role="status" class="mt-3 text-sm text-green-700 dark:text-green-400">{{ saved }}</p>
          </UCard>
        </div>

        <UCard>
          <template #header><h2 class="font-semibold">Recent adjustments</h2></template>
          <p v-if="historyLoading" role="status" class="text-sm text-gray-500">Loading adjustments…</p>
          <div v-else-if="historyError" class="flex items-center gap-3">
            <p role="alert" class="text-sm text-red-600">{{ historyError }}</p>
            <UButton size="xs" color="gray" @click="loadHistory">Retry</UButton>
          </div>
          <p v-else-if="!history.length" class="text-sm text-gray-500">No adjustments recorded for this company.</p>
          <div v-else class="overflow-x-auto">
            <table class="w-full text-left text-sm">
              <thead><tr class="text-gray-500">
                <th scope="col" class="px-2 pb-3">Date</th><th scope="col" class="px-2 pb-3">Item</th>
                <th scope="col" class="px-2 pb-3 text-right">Change</th><th scope="col" class="px-2 pb-3 text-right">Available qty</th>
                <th scope="col" class="px-2 pb-3">Reason</th>
              </tr></thead>
              <tbody class="divide-y divide-gray-200 dark:divide-gray-800">
                <tr v-for="row in history" :key="row.id">
                  <td class="whitespace-nowrap p-2">{{ dateFormat.format(new Date(row.createdAt)) }}</td>
                  <td class="p-2">{{ itemLabel(row.item) }}<span v-if="row.item.barcode" class="block text-xs text-gray-500">{{ row.item.barcode }}</span></td>
                  <td class="p-2 text-right tabular-nums">{{ row.delta > 0 ? '+' : '' }}{{ row.delta }}</td>
                  <td class="whitespace-nowrap p-2 text-right tabular-nums">{{ row.beforeQty }} → {{ row.afterQty }}</td>
                  <td class="break-words p-2">{{ row.reason }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </UCard>
      </template>
    </div>
  </UDashboardPanelContent>
</template>
