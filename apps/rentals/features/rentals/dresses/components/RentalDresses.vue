<script setup lang="ts">
import JsBarcode from 'jsbarcode'
import { rentalDepreciationDraft } from '../../../../utils/rental-fee-depreciation'
import { isRentalPageSize, rentalPageSizes } from '../../../../utils/rental-table-settings'
import type { RentalDressSelection } from '../utils/rental-dress-selection'

const { companyId, link, preferredAccount, allows } = useRentalsWorkspace()
const route = useRoute()
const router = useRouter()
const userId = useAuth().session.value?.id
const storageKey = userId ? `markit:rental-dresses-table:v1:${userId}:${companyId}` : ''
const canEditCatalog = computed(() => allows('rentals.dresses.manage', 'viewProducts', 'editProducts'))
const canSeeInventory = computed(() => allows('rentals.dresses.view'))
const setup = ref(false)
const pageSize = ref('5')
const sortColumn = ref('label')
const sortDirection = ref<'asc' | 'desc'>('asc')
const filter = ref('')
const draftFilter = ref('')
const filtersOpen = ref(false)
const statusOptions = [{ label: 'All conditions', value: '' }, { label: 'Out', value: 'OUT' }, ...rentalConditionOptions]
const inventoryColumns = [
  { key: 'barcode', label: 'Barcode', sortable: true }, { key: 'condition', label: 'Status' },
  { key: 'rental_fee', label: 'Rental fee', sortable: true, class: 'text-right' },
  { key: 'deposit', label: 'Deposit', sortable: true, class: 'text-right' },
]
const columnOptions = computed(() => canSeeInventory.value ? inventoryColumns : inventoryColumns.slice(0, 1))
const visibleColumns = ref(inventoryColumns.map(column => column.key))
const columnSelection = computed({
  get: () => columnOptions.value.filter(column => visibleColumns.value.includes(column.key)).map(column => column.key),
  set: values => {
    visibleColumns.value = values
    if (!values.includes(sortColumn.value)) { sortColumn.value = 'label'; sortDirection.value = 'asc' }
  },
})
const columns = computed<{ key: string; label: string; sortable?: boolean; class?: string }[]>(() => [
  { key: 'details', label: '', class: 'w-12' }, { key: 'label', label: 'Dress', sortable: true },
  ...columnOptions.value.filter(column => columnSelection.value.includes(column.key)),
  ...(canSeeInventory.value ? [{ key: 'actions', label: '', class: 'w-12' }] : []),
])
const sort = computed({
  get: () => ({ column: sortColumn.value, direction: sortDirection.value }),
  set: value => {
    sortColumn.value = columns.value.some(column => column.key === value?.column && column.sortable) ? (value.column ?? 'label') : 'label'
    sortDirection.value = value?.direction === 'desc' ? 'desc' : 'asc'
  },
})
const { data, status, error, refresh, search, page, appliedSearch, applySearch } = useRentalTable<{
  rows: RentalDressSelection[]; hasMore: boolean; total: number
}>('dress-list', { pageSize, sort: sortColumn, direction: sortDirection, filter }, { liveSearch: true })
const rows = computed(() => data.value?.rows ?? [])
const total = computed(() => data.value?.total ?? 0)
const pageFrom = computed(() => rows.value.length ? (page.value - 1) * Number(pageSize.value) + 1 : 0)
const pageTo = computed(() => rows.value.length ? pageFrom.value + rows.value.length - 1 : 0)
const paginationUi = { wrapper: 'flex items-center gap-1', rounded: '!rounded-full min-w-[32px] justify-center', default: { activeButton: { variant: 'outline' as const } } }
const selectedId = ref('')
const selectedRow = shallowRef<RentalDressSelection>()
const currentDress = computed(() => rows.value.find(row => row.id === selectedId.value) ?? selectedRow.value)
const canReset = computed(() => !!(search.value || filter.value || route.query.q !== undefined || page.value !== 1 ||
  pageSize.value !== '5' || sortColumn.value !== 'label' || sortDirection.value !== 'asc' || columnSelection.value.length !== columnOptions.value.length))
function resetTable() {
  search.value = ''
  applySearch()
  filter.value = ''
  pageSize.value = '5'
  sortColumn.value = 'label'
  sortDirection.value = 'asc'
  visibleColumns.value = inventoryColumns.map(column => column.key)
  page.value = 1
  if (route.query.q !== undefined) {
    const query = { ...route.query }
    delete query.q
    void router.replace({ path: route.path, query, hash: route.hash })
  }
}
function selectDress(row: RentalDressSelection) {
  selectedRow.value = row
  selectedId.value = row.id
}
async function closeDress() {
  const id = selectedId.value
  selectedRow.value = undefined
  selectedId.value = ''
  await nextTick()
  if (!selectedId.value) (document.getElementById(`dress-row-${id}`) ?? document.getElementById('dress-list-search'))?.focus()
}
watch([appliedSearch, filter, sortColumn, sortDirection, pageSize], () => {
  selectedId.value = ''
  selectedRow.value = undefined
})
watch(() => route.query.q, value => {
  search.value = typeof value === 'string' ? value.slice(0, 128) : ''
  applySearch()
})
watch(status, state => {
  if (state === 'success' && !rows.value.length && page.value > 1) page.value = 1
})
let storageReady = false
onMounted(() => {
  if (!storageKey) return
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}') ?? {}
    if (Array.isArray(saved.columns)) {
      visibleColumns.value = inventoryColumns.filter(column => saved.columns.includes(column.key)).map(column => column.key)
    }
    if (isRentalPageSize(Number(saved.pageSize))) pageSize.value = String(saved.pageSize)
    if (columns.value.some(column => column.key === saved.sort && column.sortable)) sortColumn.value = saved.sort
    sortDirection.value = saved.direction === 'desc' ? 'desc' : 'asc'
    if (canSeeInventory.value && statusOptions.some(option => option.value === saved.filter)) filter.value = saved.filter
    if (route.query.q === undefined && typeof saved.search === 'string') search.value = saved.search.slice(0, 128)
    applySearch()
    if (route.query.q === undefined && Number.isInteger(saved.page) && saved.page >= 1 && saved.page <= 10000) page.value = saved.page
  } catch { /* Keep defaults when browser storage is unavailable. */ }
  storageReady = true
})
watch(() => ({ search: appliedSearch.value, filter: filter.value, page: page.value, pageSize: pageSize.value,
  sort: sortColumn.value, direction: sortDirection.value, columns: visibleColumns.value }), value => {
  if (!storageReady) return
  try { localStorage.setItem(storageKey, JSON.stringify(value)) } catch { /* Browser storage is optional. */ }
})
const { search: catalogSearch, rows: matches, status: searching, find, clear, error: catalogError } = useRentalLookup('catalog')
const { save, busy, error: saveError } = useRentalSave()
const added = ref('')
const printError = ref('')
const catalog = ref<any>()
const form = reactive({ barcode: '', rentalFee: '', deposit: '0', purchaseCost: '', depreciation: rentalDepreciationDraft() })
const selected = ref<RentalDressSelection>()
const action = ref('')
const update = reactive({ condition: '', amount: '', kind: 'CLEANING',
  expenseAccountId: '', paymentAccountId: '', notes: '' })
const dialog = computed({ get: () => !!action.value, set: value => { if (!value) action.value = '' } })

function pick(item: any) {
  catalog.value = item
  form.purchaseCost = item.purchase_cost
  clear()
}

async function register() {
  if (!catalog.value) return
  const result = await save<{ barcode: string }>({ action: 'register', catalogItemId: catalog.value.id, ...form })
  if (!result) return
  added.value = result.barcode
  form.barcode = ''
  setup.value = false
  await refresh()
}

function open(row: RentalDressSelection, operation: string) {
  selected.value = row
  saveError.value = ''
  action.value = operation
  Object.assign(update, { condition: row.condition ?? '',
    amount: '', kind: 'CLEANING', expenseAccountId: preferredAccount('careExpense'), paymentAccountId: preferredAccount('carePayment'), notes: '' })
}

async function changeDress() {
  const id = selected.value?.id
  if (!id || !await save({ action: action.value, id, ...update })) return
  action.value = ''
  await refresh()
}

watch(setup, visible => { if (visible) saveError.value = '' })

function print(barcode: string, label: string) {
  printError.value = ''
  try {
    const element = document.createElement('div')
    const name = document.createElement('p')
    name.textContent = label
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    JsBarcode(svg, barcode, { format: 'CODE128', height: 46, margin: 6, displayValue: true })
    element.append(name, svg)
    printRentalElement(element, barcode)
  } catch (failure: any) { printError.value = failure.message }
}

function dressActions(row: RentalDressSelection) {
  return [[
    { label: 'Print barcode', icon: 'i-heroicons-printer', click: () => print(row.barcode, row.label) },
    ...(canEditCatalog.value ? [{ label: 'Edit dress', icon: 'i-heroicons-pencil-square', to: link('/rentals/dresses/edit/' + row.id) }] : []),
    ...(!row.is_out && allows('rentals.dresses.manage') ? [{ label: 'Condition', click: () => open(row, 'condition') }] : []),
    ...(allows('rentals.dresses.cost') ? [{ label: 'Record cost', click: () => open(row, 'cost') }] : []),
  ]]
}
</script>

<template>
  <section class="space-y-4 pb-24">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-xl font-semibold">Dresses</h1>
      <div v-if="canSeeInventory" class="flex flex-wrap gap-2">
        <UButton v-if="!setup && allows('rentals.dresses.manage')" color="gray" @click="setup = true">Link existing product</UButton>
        <UButton v-if="canEditCatalog" icon="i-heroicons-plus" :to="link('/rentals/dresses/add')">Add dress</UButton>
      </div>
    </header>
    <UCard v-if="setup">
      <template #header><h2 class="font-semibold">Link an existing product</h2></template>
      <form class="mb-4 max-w-xl space-y-2" @submit.prevent="find">
        <UFormGroup label="Catalog product" required>
          <div class="flex gap-2">
            <UInput v-model="catalogSearch" placeholder="Product name, variant, size or catalog barcode" class="min-w-0 flex-1" maxlength="128" />
            <UButton type="submit" color="gray" :loading="searching === 'pending'" :disabled="busy">Find</UButton>
          </div>
        </UFormGroup>
        <p v-if="catalogError" role="alert" class="text-sm text-red-600">{{ rentalErrorText(catalogError) }}</p>
        <p v-if="matches && !matches.length" class="text-sm text-gray-500">No products found. <NuxtLink :to="link('/products')" class="underline">Open Products</NuxtLink></p>
        <div v-if="matches?.length" class="max-h-40 space-y-1 overflow-y-auto">
          <UButton v-for="item in matches" :key="item.id" type="button" color="gray" variant="soft" block :disabled="busy"
            @click="pick(item)">{{ item.label }} {{ item.barcode }}</UButton>
        </div>
        <p v-if="catalog" class="text-sm font-medium">{{ catalog.label }}</p>
      </form>
      <form class="space-y-4" @submit.prevent="register">
        <fieldset :disabled="busy" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <UFormGroup label="Dress barcode" help="Leave blank to generate a barcode.">
            <UInput v-model="form.barcode" placeholder="Unique to this piece" maxlength="64" />
          </UFormGroup>
          <UFormGroup label="Purchase cost" required><UInput v-model="form.purchaseCost" type="number" min="0" step="0.01" required /></UFormGroup>
          <UFormGroup label="Default rental fee" required><UInput v-model="form.rentalFee" type="number" min="0" step="0.01" required /></UFormGroup>
          <UFormGroup label="Default deposit" required><UInput v-model="form.deposit" type="number" min="0" step="0.01" required /></UFormGroup>
          <RentalDepreciationFields v-model="form.depreciation" :fee="form.rentalFee" class="sm:col-span-2 lg:col-span-4" />
        </fieldset>
        <UAlert v-if="saveError" color="red" :description="saveError" />
        <div class="flex justify-end gap-2">
          <UButton color="gray" :disabled="busy" @click="setup = false">Cancel</UButton>
          <UButton type="submit" :disabled="!catalog" :loading="busy">Register dress</UButton>
        </div>
      </form>
    </UCard>
    <p v-if="added" role="status" class="text-sm text-green-700 dark:text-green-400">Dress registered with barcode {{ added }}.</p>
    <UAlert v-if="printError" color="red" :description="printError" />
    <UCard class="w-full" :ui="{
      divide: 'divide-y divide-gray-200 dark:divide-gray-700',
      header: { padding: 'px-4 py-5 sm:px-6' },
      body: { padding: '', base: 'divide-y divide-gray-200 dark:divide-gray-700' },
      footer: { padding: 'p-4' },
    }">
      <template #header>
        <UInput id="dress-list-search" v-model="search" icon="i-heroicons-magnifying-glass-20-solid"
          aria-label="Search dresses" placeholder="Dress name or barcode" class="w-full sm:w-64"
          maxlength="128" @keydown.enter.prevent="applySearch" />
      </template>
      <div class="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <div class="flex items-center gap-1.5">
          <span class="text-sm">Rows per page:</span>
          <USelect v-model="pageSize" :options="rentalPageSizes.map(size => ({ label: String(size), value: String(size) }))"
            aria-label="Rows per page" class="w-20" size="xs" />
        </div>
        <div class="flex flex-wrap items-center gap-1.5">
          <USelectMenu v-model="columnSelection" :options="columnOptions.map(column => ({ label: column.label, value: column.key }))" value-attribute="value" multiple>
            <UButton type="button" color="gray" size="xs" icon="i-heroicons-view-columns">Columns</UButton>
          </USelectMenu>
          <UButton v-if="canSeeInventory" type="button" color="gray" size="xs" icon="i-heroicons-funnel"
            @click="draftFilter = filter; filtersOpen = true">
            {{ filter ? statusOptions.find(option => option.value === filter)?.label : 'Filters' }}
          </UButton>
          <UButton type="button" color="gray" size="xs" icon="i-heroicons-arrow-path" :disabled="!canReset" @click="resetTable">Reset</UButton>
        </div>
      </div>
      <div v-if="!currentDress" class="min-w-0">
        <div v-if="error && status !== 'pending'" class="space-y-3 p-4">
          <UAlert color="red" title="Could not load dresses" :description="rentalErrorText(error)" />
          <UButton color="gray" @click="refresh()">Retry</UButton>
        </div>
        <UTable v-else v-model:sort="sort" sort-mode="manual" by="id" :columns="columns" :rows="rows"
          :loading="status === 'pending'" @select="selectDress"
          :empty-state="{ icon: 'i-heroicons-tag', label: appliedSearch || filter ? 'No dresses match these filters.' : 'No dresses yet.' }">
          <template #details-data="{ row }">
            <UButton type="button" color="gray" variant="ghost" size="xs" icon="i-heroicons-chevron-down"
              :aria-label="'Open ' + row.label" @click.stop="selectDress(row)" />
          </template>
          <template #label-data="{ row }">
            <button :id="'dress-row-' + row.id" type="button" class="text-left font-medium text-primary-600 hover:underline dark:text-primary-400"
              @click.stop="selectDress(row)">{{ row.label }}</button>
          </template>
          <template #barcode-data="{ row }"><span class="font-mono text-xs">{{ row.barcode }}</span></template>
          <template #condition-data="{ row }">
            <UBadge :color="row.is_out ? 'primary' : 'gray'" variant="soft">
              {{ row.is_out ? 'Out' : rentalConditionOptions.find(option => option.value === row.condition)?.label }}
            </UBadge>
          </template>
          <template #rental_fee-data="{ row }"><div class="text-right tabular-nums">{{ rentalMoney(row.rental_fee, row.currency) }}</div></template>
          <template #deposit-data="{ row }"><div class="text-right tabular-nums">{{ rentalMoney(row.deposit, row.currency) }}</div></template>
          <template #actions-data="{ row }">
            <div @click.stop>
              <UDropdown :items="dressActions(row)" :popper="{ placement: 'bottom-end', strategy: 'fixed' }">
                <UButton type="button" size="xs" color="gray" variant="ghost" icon="i-heroicons-ellipsis-horizontal" :aria-label="'Actions for ' + row.barcode" />
              </UDropdown>
            </div>
          </template>
        </UTable>
      </div>
      <template v-if="!currentDress && !error" #footer>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p class="text-sm" aria-live="polite">{{ status === 'pending' ? 'Loading dresses…' : `Showing ${pageFrom} to ${pageTo} of ${total} results` }}</p>
          <UPagination v-if="total" v-model="page" :page-count="Number(pageSize)" :total="total" :ui="paginationUi" />
        </div>
      </template>
    </UCard>
    <div v-if="currentDress" class="dress-split flex min-w-0 flex-col items-start gap-4 lg:flex-row">
      <aside class="w-full shrink-0 overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 lg:w-72" aria-label="Dress list">
        <div class="max-h-48 divide-y divide-gray-200 overflow-auto dark:divide-gray-800 lg:max-h-[65vh]">
          <div v-for="row in rows" :key="row.id" class="flex items-center gap-1 p-1.5"
            :class="row.id === selectedId ? 'bg-primary-50 dark:bg-primary-950' : 'hover:bg-gray-50 dark:hover:bg-gray-800/60'">
            <button type="button" class="min-w-0 flex-1 rounded p-2.5 text-left" :aria-current="row.id === selectedId ? 'true' : undefined"
              @click="selectDress(row)">
              <span class="block truncate text-sm font-medium">{{ row.label }}</span>
              <span class="block truncate font-mono text-xs text-gray-500">{{ row.barcode }}</span>
            </button>
            <UDropdown v-if="canSeeInventory" :items="dressActions(row)" :popper="{ placement: 'bottom-end', strategy: 'fixed' }">
              <UButton type="button" size="xs" color="gray" variant="ghost" icon="i-heroicons-ellipsis-horizontal" :aria-label="'Actions for ' + row.barcode" />
            </UDropdown>
          </div>
        </div>
        <div v-if="total > Number(pageSize)" class="border-t border-gray-200 p-3 dark:border-gray-800">
          <UPagination v-model="page" :page-count="Number(pageSize)" :total="total" :max="3" :ui="paginationUi" />
        </div>
      </aside>
      <RentalDressDetailPanel :key="currentDress.id" :dress="currentDress" class="w-full min-w-0 flex-1" @close="closeDress" />
    </div>
    <UModal v-model="filtersOpen">
      <UCard>
        <template #header><h2 class="font-semibold">Filter dresses</h2></template>
        <form class="space-y-4" @submit.prevent="filter = draftFilter; filtersOpen = false">
          <UFormGroup label="Status"><USelect v-model="draftFilter" :options="statusOptions" /></UFormGroup>
          <div class="flex justify-end gap-2">
            <UButton type="button" color="gray" @click="filtersOpen = false">Cancel</UButton>
            <UButton type="submit">Apply filters</UButton>
          </div>
        </form>
      </UCard>
    </UModal>
    <UModal v-model="dialog" :prevent-close="busy">
      <UCard v-if="selected">
        <template #header><h2 class="font-semibold">{{ action === 'condition' ? 'Update condition' : 'Record paid cost' }}</h2></template>
        <form class="space-y-4" @submit.prevent="changeDress">
          <p class="text-sm">{{ selected.label }} · {{ selected.barcode }}</p>
          <fieldset :disabled="busy" class="space-y-3">
            <UFormGroup v-if="action === 'condition'" label="Condition"><USelect v-model="update.condition" :options="rentalConditionOptions" /></UFormGroup>
            <template v-else>
              <UFormGroup label="Cost type"><USelect v-model="update.kind" :options="[{value:'CLEANING',label:'Cleaning'},{value:'REPAIR',label:'Repair'}]" /></UFormGroup>
              <UFormGroup label="Amount" required><UInput v-model="update.amount" type="number" min="0.01" step="0.01" required /></UFormGroup>
              <RentalAccountField v-model="update.expenseAccountId" label="Expense account" :types="['EXPENSE','OTHER_EXPENSE']" />
              <RentalAccountField v-model="update.paymentAccountId" label="Paid from" :types="['CASH','BANK']" />
              <UFormGroup label="Notes"><UTextarea v-model="update.notes" maxlength="500" /></UFormGroup>
            </template>
          </fieldset>
          <UAlert v-if="saveError" color="red" :description="saveError" />
          <div class="flex justify-end gap-2">
            <UButton color="gray" :disabled="busy" @click="dialog = false">Cancel</UButton>
            <UButton type="submit" :loading="busy">Save</UButton>
          </div>
        </form>
      </UCard>
    </UModal>
  </section>
</template>

<style scoped>
.dress-split { animation: dress-split-in 180ms ease-out both; }
@keyframes dress-split-in { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .dress-split { animation: none; } }
</style>
