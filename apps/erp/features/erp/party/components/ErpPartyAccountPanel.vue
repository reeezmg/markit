<script setup lang="ts">
import { Tab, TabGroup, TabList, TabPanel, TabPanels } from '@headlessui/vue'
import { useQuery } from '@tanstack/vue-query'
import { format, subDays } from 'date-fns'
import AccountantPartyEntryActions from '~/apps/finance/features/accountant/party-accounts/components/AccountantPartyEntryActions.vue'
import type { PartyStatement } from '~/apps/finance/features/accountant/party-accounts/utils/party-statement'
import { billingErrorMessage } from '~/apps/erp/features/erp/billing/shared/utils/billing-error'

type Voucher = {
  type: string
  journalDate: string
  referenceNumber?: string
  notes?: string
  currency: string
  lines: { id: string; side: 'DEBIT' | 'CREDIT'; account: { name: string }; description?: string; amount: number | string }[]
}

const props = defineProps<{
  party: { id: string; companyId: string; kind: 'client' | 'distributor' | 'user' | 'other' | 'investor'; name: string }
  typeLabel: string
  companyName: string
}>()
const emit = defineEmits<{ close: [] }>()
const company = useCompanyScope()
const title = ref<HTMLElement>()
onMounted(() => title.value?.focus())

const page = ref(1)
const selectedTab = ref(0)
const activityOpened = ref(false)
const tabs = ['Statement', 'Activity'] as const
const pageSize = ref(20)
const balancePage = ref(1)
const balancePageSize = 10
const dateMode = ref('all')
const dateRange = ref({ start: subDays(new Date(), 29), end: new Date() })
const voucher = ref<{ id: string; number: string }>()
const identity = computed(() => ({
  kind: props.party.kind === 'other' ? 'contact' : props.party.kind,
  partyId: props.party.id,
}))
const period = computed(() => dateMode.value === 'range' ? {
  from: format(dateRange.value.start, 'yyyy-MM-dd'),
  to: format(dateRange.value.end, 'yyyy-MM-dd'),
} : {})
const statementCriteria = computed(() => ({ ...identity.value, ...period.value, pageSize: pageSize.value }))
const headers = (companyId: string) => ({ 'x-company-id': companyId, 'x-company-filter': companyId })
const {
  data: statement, isFetching, isError, error, refetch, isPlaceholderData,
} = useQuery({
  queryKey: ['accountant-v2', computed(() => props.party.companyId), 'erp-party-statement', statementCriteria, page] as const,
  queryFn: ({ queryKey: [, companyId, , criteria, currentPage], signal }) =>
    company.fetch<PartyStatement>('/api/accountant/party-accounts/statement', {
      headers: headers(companyId), query: { ...criteria, page: currentPage }, signal,
    }),
  placeholderData: (previous, request) => request?.queryKey[1] === props.party.companyId &&
    JSON.stringify(request.queryKey[3]) === JSON.stringify(statementCriteria.value) ? previous : undefined,
  enabled: computed(() => selectedTab.value === 0),
  staleTime: 0,
  gcTime: 0,
  retry: false,
})
const {
  data: journal, isFetching: voucherLoading, isError: voucherError, error: voucherFailure, refetch: loadVoucher,
} = useQuery({
  queryKey: ['accountant-v2', computed(() => props.party.companyId), 'erp-party-voucher', identity, computed(() => voucher.value?.id)] as const,
  queryFn: ({ queryKey: [, companyId, , query, voucherId], signal }) =>
    company.fetch<Voucher>('/api/accountant/party-accounts/voucher/' + encodeURIComponent(voucherId!), { headers: headers(companyId), query, signal }),
  enabled: computed(() => !!voucher.value),
  staleTime: 0,
  gcTime: 0,
  retry: false,
})

watch(statementCriteria, () => { page.value = 1; balancePage.value = 1; voucher.value = undefined }, { flush: 'sync' })
watch(page, () => { voucher.value = undefined })
const rows = computed(() => statement.value?.data ?? [])
const total = computed(() => statement.value?.total ?? 0)
watch([total, isPlaceholderData], ([count, placeholder]) => {
  if (statement.value && !placeholder) page.value = Math.min(page.value, Math.max(1, Math.ceil(count / pageSize.value)))
})
const first = computed(() => rows.value.length ? (page.value - 1) * pageSize.value + 1 : 0)
const balances = computed(() => statement.value?.additionalBalances ?? [])
const balanceRows = computed(() => balances.value.slice((balancePage.value - 1) * balancePageSize, balancePage.value * balancePageSize))

function setDateRange(range: { start?: Date | null; end?: Date | null } | null) {
  if (range?.start && range.end) dateRange.value = { start: range.start, end: range.end }
}
const displayDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' })
const date = (value: string) => displayDate.format(new Date(value))
const money = (value: number | string, currency = statement.value?.currency || 'INR') =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(Number(value))
const movement = (value: number) => value ? `${value < 0 ? '−' : '+'}${money(Math.abs(value))}` : '—'
const balanceLabel = (value: number) => Math.abs(value) < 0.005 ? '' : value > 0 ? 'Receivable' : 'Payable'
const summary = computed(() => {
  if (!statement.value) return []
  const { receivable, payable } = statement.value.closing
  const net = receivable - payable
  return [
    { label: 'Closing trade receivable', amount: money(receivable), icon: 'i-heroicons-arrow-down-left' },
    { label: 'Closing trade payable', amount: money(payable), icon: 'i-heroicons-arrow-up-right' },
    { label: 'Closing trade net', amount: money(Math.abs(net)), detail: balanceLabel(net), icon: 'i-heroicons-scale' },
  ]
})
const numeric = (key: string, label: string) => ({ key, label, class: 'text-right', rowClass: 'text-right tabular-nums' })
const columns = [
  { key: 'date', label: 'Date' }, { key: 'number', label: 'Voucher' }, { key: 'particulars', label: 'Particulars' },
  numeric('amount', 'Amount'), numeric('receivable', 'Receivable change'),
  numeric('payable', 'Payable change'), numeric('net', 'Running trade net'),
]
const balanceColumns = [
  { key: 'name', label: 'Account' }, { key: 'kind', label: 'Type' },
  numeric('opening', 'Opening'), numeric('closing', 'Closing'),
]
const voucherColumns = [{ key: 'account', label: 'Account' }, numeric('debit', 'Debit'), numeric('credit', 'Credit')]
const tableUi = { th: { padding: 'px-3 py-2.5' }, td: { padding: 'px-3 py-2.5' } }
const paginationUi = { rounded: '!rounded-full min-w-8 justify-center', default: { activeButton: { variant: 'outline' as const } } }
function selectTab(index: number) {
  selectedTab.value = index
  if (index === 1) {
    activityOpened.value = true
    voucher.value = undefined
  }
}

function openSavedEntry(saved: { id: string; entryNumber: string; status: string }) {
  if (saved.status === 'PUBLISHED') voucher.value = { id: saved.id, number: saved.entryNumber }
}
</script>

<template>
  <section class="min-w-0 w-full flex-1 overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900"
    aria-label="Party account" @keydown.esc="!$event.defaultPrevented && !voucher && emit('close')">
    <header class="flex items-center justify-between gap-3 border-b border-gray-200 bg-gray-50 px-4 py-4 dark:border-gray-800 dark:bg-gray-800/50">
      <div class="flex min-w-0 items-center gap-3">
        <UAvatar :alt="party.name" size="md" />
        <div class="min-w-0">
          <h2 ref="title" tabindex="-1" class="truncate text-base font-semibold">{{ party.name }}</h2>
          <p class="truncate text-xs text-gray-500 dark:text-gray-400">{{ typeLabel }} · {{ companyName }}</p>
        </div>
      </div>
      <UButton icon="i-heroicons-x-mark" color="gray" variant="ghost" aria-label="Close party account" @click="emit('close')" />
    </header>
    <TabGroup as="div" :selected-index="selectedTab" @change="selectTab">
      <TabList class="flex gap-3 border-b border-gray-200 px-4 dark:border-gray-800" aria-label="Party account views">
        <Tab v-for="tab in tabs" :key="tab" v-slot="{ selected }" as="template">
          <button type="button" class="border-b-2 px-3 py-3 text-sm font-medium focus-visible:outline-primary-500"
            :class="selected ? 'border-primary-500 text-primary-600 dark:text-primary-400' : 'border-transparent text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'">
            {{ tab }}
          </button>
        </Tab>
      </TabList>
      <TabPanels>
        <TabPanel :unmount="false">
          <div class="min-w-0 space-y-4 p-3 sm:p-4 lg:max-h-[75vh] lg:overflow-y-auto">
            <div class="flex flex-wrap items-center gap-2">
              <USelect v-model="dateMode" :options="[{ value: 'all', label: 'All dates' }, { value: 'range', label: 'Date range' }]"
                aria-label="Statement date filter" class="w-32" />
              <UPopover v-if="dateMode === 'range'" :popper="{ placement: 'bottom-start' }">
                <UButton color="gray" variant="outline" icon="i-heroicons-calendar-days">
                  {{ format(dateRange.start, 'd MMM yyyy') }} – {{ format(dateRange.end, 'd MMM yyyy') }}
                </UButton>
                <template #panel="{ close }">
                  <DatePicker :model-value="dateRange" @update:model-value="setDateRange" @close="close" />
                </template>
              </UPopover>
              <AccountantPartyEntryActions :company-id="party.companyId"
                :party="{ id: party.id, kind: identity.kind, label: party.name }"
                :active="selectedTab === 0" class="ms-auto" @saved="openSavedEntry" />
            </div>
            <div v-if="isError" class="space-y-3" role="alert">
              <UAlert color="red" title="Could not load the party account" :description="billingErrorMessage(error)" />
              <UButton color="gray" variant="outline" label="Retry" @click="refetch()" />
            </div>
            <template v-else>
              <dl v-if="summary.length" class="grid gap-2 sm:grid-cols-3" aria-label="Closing trade balances">
                <div v-for="item in summary" :key="item.label" class="min-w-0 rounded-lg border border-gray-200 px-3 py-3 dark:border-gray-800">
                  <dt class="flex items-center gap-2 text-xs font-medium text-gray-500 dark:text-gray-400">
                    <UIcon :name="item.icon" class="h-4 w-4 shrink-0" aria-hidden="true" />{{ item.label }}
                  </dt>
                  <dd class="mt-1 break-words text-base font-semibold tabular-nums">{{ item.amount }}</dd>
                  <dd v-if="item.detail" class="text-xs text-gray-500">{{ item.detail }}</dd>
                </div>
              </dl>
              <UCard :ui="{ body: { padding: '' }, footer: { padding: 'p-3' } }">
                <div class="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 px-3 py-2.5 dark:border-gray-800">
                  <div class="flex items-center gap-2 text-sm">
                    <label for="party-statement-page-size">Rows per page</label>
                    <USelect id="party-statement-page-size" v-model.number="pageSize" size="xs" :options="[5, 10, 20, 30, 50]" />
                  </div>
                  <p v-if="statement && dateMode === 'range'" class="text-xs text-gray-500">
                    Opening trade receivable {{ money(statement.opening.receivable) }} · Opening trade payable {{ money(statement.opening.payable) }}
                  </p>
                </div>
                <UTable :columns="columns" :rows="rows" by="id" aria-label="Posted party entries" :loading="isFetching" :aria-busy="isFetching"
                  :ui="tableUi" :empty-state="{ icon: 'i-heroicons-document-text', label: 'No posted entries in this period' }">
                  <template #date-data="{ row }">{{ date(row.date) }}</template>
                  <template #particulars-data="{ row }">
                    <span class="block min-w-32 max-w-56 whitespace-normal" :title="row.particulars || row.type">{{ row.particulars || row.type }}</span>
                  </template>
                  <template #number-data="{ row }">
                    <UButton variant="link" :padded="false" :disabled="isPlaceholderData"
                      :aria-label="row.number ? 'View voucher ' + row.number : 'View voucher'"
                      @click="voucher = { id: row.id, number: row.number }">{{ row.number || 'View' }}</UButton>
                    <span class="block whitespace-nowrap text-xs text-gray-500">{{ row.type }}</span>
                    <span v-if="row.reference && row.reference !== row.number" class="block max-w-32 truncate text-xs text-gray-500" :title="row.reference">
                      {{ row.reference }}
                    </span>
                  </template>
                  <template #amount-data="{ row }">
                    {{ money(row.amount) }}
                    <span v-if="row.unallocated" class="block text-xs text-gray-500">
                      {{ money(Math.abs(row.unallocated)) }} unallocated {{ row.unallocated > 0 ? 'receipt' : 'payment' }}
                    </span>
                  </template>
                  <template #receivable-data="{ row }">{{ movement(row.receivable) }}</template>
                  <template #payable-data="{ row }">{{ movement(row.payable) }}</template>
                  <template #net-data="{ row }">
                    <span class="font-medium">{{ money(Math.abs(row.net)) }}</span>
                    <span v-if="balanceLabel(row.net)" class="block text-xs text-gray-500">{{ balanceLabel(row.net) }}</span>
                  </template>
                </UTable>
                <template #footer>
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <p class="text-sm text-gray-500" role="status">
                      {{ isFetching ? 'Loading statement…' : first ? `Showing ${first} to ${first + rows.length - 1} of ${total} entries` : '0 entries' }}
                    </p>
                    <UPagination v-if="total > pageSize" v-model="page" :page-count="pageSize" :total="total" :max="5" :ui="paginationUi" />
                  </div>
                </template>
              </UCard>
              <UCard v-if="balances.length" :ui="{ header: { padding: 'px-3 py-2.5' }, body: { padding: '' }, footer: { padding: 'p-3' } }">
                <template #header><h4 class="text-sm font-semibold">Liability and capital balances</h4></template>
                <UTable :columns="balanceColumns" :rows="balanceRows" by="id" :ui="tableUi">
                  <template #kind-data="{ row }">{{ row.kind === 'capital' ? 'Investor capital' : 'Liability' }}</template>
                  <template #opening-data="{ row }">{{ money(row.opening) }}</template>
                  <template #closing-data="{ row }">{{ money(row.closing) }}</template>
                </UTable>
                <template v-if="balances.length > balancePageSize" #footer>
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <p class="text-sm text-gray-500" role="status">
                      Showing {{ (balancePage - 1) * balancePageSize + 1 }} to {{ Math.min(balancePage * balancePageSize, balances.length) }} of {{ balances.length }} balances
                    </p>
                    <UPagination v-model="balancePage" :page-count="balancePageSize" :total="balances.length" :max="5" :ui="paginationUi" />
                  </div>
                </template>
              </UCard>
            </template>
          </div>
        </TabPanel>
        <TabPanel :unmount="false">
          <ErpPartyActivity v-if="activityOpened" :party="party" :active="selectedTab === 1" />
        </TabPanel>
      </TabPanels>
    </TabGroup>

    <UModal :model-value="!!voucher" :ui="{ width: 'sm:max-w-2xl' }" @update:model-value="!$event && (voucher = undefined)">
      <UCard>
        <template #header>
          <div class="flex items-center justify-between gap-2">
            <h3 class="font-semibold">{{ voucher?.number || 'Voucher details' }}</h3>
            <UButton icon="i-heroicons-x-mark" color="gray" variant="ghost" aria-label="Close voucher" @click="voucher = undefined" />
          </div>
        </template>
        <div v-if="voucherError" class="space-y-3" role="alert">
          <UAlert color="red" title="Could not load the voucher" :description="billingErrorMessage(voucherFailure)" />
          <UButton color="gray" label="Retry" @click="loadVoucher()" />
        </div>
        <p v-else-if="voucherLoading" role="status">Loading voucher…</p>
        <div v-else-if="journal" class="max-h-[65vh] space-y-3 overflow-auto">
          <p class="text-sm text-gray-500">{{ journal.type }} · {{ date(journal.journalDate) }}<template v-if="journal.referenceNumber"> · {{ journal.referenceNumber }}</template></p>
          <p v-if="journal.notes" class="whitespace-pre-wrap text-sm">{{ journal.notes }}</p>
          <UTable :columns="voucherColumns" :rows="journal.lines" by="id" :ui="tableUi">
            <template #account-data="{ row }">
              {{ row.account.name }}<span v-if="row.description" class="block whitespace-normal text-xs text-gray-500">{{ row.description }}</span>
            </template>
            <template #debit-data="{ row }">{{ row.side === 'DEBIT' ? money(row.amount, journal.currency) : '—' }}</template>
            <template #credit-data="{ row }">{{ row.side === 'CREDIT' ? money(row.amount, journal.currency) : '—' }}</template>
          </UTable>
        </div>
      </UCard>
    </UModal>
  </section>
</template>
