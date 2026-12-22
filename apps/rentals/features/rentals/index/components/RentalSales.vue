<script setup lang="ts">
import { format } from 'date-fns'
import type { RentalOrderPage, RentalOrderSummary } from '../utils/rental-detail'
import { isRentalSort, rentalColumnKeys, rentalPageSizes, rentalPaymentMethods, rentalStatus, rentalStatusOptions, rentalTableDefaults, rentalTableSettings } from '../../../../utils/rental-table-settings'

const { companyId, currency, get, link, allows } = useRentalsWorkspace()
const route = useRoute()
const router = useRouter()
const userId = useAuth().session.value?.id
const storageKey = userId ? `markit:rentals-table:v1:${userId}:${companyId}` : ''
const criteria = reactive<Record<keyof typeof rentalTableDefaults, string>>({
  ...rentalTableDefaults, filter: rentalStatus(route.query.filter) ?? 'all',
})
const visibleColumnKeys = ref<string[]>([...rentalColumnKeys])
const draftMethod = ref('')
const filtersOpen = ref(false)
const preferencesOpen = ref(false)
const { data, status, error, refresh, search, page, appliedSearch, applySearch } = useRentalTable<RentalOrderPage>('orders', toRefs(criteria))
const selectedRow = shallowRef<RentalOrderSummary>()
const exportSelection = ref<RentalOrderSummary[]>([])
const selectedId = computed(() => selectedRow.value?.id ?? '')
let storageReady = false
const notice = ref('')
const canViewSales = computed(() => allows('rentals.sales.view'))
const canExport = computed(() => allows('rentals.sales.view', 'exportErpReports'))
const exportBusy = ref(false)
const exportError = ref('')
const methods = [{ label: 'All methods', value: '' }, ...rentalPaymentMethods]
const summaryCards = [
  { label: 'Total paid', key: 'total', method: '', icon: 'i-heroicons-banknotes' },
  { label: 'Cash', key: 'cash', method: 'Cash', icon: 'i-heroicons-currency-rupee' },
  { label: 'Card', key: 'card', method: 'Card', icon: 'i-heroicons-credit-card' },
  { label: 'UPI', key: 'upi', method: 'UPI', icon: 'i-heroicons-device-phone-mobile' },
  { label: 'Other', key: 'other', method: 'Other', icon: 'i-heroicons-clock' },
] as const
const paginationUi = { wrapper: 'flex items-center gap-1', rounded: '!rounded-full min-w-[32px] justify-center', default: { activeButton: { variant: 'outline' as const } } }
const hasFilters = computed(() => !!(criteria.from || criteria.to || criteria.method || criteria.filter !== 'all'))
const dateRange = computed<{ start: Date; end: Date }>({
  get: () => {
    const today = rentalLocalDue(0).slice(0, 10)
    return {
      start: new Date(`${criteria.from || today}T00:00:00`),
      end: new Date(`${criteria.to || today}T00:00:00`),
    }
  },
  set: range => {
    if (!range?.start || !range?.end) return
    criteria.from = format(range.start, 'yyyy-MM-dd')
    criteria.to = format(range.end, 'yyyy-MM-dd')
  },
})
const dateLabel = computed(() => criteria.from && criteria.to
  ? `${format(dateRange.value.start, 'd MMM, yyyy')} – ${format(dateRange.value.end, 'd MMM, yyyy')}`
  : 'All dates')
const dateMode = computed({
  get: () => criteria.from && criteria.to ? 'range' : 'all',
  set: mode => {
    const today = rentalLocalDue(0).slice(0, 10)
    criteria.from = criteria.to = mode === 'range' ? today : ''
  },
})
const loading = computed(() => status.value === 'pending')
const rows = computed(() => data.value?.rows ?? [])
const pageTotal = computed(() => data.value?.total ?? 0)
const pageFrom = computed(() => rows.value.length ? (page.value - 1) * Number(criteria.pageSize) + 1 : 0)
const pageTo = computed(() => rows.value.length ? pageFrom.value + rows.value.length - 1 : 0)
const selectedOrder = computed(() => rows.value.find(row => row.id === selectedId.value) ?? selectedRow.value)
const availableColumns = computed(() => [
  { key: 'details', label: '', class: 'w-12' },
  { key: 'receipt', label: 'Receipt', sortable: true }, { key: 'issued', label: 'Issued', sortable: true },
  { key: 'customer', label: 'Customer', sortable: true }, { key: 'due', label: 'Due', sortable: true },
  ...(canViewSales.value ? [{ key: 'payment_method', label: 'Payment' }, { key: 'paid', label: 'Paid', class: 'text-right', sortable: true }] : []),
  { key: 'deposit_held', label: 'Deposit held', class: 'text-right', sortable: true },
  { key: 'status', label: 'Return status' }, { key: 'actions', label: '', class: 'w-12' },
])
const columns = computed(() => availableColumns.value.filter(column =>
  !rentalColumnKeys.some(key => key === column.key) || visibleColumnKeys.value.includes(column.key)))
const columnOptions = computed(() => availableColumns.value.filter(column => rentalColumnKeys.some(key => key === column.key))
  .map(column => ({ label: column.label, value: column.key })))
const selectedColumns = computed({
  get: () => visibleColumnKeys.value.filter(key => columnOptions.value.some(option => option.value === key)),
  set: keys => {
    visibleColumnKeys.value = [...visibleColumnKeys.value.filter(key => !columnOptions.value.some(option => option.value === key)), ...keys]
    if (criteria.sort !== 'receipt' && !visibleColumnKeys.value.includes(criteria.sort)) criteria.sort = ''
  },
})
const sort = computed<{ column: string; direction: 'asc' | 'desc' }>({
  get: () => ({ column: criteria.sort, direction: criteria.direction === 'asc' ? 'asc' : 'desc' }),
  set: value => {
    criteria.sort = isRentalSort(value?.column) ? value.column : ''
    criteria.direction = value?.direction === 'asc' ? 'asc' : 'desc'
  },
})
const canReset = computed(() => hasFilters.value || !!search.value || !!appliedSearch.value || page.value !== 1 ||
  criteria.pageSize !== rentalTableDefaults.pageSize || !!criteria.sort || visibleColumnKeys.value.length !== rentalColumnKeys.length)
function openFilters() {
  draftMethod.value = criteria.method
  filtersOpen.value = true
}
function applyFilters() {
  criteria.method = draftMethod.value
  filtersOpen.value = false
}
function reset() {
  Object.assign(criteria, rentalTableDefaults)
  visibleColumnKeys.value = [...rentalColumnKeys]
  search.value = ''
  applySearch()
  page.value = 1
  const { q, filter, ...query } = route.query
  if (q !== undefined || filter !== undefined) void router.replace({ path: route.path, query, hash: route.hash })
}
function settled(message: string) {
  notice.value = message
  void refresh()
}
async function download(format: 'pdf' | 'excel') {
  if (!canExport.value || exportBusy.value) return
  exportError.value = ''
  exportBusy.value = true
  const query = { ...criteria, q: appliedSearch.value, pageSize: 40 }
  const exportColumns = columns.value.filter(column => column.label)
  try {
    const exported = [...exportSelection.value]
    if (!exported.length) {
      let next = 1
      let result: RentalOrderPage
      do {
        result = await get<RentalOrderPage>('orders', { ...query, page: next++ })
        exported.push(...result.rows)
      } while (result.hasMore && result.rows.length)
    }
    const { exportDocumentTable } = await import('~/apps/erp/features/erp/shared/utils/erp-document-export.client')
    await exportDocumentTable(format, 'Rentals', exportColumns, exported, (row: RentalOrderSummary, key) => {
      switch (key) {
        case 'receipt': return `RENT-${row.number}`
        case 'issued': return rentalDate(row.issued_at)
        case 'due': return rentalDate(row.due_at)
        case 'customer': return [row.customer_name, row.customer_phone].filter(Boolean).join(' · ')
        case 'status': return row.overdue ? 'Overdue' : Number(row.outstanding) ? `${row.outstanding} of ${row.pieces} out` : 'Returned'
        case 'payment_method': return row.payment_method ?? ''
        case 'paid': return Number(row.paid || 0)
        case 'deposit_held': return Number(row.deposit_held || 0)
        default: return ''
      }
    })
  } catch (failure) {
    exportError.value = rentalErrorText(failure)
  } finally {
    exportBusy.value = false
  }
}
function selectOrder(row: RentalOrderSummary) {
  selectedRow.value = row
}
async function closeDetails() {
  const id = selectedId.value
  selectedRow.value = undefined
  await nextTick()
  if (selectedRow.value) return
  const target = document.getElementById(`rental-row-${id}`) ?? document.getElementById('rental-list-search')
  target?.focus({ preventScroll: true })
}
function receiptActions(id: string) {
  const receipt = '/rentals/receipt/' + id
  return [[
    { label: 'Open receipt', icon: 'i-heroicons-document-text', to: link(receipt) },
    { label: 'Print receipt', icon: 'i-heroicons-printer', to: link(receipt, { action: 'print' }) },
    { label: 'Send receipt', icon: 'i-heroicons-paper-airplane', to: link(receipt, { action: 'send' }) },
    { label: 'Download receipt', icon: 'i-heroicons-arrow-down-tray', to: link(receipt, { action: 'download' }) },
  ]]
}
watch([appliedSearch, page, ...Object.values(toRefs(criteria))], () => { notice.value = ''; exportSelection.value = [] })
watch(search, (_, __, onCleanup) => {
  if (search.value.trim() === appliedSearch.value) return
  const timer = setTimeout(applySearch, 250)
  onCleanup(() => clearTimeout(timer))
})
watch([status, rows], ([state, currentRows]) => {
  if (state !== 'success') return
  if (!currentRows.length && page.value > 1) page.value = 1
})
watch(() => route.query.filter, value => {
  criteria.filter = rentalStatus(value) ?? 'all'
  if (selectedRow.value) closeDetails()
})
watch(() => route.query.q, value => {
  search.value = typeof value === 'string' ? value.slice(0, 128) : ''
  applySearch()
})
onMounted(() => {
  if (!storageKey) return
  let value: unknown
  try { value = JSON.parse(localStorage.getItem(storageKey) ?? 'null') } catch { /* Browser storage is optional. */ }
  const { search: savedSearch, page: savedPage, columns: savedColumns, ...saved } = rentalTableSettings(value, canViewSales.value)
  Object.assign(criteria, saved, route.query.filter === undefined ? {} : { filter: rentalStatus(route.query.filter) ?? 'all' })
  visibleColumnKeys.value = savedColumns
  if (route.query.q === undefined) search.value = savedSearch
  applySearch()
  page.value = route.query.q === undefined && route.query.filter === undefined ? savedPage : 1
  storageReady = true
})
watch(() => ({ ...criteria, search: appliedSearch.value, page: page.value, columns: visibleColumnKeys.value }), value => {
  if (!storageReady) return
  try { localStorage.setItem(storageKey, JSON.stringify(value)) } catch { /* Browser storage is optional. */ }
})
</script>

<template>
  <section class="space-y-4 pb-24">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-xl font-semibold">Rentals</h1>
      <UButton v-if="allows('rentals.sales.view', 'rentals.sales.checkout')" :to="link('/rentals/new')" icon="i-heroicons-plus">New rental</UButton>
    </header>
    <nav aria-label="Rental status" class="flex flex-wrap gap-1 border-b border-gray-200 dark:border-gray-700">
      <NuxtLink v-for="option in rentalStatusOptions" :key="option.value"
        :to="{ path: route.path, query: { ...route.query, filter: option.value }, hash: route.hash }"
        custom v-slot="{ href, navigate }">
        <a :href="href" :aria-current="criteria.filter === option.value ? 'page' : undefined" @click="navigate"
          class="border-b-2 px-4 py-3 text-sm font-medium transition-colors"
          :class="criteria.filter === option.value ? 'border-primary-500 text-primary-600 dark:text-primary-400' : 'border-transparent text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'">
          {{ option.label }}
        </a>
      </NuxtLink>
    </nav>
    <p v-if="notice" role="status" class="text-sm text-green-700 dark:text-green-400">{{ notice }}</p>
    <UAlert v-if="exportError" color="red" title="Could not download rentals" :description="exportError" />
    <div v-if="canViewSales" class="grid grid-cols-2 gap-3 sm:grid-cols-5" aria-label="Rental payments">
      <button v-for="card in summaryCards" :key="card.key" type="button" :aria-pressed="criteria.method === card.method"
        class="min-w-0 rounded-lg border px-4 py-3 text-left transition-all focus-visible:outline-primary-500"
        :class="criteria.method === card.method
          ? 'border-primary-500 bg-primary-50 ring-2 ring-primary-400 dark:border-primary-400 dark:bg-primary-950'
          : 'border-gray-200 bg-white hover:border-gray-400 dark:border-gray-700 dark:bg-gray-900 dark:hover:border-gray-500'"
        @click="criteria.method = criteria.method === card.method ? '' : card.method">
        <span class="mb-1 flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
          <UIcon :name="card.icon" class="size-4 shrink-0" />{{ card.label }}
        </span>
        <span class="block truncate text-base font-semibold text-gray-900 dark:text-white">
          {{ loading ? '…' : error ? '—' : rentalMoney(data?.payments?.[card.key], currency) }}
        </span>
      </button>
    </div>
    <UCard class="w-full" :ui="{
      divide: 'divide-y divide-gray-200 dark:divide-gray-700',
      header: { padding: 'px-4 py-5 sm:px-6' },
      body: { padding: '', base: 'divide-y divide-gray-200 dark:divide-gray-700' },
      footer: { padding: 'p-4' },
    }">
      <template #header>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex w-full flex-wrap items-center gap-3 sm:w-auto">
            <USelect v-model="dateMode" :options="[{ label: 'All dates', value: 'all' }, { label: 'Date range', value: 'range' }]"
              aria-label="Rental issue date filter" class="w-32" />
            <UPopover v-if="dateMode === 'range'" :popper="{ placement: 'bottom-start' }">
              <UButton type="button" icon="i-heroicons-calendar-days-20-solid" :aria-label="`Issue date range: ${dateLabel}`">
                {{ dateLabel }}
              </UButton>
              <template #panel="{ close }">
                <DatePicker v-model="dateRange" @close="close" />
              </template>
            </UPopover>
            <UInput id="rental-list-search" v-model="search" icon="i-heroicons-magnifying-glass-20-solid" aria-label="Search rentals"
              placeholder="Receipt, customer or barcode" maxlength="128" class="w-full sm:w-52" @keydown.enter.prevent="applySearch" />
          </div>
          <UPopover :popper="{ placement: 'bottom-end' }" class="ml-auto">
            <button type="button" class="flex items-center gap-2 rounded-md py-1 text-sm focus-visible:outline-primary-500" aria-label="Deposit breakdown">
              <span class="text-gray-500 dark:text-gray-400">Deposits held</span>
              <span class="font-semibold tabular-nums text-gray-900 dark:text-white">{{ loading ? '…' : error ? '—' : rentalMoney(data?.deposit_held, currency) }}</span>
              <UIcon name="i-heroicons-chevron-down" class="size-4 text-gray-400" />
            </button>
            <template #panel>
              <dl v-if="!loading && !error" class="w-64 space-y-2 p-3 text-sm">
                <div class="flex justify-between gap-2"><dt>Deposits collected</dt><dd>{{ rentalMoney(data?.deposits, currency) }}</dd></div>
                <div class="flex justify-between gap-2"><dt>Deposits held</dt><dd>{{ rentalMoney(data?.deposit_held, currency) }}</dd></div>
                <div class="flex justify-between gap-2"><dt>Rentals awaiting refunds</dt><dd>{{ data?.refunds_pending ?? 0 }}</dd></div>
              </dl>
              <p v-else class="p-3 text-sm">{{ loading ? 'Loading deposits…' : 'Deposit breakdown unavailable.' }}</p>
            </template>
          </UPopover>
        </div>
      </template>
      <div class="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <div class="flex items-center gap-1.5">
          <span class="text-sm">Rows per page:</span>
          <USelect v-model="criteria.pageSize" :options="rentalPageSizes.map(size => ({ label: String(size), value: String(size) }))"
            aria-label="Rows per page" class="w-20" size="xs" />
        </div>
        <div class="flex flex-wrap items-center gap-1.5">
          <UButton v-if="allows('rentals.sales.view', 'rentals.preferences.edit')" type="button" color="gray" size="xs" icon="i-heroicons-cog-6-tooth" @click="preferencesOpen = true">Preference</UButton>
          <USelectMenu v-model="selectedColumns" :options="columnOptions" value-attribute="value" multiple>
            <UButton type="button" color="gray" size="xs" icon="i-heroicons-view-columns">Columns</UButton>
          </USelectMenu>
          <UDropdown v-if="canExport" :items="[[{ label: 'Excel', click: () => download('excel') }, { label: 'PDF', click: () => download('pdf') }]]">
            <UButton color="gray" size="xs" trailing icon="i-heroicons-arrow-down-tray" :loading="exportBusy" :disabled="exportBusy || loading || !pageTotal">{{ exportSelection.length ? `Download (${exportSelection.length})` : 'Download' }}</UButton>
          </UDropdown>
          <UButton v-if="canViewSales" color="gray" size="xs" icon="i-heroicons-funnel" @click="openFilters">{{ criteria.method ? `Filters · ${criteria.method}` : 'Filters' }}</UButton>
          <UButton color="gray" size="xs" icon="i-heroicons-arrow-path" :disabled="!canReset" @click="reset">Reset</UButton>
        </div>
      </div>
      <div v-if="!selectedOrder" class="min-w-0">
          <div v-if="error && !loading" class="space-y-3 p-4">
            <UAlert color="red" title="Could not load rentals" :description="rentalErrorText(error)" />
            <UButton color="gray" @click="refresh()">Retry</UButton>
          </div>
          <UTable v-else v-model:sort="sort" sort-mode="manual" by="id" :columns="columns" :rows="rows" :loading="loading"
            :model-value="canExport ? exportSelection : undefined" @update:model-value="exportSelection = $event" @select="selectOrder"
            :empty-state="{ icon: 'i-heroicons-document-text', label: appliedSearch || hasFilters ? 'No rentals match these filters.' : 'No rentals yet.' }">
            <template #details-data="{ row }">
              <UButton color="gray" variant="ghost" size="xs" icon="i-heroicons-chevron-down" :aria-label="`Open RENT-${row.number}`" @click.stop="selectOrder(row)" />
            </template>
            <template #receipt-data="{ row }">
              <button :id="`rental-row-${row.id}`" type="button" class="rounded text-left font-medium text-primary-600 hover:underline dark:text-primary-400"
                @click.stop="selectOrder(row)">
                RENT-{{ row.number }}
              </button>
            </template>
            <template #issued-data="{ row }">{{ rentalDate(row.issued_at) }}</template>
            <template #customer-data="{ row }">{{ row.customer_phone || row.customer_name }}<div v-if="row.customer_phone" class="text-xs text-gray-500">{{ row.customer_name }}</div></template>
            <template #due-data="{ row }">{{ rentalDate(row.due_at) }}</template>
            <template #payment_method-data="{ row }">{{ row.payment_method || 'Recorded payment' }}</template>
            <template #paid-data="{ row }"><div class="text-right tabular-nums">{{ rentalMoney(row.paid, row.currency) }}</div></template>
            <template #deposit_held-data="{ row }"><div class="text-right tabular-nums">{{ rentalMoney(row.deposit_held, row.currency) }}</div></template>
            <template #status-data="{ row }">
              <UBadge :color="row.overdue ? 'red' : Number(row.outstanding) ? 'primary' : 'gray'" variant="soft">
                {{ Number(row.outstanding) ? row.outstanding + ' of ' + row.pieces + ' out' : 'Returned' }}
              </UBadge>
              <div v-if="row.overdue" class="mt-1 text-xs text-red-600 dark:text-red-400">Overdue</div>
              <div v-if="Number(row.refund_pending)" class="mt-1 text-xs text-gray-500">Refund pending</div>
            </template>
            <template #actions-data="{ row }">
              <div @click.stop>
                <UDropdown :key="row.id" :items="receiptActions(row.id)" :popper="{ placement: 'bottom-end', strategy: 'fixed' }">
                  <UButton size="xs" color="gray" variant="ghost" icon="i-heroicons-ellipsis-horizontal"
                    :aria-label="`Receipt actions for RENT-${row.number}`" />
                </UDropdown>
              </div>
            </template>
          </UTable>
      </div>
      <template v-if="!selectedOrder && !error" #footer>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p class="text-sm" aria-live="polite">{{ loading ? 'Loading rentals…' : `Showing ${pageFrom} to ${pageTo} of ${pageTotal} results` }}</p>
          <UPagination v-if="pageTotal" v-model="page" :page-count="Number(criteria.pageSize)" :total="pageTotal" :ui="paginationUi" />
        </div>
      </template>
    </UCard>
      <div v-if="selectedOrder" key="detail" class="rental-detail-view flex min-w-0 flex-col items-start gap-4 lg:flex-row">
      <aside class="w-full shrink-0 overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 lg:w-72"
        aria-label="Rental list">
        <div v-if="error" class="space-y-2 p-3">
          <p role="alert" class="text-sm text-red-600 dark:text-red-400">{{ rentalErrorText(error) }}</p>
          <UButton color="gray" size="xs" @click="refresh()">Retry</UButton>
        </div>
        <div v-else class="max-h-48 divide-y divide-gray-200 overflow-auto dark:divide-gray-800 lg:max-h-[65vh]">
          <div v-for="row in rows" :key="row.id" class="flex items-center gap-1 p-1.5"
            :class="selectedId === row.id ? 'bg-primary-50 dark:bg-primary-950' : 'hover:bg-gray-50 dark:hover:bg-gray-800/60'">
            <button type="button" class="min-w-0 flex-1 rounded p-2.5 text-left focus-visible:outline-primary-500"
              :aria-current="selectedId === row.id ? 'true' : undefined" @click="selectOrder(row)">
              <span class="block truncate text-sm font-medium">RENT-{{ row.number }}</span>
              <span class="block truncate text-xs text-gray-500 dark:text-gray-400">{{ row.customer_name }}</span>
              <span class="block text-xs">
                <template v-if="canViewSales">{{ rentalMoney(row.paid, row.currency) }} · </template>
                {{ row.overdue ? 'Overdue' : Number(row.outstanding) ? `${row.outstanding} of ${row.pieces} out` : 'Returned' }}
              </span>
            </button>
            <UDropdown :items="receiptActions(row.id)" :popper="{ placement: 'bottom-end', strategy: 'fixed' }">
              <UButton size="xs" color="gray" variant="ghost" icon="i-heroicons-ellipsis-horizontal"
                :aria-label="`Receipt actions for RENT-${row.number}`" />
            </UDropdown>
          </div>
        </div>
        <div v-if="pageTotal > Number(criteria.pageSize)" class="border-t border-gray-200 p-3 dark:border-gray-800">
          <UPagination v-model="page" :page-count="Number(criteria.pageSize)" :total="pageTotal" :max="3" :ui="paginationUi" />
        </div>
      </aside>
      <RentalDetailPanel :key="selectedOrder.id" class="rental-view-panel" :order="selectedOrder" @close="closeDetails" @settled="settled" />
      </div>
    <UModal v-model="filtersOpen">
      <UCard>
        <template #header><h2 class="font-semibold">Filter rentals</h2></template>
        <form class="space-y-4" @submit.prevent="applyFilters">
          <UFormGroup label="Payment method"><USelect v-model="draftMethod" :options="methods" /></UFormGroup>
          <div class="flex justify-end gap-2">
            <UButton type="button" color="gray" @click="filtersOpen = false">Cancel</UButton>
            <UButton type="submit">Apply filters</UButton>
          </div>
        </form>
      </UCard>
    </UModal>
    <RentalPreferencesDrawer v-model="preferencesOpen" />
  </section>
</template>

<style scoped>
.rental-detail-view {
  animation: rental-view-in 180ms ease-out both;
}
.rental-view-panel {
  animation: rental-panel-in 220ms ease-out both;
}
@keyframes rental-view-in {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes rental-panel-in {
  from { transform: translateX(1rem); }
  to { transform: translateX(0); }
}
@media (prefers-reduced-motion: reduce) {
  .rental-detail-view,
  .rental-view-panel {
    animation: none;
  }
}
</style>
