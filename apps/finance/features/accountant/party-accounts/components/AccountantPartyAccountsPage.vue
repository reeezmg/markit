<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query';
import { format, subDays } from 'date-fns';
import { computed, ref, watch } from 'vue';
import type { PartyStatement } from '../utils/party-statement';

type Party = { id: string; name: string; detail: string | null };
type PartyOption = { id: string; label: string; detail: string | null };
type Voucher = {
  journalDate: string; type: string; referenceNumber: string | null; notes: string | null; currency: string;
  lines: Array<{ id: string; account: { name: string }; description: string | null; amount: string | number; side: 'DEBIT' | 'CREDIT' }>;
};

const api = useAccountantApi();
const company = useCompanyScope();
const toast = useToast();
const endpoint = '/party-accounts';
const kinds = [
  { value: 'client', label: 'Client' }, { value: 'distributor', label: 'Distributor' },
  { value: 'investor', label: 'Investor' }, { value: 'user', label: 'User' }, { value: 'contact', label: 'Other contact' },
  { value: 'creditAccount', label: 'B2B credit account' },
];
const kind = ref('client');
const party = ref<PartyOption>();
const search = ref('');
const appliedSearch = ref('');
const alsoParty = ref<PartyOption>();
const includeOther = ref(false);
const otherKind = ref('distributor');
const otherSearch = ref('');
const appliedOtherSearch = ref('');
const page = ref(1);
const pageSize = ref('20');
const dateMode = ref('all');
const pageSizes = [3, 5, 10, 20, 30, 40].map(size => ({ label: size, value: size }));
const selectedDate = ref({ start: subDays(new Date(), 29), end: new Date() });
const voucher = ref<{ id: string; number: string }>();
const exporting = ref(false);
const scope = computed(() => ({ kind: kind.value, partyId: party.value?.id }));
const hasParty = computed(() => Boolean(api.companyId.value && party.value));
const statementScope = computed(() => ({
  ...scope.value,
  ...(alsoParty.value ? { alsoKind: otherKind.value, alsoPartyId: alsoParty.value.id } : {}),
}));
const period = computed(() => dateMode.value === 'range' ? {
  from: format(selectedDate.value.start, 'yyyy-MM-dd'), to: format(selectedDate.value.end, 'yyyy-MM-dd'),
} : {});
const criteria = computed(() => JSON.stringify({
  ...statementScope.value,
  ...period.value,
  pageSize: Number(pageSize.value),
}));
const lookupTerm = (value: string) => value.trim().slice(0, 100);

watch(search, (value, _, onCleanup) => {
  const timer = setTimeout(() => { appliedSearch.value = lookupTerm(value); }, 250);
  onCleanup(() => clearTimeout(timer));
});
watch([api.companyId, kind], () => {
  party.value = undefined;
  search.value = appliedSearch.value = '';
}, { flush: 'sync' });
watch([api.companyId, scope], () => {
  includeOther.value = false;
  otherKind.value = kind.value === 'client' ? 'distributor' : 'client';
  alsoParty.value = undefined;
  otherSearch.value = appliedOtherSearch.value = '';
}, { flush: 'sync' });
watch(otherKind, () => {
  alsoParty.value = undefined;
  otherSearch.value = appliedOtherSearch.value = '';
}, { flush: 'sync' });
watch(otherSearch, (value, _, onCleanup) => {
  const timer = setTimeout(() => { appliedOtherSearch.value = lookupTerm(value); }, 250);
  onCleanup(() => clearTimeout(timer));
});
function removeOtherParty() {
  includeOther.value = false;
  alsoParty.value = undefined;
  otherSearch.value = appliedOtherSearch.value = '';
}
watch(criteria, () => { page.value = 1; voucher.value = undefined; }, { flush: 'sync' });
watch(page, () => { voucher.value = undefined; });

const matches = useQuery({
  queryKey: ['accountant-v2', api.companyId, 'party-account-people', kind, appliedSearch] as const,
  queryFn: ({ queryKey }) => api.get<{ data: Party[]; more: boolean }>(endpoint + '/people', {
    query: { kind: queryKey[3], search: queryKey[4] },
  }),
  enabled: computed(() => Boolean(api.companyId.value)),
});
const partyOptions = computed(() => {
  if (lookupTerm(search.value) !== appliedSearch.value) return [];
  // The server has already matched names or identifiers against the normalized query.
  return (matches.data.value?.data ?? []).map(({ id, name, detail }) => ({
    id, label: name, detail, matchedQuery: search.value,
  }));
});
const searching = computed(() => matches.isFetching.value || lookupTerm(search.value) !== appliedSearch.value);
const otherMatches = useQuery({
  queryKey: ['accountant-v2', api.companyId, 'party-account-people', otherKind, appliedOtherSearch] as const,
  queryFn: ({ queryKey }) => api.get<{ data: Party[]; more: boolean }>(endpoint + '/people', {
    query: { kind: queryKey[3], search: queryKey[4] },
  }),
  enabled: computed(() => hasParty.value && includeOther.value && Boolean(otherKind.value)),
});
const otherOptions = computed(() => {
  if (lookupTerm(otherSearch.value) !== appliedOtherSearch.value) return [];
  return (otherMatches.data.value?.data ?? [])
    .filter(({ id }) => otherKind.value !== kind.value || id !== party.value?.id)
    .map(({ id, name, detail }) => ({ id, label: name, detail, matchedQuery: otherSearch.value }));
});
const searchingOther = computed(() => otherMatches.isFetching.value || lookupTerm(otherSearch.value) !== appliedOtherSearch.value);
const { data: statement, isFetching, isError, isPlaceholderData, refetch } = useQuery({
  queryKey: ['accountant-v2', api.companyId, 'party-account-statement', criteria, page] as const,
  queryFn: ({ queryKey }) => api.get<PartyStatement>(endpoint + '/statement', {
    query: { ...JSON.parse(queryKey[3]), page: queryKey[4] },
  }),
  enabled: hasParty,
  placeholderData: (previous, query) => query?.queryKey[1] === api.companyId.value
    && query.queryKey[3] === criteria.value ? previous : undefined,
});
const rows = computed(() => statement.value?.data ?? []);
const total = computed(() => statement.value?.total ?? 0);
const pageStart = computed(() => total.value ? (page.value - 1) * Number(pageSize.value) + 1 : 0);
const displayedRange = computed(() => isFetching.value ? `Loading page ${page.value}…`
  : total.value ? `Showing ${pageStart.value} to ${pageStart.value + rows.value.length - 1} of ${total.value.toLocaleString('en-IN')} entries` : '0 entries');
watch([total, isPlaceholderData], ([count, placeholder]) => {
  if (statement.value && !placeholder) page.value = Math.min(page.value, Math.max(1, Math.ceil(count / Number(pageSize.value))));
});
const { data: journal, isFetching: voucherLoading, isError: voucherError, refetch: loadVoucher } = useQuery({
  queryKey: ['accountant-v2', api.companyId, 'party-account-voucher', statementScope, computed(() => voucher.value?.id)] as const,
  queryFn: ({ queryKey }) => api.get<Voucher>(endpoint + '/voucher/' + encodeURIComponent(queryKey[4]!), { query: queryKey[3] }),
  enabled: computed(() => hasParty.value && Boolean(voucher.value)),
});

function openSavedEntry(saved: { id: string; entryNumber: string; status: string }) {
  if (saved.status === 'PUBLISHED') voucher.value = { id: saved.id, number: saved.entryNumber };
}

function setDateRange(range: { start?: Date | null; end?: Date | null } | null) {
  if (range?.start && range.end) selectedDate.value = { start: range.start, end: range.end };
}
function date(value: string) {
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(value));
}
function money(value: number | string, currency = statement.value?.currency || 'INR') {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(Number(value));
}
function netPosition(net: number) {
  if (Math.abs(net) < 0.005) return money(0);
  return `${money(Math.abs(net))} ${net > 0 ? 'receivable' : 'payable'}`;
}
function movement(value: number) {
  return value ? `${value > 0 ? '+' : '−'}${money(Math.abs(value))}` : '—';
}
const summary = computed(() => statement.value ? [
  { label: 'Closing receivable', value: money(statement.value.closing.receivable), icon: 'i-heroicons-arrow-down-left' },
  { label: 'Closing payable', value: money(statement.value.closing.payable), icon: 'i-heroicons-arrow-up-right' },
  { label: 'Closing net position', value: netPosition(statement.value.closing.receivable - statement.value.closing.payable), icon: 'i-heroicons-scale' },
] : []);
async function downloadStatement() {
  if (!statement.value || exporting.value) return;
  const companyId = api.companyId.value;
  const requested = criteria.value;
  const requestedPeriod = period.value;
  exporting.value = true;
  try {
    const snapshot = await api.get<PartyStatement>(endpoint + '/statement', { query: { ...JSON.parse(requested), export: 'all' } });
    const { createPartyStatementPdf } = await import('../utils/party-statement');
    const pdf = await createPartyStatementPdf(snapshot, requestedPeriod);
    if (companyId === api.companyId.value && requested === criteria.value) {
      const name = snapshot.party.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60);
      pdf.save(`statement-${name || 'party'}.pdf`);
    }
  } catch {
    toast.add({ title: 'Could not download the statement', color: 'red' });
  } finally {
    exporting.value = false;
  }
}
const numeric = (key: string, label: string) => ({ key, label, class: 'text-right' });
const columns = [
  { key: 'date', label: 'Date' }, { key: 'number', label: 'Voucher' }, { key: 'particulars', label: 'Particulars' },
  numeric('amount', 'Amount'), numeric('receivable', 'Receivable change'), numeric('payable', 'Payable change'), numeric('net', 'Running net'),
];
</script>

<template>
  <section class="min-w-0 space-y-4 pb-8" aria-label="Party accounts">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-xl font-semibold text-gray-900 dark:text-white">Party accounts</h1>
        <p v-if="company.companyId.value" class="text-sm text-gray-500">{{ company.companyName(company.companyId.value) }}</p>
      </div>
      <AccountantPartyEntryActions v-if="party" :company-id="api.companyId.value" :party="{ id: party.id, kind, label: party.label }"
        :also-party="alsoParty ? { id: alsoParty.id, kind: otherKind, label: alsoParty.label } : undefined"
        @saved="openSavedEntry" />
    </div>

    <UCard>
      <div class="grid items-start gap-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
        <UFormGroup label="Party type"><USelect v-model="kind" :options="kinds" /></UFormGroup>
        <UFormGroup label="Party">
          <USelectMenu v-model="party" v-model:query="search" :options="partyOptions" by="id" :loading="searching"
            searchable clear-search-on-close :search-attributes="['matchedQuery']" searchable-placeholder="Name or identifier"
            placeholder="Find a party" icon="i-heroicons-magnifying-glass">
            <template #label>
              <span class="truncate">{{ party?.label || 'Find a party' }}<span v-if="party?.detail" class="text-gray-500"> · {{ party.detail }}</span></span>
            </template>
            <template #option="{ option }">
              <span class="min-w-0"><span class="block truncate font-medium">{{ option.label }}</span>
                <span v-if="option.detail" class="block truncate text-xs text-gray-500">{{ option.detail }}</span></span>
            </template>
            <template #option-empty>{{ searching ? 'Searching…' : matches.isError.value ? 'Search failed' : 'No matching parties' }}</template>
            <template #empty>{{ searching ? 'Loading parties…' : matches.isError.value ? 'Search failed' : 'No parties available' }}</template>
          </USelectMenu>
          <p v-if="matches.isError.value" class="mt-1 text-sm text-red-600" role="alert">
            Could not load parties. <button type="button" class="underline" @click="matches.refetch()">Retry</button>
          </p>
          <p v-else-if="matches.data.value?.more" class="mt-1 text-xs text-gray-500">Showing 50 matches. Refine your search to find others.</p>
        </UFormGroup>
      </div>
      <div v-if="party" class="mt-4 border-t border-gray-200 pt-3 dark:border-gray-800">
        <UButton v-if="!includeOther" color="gray" variant="ghost" size="sm" icon="i-heroicons-link" @click="includeOther = true">
          Include another record for this party
        </UButton>
        <div v-else class="grid items-start gap-3 sm:grid-cols-[10rem_minmax(0,1fr)_auto]">
          <UFormGroup label="Second party type"><USelect v-model="otherKind" :options="kinds" /></UFormGroup>
          <UFormGroup label="Second record">
            <USelectMenu v-model="alsoParty" v-model:query="otherSearch" :options="otherOptions" by="id" :loading="searchingOther"
              searchable clear-search-on-close :search-attributes="['matchedQuery']" searchable-placeholder="Name or identifier"
              placeholder="Find a second record" icon="i-heroicons-magnifying-glass">
              <template #label>
                <span class="truncate">{{ alsoParty?.label || 'Find a second record' }}<span v-if="alsoParty?.detail" class="text-gray-500"> · {{ alsoParty.detail }}</span></span>
              </template>
              <template #option="{ option }">
                <span class="min-w-0"><span class="block truncate font-medium">{{ option.label }}</span>
                  <span v-if="option.detail" class="block truncate text-xs text-gray-500">{{ option.detail }}</span></span>
              </template>
              <template #option-empty>{{ searchingOther ? 'Searching…' : otherMatches.isError.value ? 'Search failed' : 'No matching records' }}</template>
              <template #empty>{{ searchingOther ? 'Loading records…' : otherMatches.isError.value ? 'Search failed' : 'No records available' }}</template>
            </USelectMenu>
            <p v-if="otherMatches.isError.value" class="mt-1 text-sm text-red-600" role="alert">
              Could not load records. <button type="button" class="underline" @click="otherMatches.refetch()">Retry</button>
            </p>
            <p v-else-if="otherMatches.data.value?.more" class="mt-1 text-xs text-gray-500">Showing 50 matches. Refine your search to find others.</p>
          </UFormGroup>
          <UButton color="gray" variant="ghost" class="justify-self-start sm:mt-6" @click="removeOtherParty">Remove second record</UButton>
        </div>
      </div>
    </UCard>

    <template v-if="party">
      <dl v-if="summary.length && !isError" class="grid gap-2 sm:grid-cols-3" aria-label="Closing trade balances">
        <div v-for="item in summary" :key="item.label"
          class="min-w-0 rounded-lg border border-gray-200 bg-white px-4 py-3 dark:border-gray-700 dark:bg-gray-900">
          <dt class="mb-1 flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
            <UIcon :name="item.icon" class="h-4 w-4 shrink-0" aria-hidden="true" />
            {{ item.label }}
          </dt>
          <dd class="break-words text-base font-semibold tabular-nums text-gray-900 dark:text-white">{{ item.value }}</dd>
        </div>
      </dl>

      <UCard :ui="{ header: { padding: 'p-4' }, body: { padding: '', base: 'divide-y divide-gray-200 dark:divide-gray-800' }, footer: { padding: 'p-4' } }">
        <template #header>
          <h2 class="mb-3 text-base font-semibold">Statement</h2>
          <div class="flex flex-wrap items-center gap-2">
            <USelect v-model="dateMode" :options="[{ value: 'all', label: 'All dates' }, { value: 'range', label: 'Date range' }]"
              class="w-32" aria-label="Statement date filter" />
            <UPopover v-if="dateMode === 'range'" :popper="{ placement: 'bottom-start' }" class="z-10">
              <UButton color="gray" variant="outline" icon="i-heroicons-calendar-days-20-solid">
                {{ format(selectedDate.start, 'd MMM, yyyy') }} – {{ format(selectedDate.end, 'd MMM, yyyy') }}
              </UButton>
              <template #panel="{ close }"><DatePicker :model-value="selectedDate" @update:model-value="setDateRange" @close="close" /></template>
            </UPopover>
            <p v-if="statement && dateMode === 'range'" class="basis-full text-xs text-gray-500">
              Opening receivable {{ money(statement.opening.receivable) }} · Opening payable {{ money(statement.opening.payable) }}
            </p>
          </div>
        </template>
        <div class="flex flex-wrap items-center gap-2 px-4 py-3">
          <span class="text-sm">Rows per page</span>
          <USelect v-model="pageSize" :options="pageSizes" aria-label="Rows per page" size="xs" class="w-20" />
          <UButton v-if="statement" class="ms-auto" color="gray" variant="outline" size="sm"
            icon="i-heroicons-arrow-down-tray" :loading="exporting" :disabled="isFetching || isError" @click="downloadStatement">
            Download PDF
          </UButton>
        </div>
        <div v-if="isError" class="p-5" role="alert">
          <p class="text-sm font-medium">Could not load the statement.</p>
          <UButton class="mt-3" color="gray" variant="outline" @click="refetch()">Retry</UButton>
        </div>
        <UTable v-else :columns="columns" :rows="rows" by="id" :loading="isFetching" :aria-busy="isFetching"
          :ui="{ th: { padding: 'px-3 py-2.5' }, td: { padding: 'px-3 py-2.5' } }"
          :progress="{ color: 'primary', animation: 'carousel' }" :empty-state="{ icon: 'i-heroicons-document-text', label: dateMode === 'range' ? 'No posted entries in this date range' : 'No posted entries for this party' }">
          <template #date-data="{ row }"><span class="whitespace-nowrap">{{ date(row.date) }}</span></template>
          <template #number-data="{ row }">
            <UButton variant="link" :padded="false" :aria-label="row.number ? 'View voucher ' + row.number : 'View voucher'" :disabled="isPlaceholderData"
              @click="voucher = { id: row.id, number: row.number }">
              <span class="max-w-36 truncate">{{ row.number || 'View' }}</span>
            </UButton>
            <span class="block whitespace-nowrap text-xs text-gray-500">{{ row.type }}</span>
            <div v-if="row.reference && row.reference.trim().toLowerCase() !== row.number.toLowerCase()"
              :title="row.reference" class="max-w-36 truncate text-xs text-gray-500">{{ row.reference }}</div>
          </template>
          <template #particulars-data="{ row }">
            <div :title="row.particulars || row.type" class="line-clamp-2 min-w-[10rem] max-w-72 whitespace-normal break-words leading-snug">
              {{ row.particulars || row.type }}
            </div>
          </template>
          <template #receivable-data="{ row }"><div class="whitespace-nowrap text-right tabular-nums">{{ movement(row.receivable) }}</div></template>
          <template #payable-data="{ row }"><div class="whitespace-nowrap text-right tabular-nums">{{ movement(row.payable) }}</div></template>
          <template #net-data="{ row }">
            <div class="whitespace-nowrap text-right tabular-nums">
              <div class="font-medium text-gray-900 dark:text-white">{{ money(Math.abs(row.net)) }}</div>
              <div v-if="Math.abs(row.net) >= 0.005" class="text-xs text-gray-500">{{ row.net > 0 ? 'Receivable' : 'Payable' }}</div>
            </div>
          </template>
          <template #amount-data="{ row }">
            <div class="whitespace-nowrap text-right tabular-nums">{{ money(row.amount) }}</div>
            <div v-if="row.unallocated" class="text-right text-xs text-gray-500">
              {{ money(Math.abs(row.unallocated)) }} unallocated {{ row.unallocated > 0 ? 'receipt' : 'payment' }}
            </div>
          </template>
        </UTable>
        <template v-if="statement && !isError" #footer>
          <div class="flex flex-wrap items-center justify-between gap-3">
            <span class="text-sm" role="status">{{ displayedRange }}</span>
            <UPagination v-if="total > Number(pageSize)" v-model="page" :page-count="Number(pageSize)" :total="total" :max="5"
              :ui="{ wrapper: 'flex items-center gap-1', rounded: '!rounded-full min-w-[32px] justify-center', default: { activeButton: { variant: 'outline' } } }" />
          </div>
        </template>
      </UCard>
      <UCard v-if="statement?.additionalBalances?.length && !isError"
        :ui="{ header: { padding: 'px-4 py-3' }, body: { padding: '' } }">
        <template #header><h2 class="text-sm font-semibold">Liability and capital balances</h2></template>
        <UTable :rows="statement.additionalBalances" by="id"
          :columns="[{ key: 'name', label: 'Account' }, { key: 'kind', label: 'Type' }, numeric('opening', 'Opening'), numeric('closing', 'Closing')]">
          <template #kind-data="{ row }">{{ row.kind === 'capital' ? 'Investor capital' : 'Liability' }}</template>
          <template #opening-data="{ row }"><span class="block text-right tabular-nums">{{ money(row.opening) }}</span></template>
          <template #closing-data="{ row }"><span class="block text-right tabular-nums">{{ money(row.closing) }}</span></template>
        </UTable>
      </UCard>
    </template>
    <UCard v-else>
      <div class="flex flex-col items-center gap-2 py-8 text-center">
        <UIcon name="i-heroicons-document-text" class="size-7 text-gray-400" aria-hidden="true" />
        <h2 class="text-sm font-semibold">Select a party to view its statement</h2>
      </div>
    </UCard>

    <AccountantModal :model-value="!!voucher" :title="voucher?.number || 'Voucher details'"
      @update:model-value="(open: boolean) => { if (!open) voucher = undefined }">
      <template #body>
        <p v-if="voucherLoading && !journal" class="text-sm" role="status">Loading voucher…</p>
        <div v-else-if="voucherError" class="space-y-2" role="alert">
          <p class="text-sm">Could not load this voucher.</p>
          <UButton color="gray" variant="outline" @click="loadVoucher()">Retry</UButton>
        </div>
        <div v-else-if="journal" class="space-y-4">
          <dl class="grid gap-3 text-sm sm:grid-cols-2">
            <div><dt class="text-gray-500">Voucher type</dt><dd>{{ journal.type }}</dd></div>
            <div><dt class="text-gray-500">Date</dt><dd>{{ date(journal.journalDate) }}</dd></div>
            <div><dt class="text-gray-500">Currency</dt><dd>{{ journal.currency }}</dd></div>
            <div v-if="journal.referenceNumber"><dt class="text-gray-500">Reference</dt><dd>{{ journal.referenceNumber }}</dd></div>
          </dl>
          <UTable :rows="journal.lines" :columns="[{ key: 'account', label: 'Account' }, numeric('debit', 'Debit'), numeric('credit', 'Credit')]">
            <template #account-data="{ row }">
              <div>{{ row.account.name }}</div>
              <div v-if="row.description" class="max-w-72 whitespace-normal text-xs text-gray-500">{{ row.description }}</div>
            </template>
            <template #debit-data="{ row }"><div class="text-right tabular-nums">{{ row.side === 'DEBIT' ? money(row.amount, journal.currency) : '—' }}</div></template>
            <template #credit-data="{ row }"><div class="text-right tabular-nums">{{ row.side === 'CREDIT' ? money(row.amount, journal.currency) : '—' }}</div></template>
          </UTable>
          <dl v-if="journal.notes" class="text-sm"><dt class="text-gray-500">Internal note</dt><dd class="whitespace-pre-wrap break-words">{{ journal.notes }}</dd></dl>
        </div>
      </template>
    </AccountantModal>
  </section>
</template>
