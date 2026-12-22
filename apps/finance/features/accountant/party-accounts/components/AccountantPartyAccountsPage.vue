<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query';
import { format, subDays } from 'date-fns';
import { computed, ref, watch } from 'vue';
import type { PartyStatement } from '../utils/party-statement';

type Party = { id: string; name: string; detail: string | null };
const entryKinds = {
  RECEIVABLE: { label: 'Add receivable', balance: 'receivable', offset: 'offsets', offsetLabel: 'Balancing account' },
  PAYABLE: { label: 'Add payable', balance: 'payable', offset: 'offsets', offsetLabel: 'Balancing account' },
  RECEIVE: { label: 'Receive money', balance: 'receivable', offset: 'money', offsetLabel: 'Receive into' },
  PAY: { label: 'Pay money', balance: 'payable', offset: 'money', offsetLabel: 'Pay from' },
} as const;
type EntryDirection = keyof typeof entryKinds;
type LedgerOption = { id: string; name: string; code: string | null };
type BalanceEntry = {
  direction: EntryDirection; requestId: string; date: string; reference: string; notes: string;
  amount: number | string; accountId: string; offsetAccountId: string; recipient: 'primary' | 'secondary';
};
type Voucher = {
  journalDate: string; type: string; referenceNumber: string | null; notes: string | null; currency: string;
  lines: Array<{ id: string; account: { name: string }; description: string | null; amount: string | number; side: 'DEBIT' | 'CREDIT' }>;
};

const api = useAccountantApi();
const company = useCompanyScope();
const toast = useToast();
const canFinance = await useStaffPermission('finance');
const canDraft = computed(() => canFinance('finance.journals.edit'));
const canPost = computed(() => canFinance('finance.journals.post'));
const canAdd = computed(() => canFinance('finance.journals.view') && (canDraft.value || canPost.value));
const endpoint = '/party-accounts';
const kinds = [
  { value: 'client', label: 'Client' }, { value: 'distributor', label: 'Distributor' },
  { value: 'investor', label: 'Investor' }, { value: 'user', label: 'User' }, { value: 'contact', label: 'Other contact' },
  { value: 'creditAccount', label: 'B2B credit account' },
];
const kind = ref('client');
const party = ref<{ id: string; label: string }>();
const search = ref('');
const appliedSearch = ref('');
const alsoParty = ref<{ id: string; label: string }>();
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
const entry = ref<BalanceEntry>();
const savingEntry = ref(false);
const scope = computed(() => ({ kind: kind.value, partyId: party.value?.id }));
const hasParty = computed(() => Boolean(api.companyId.value && party.value));
const statementScope = computed(() => ({
  ...scope.value,
  ...(alsoParty.value ? { alsoKind: otherKind.value, alsoPartyId: alsoParty.value.id } : {}),
}));
watch([api.companyId, statementScope], () => { entry.value = undefined; }, { flush: 'sync' });
const period = computed(() => dateMode.value === 'range' ? {
  from: format(selectedDate.value.start, 'yyyy-MM-dd'), to: format(selectedDate.value.end, 'yyyy-MM-dd'),
} : {});
const criteria = computed(() => JSON.stringify({
  ...statementScope.value,
  ...period.value,
  pageSize: Number(pageSize.value),
}));

watch(search, (value, _, onCleanup) => {
  const timer = setTimeout(() => { appliedSearch.value = value.trim(); }, 250);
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
  const timer = setTimeout(() => { appliedOtherSearch.value = value.trim(); }, 250);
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
  const options = (matches.data.value?.data ?? []).map(({ id, name, detail }) => ({ id, label: detail ? `${name} (${detail})` : name }));
  if (party.value && !options.some(option => option.id === party.value?.id)) options.unshift(party.value);
  return options;
});
const otherMatches = useQuery({
  queryKey: ['accountant-v2', api.companyId, 'party-account-people', otherKind, appliedOtherSearch] as const,
  queryFn: ({ queryKey }) => api.get<{ data: Party[]; more: boolean }>(endpoint + '/people', {
    query: { kind: queryKey[3], search: queryKey[4] },
  }),
  enabled: computed(() => hasParty.value && includeOther.value && Boolean(otherKind.value)),
});
const otherOptions = computed(() => {
  const options = (otherMatches.data.value?.data ?? [])
    .filter(({ id }) => otherKind.value !== kind.value || id !== party.value?.id)
    .map(({ id, name, detail }) => ({ id, label: detail ? `${name} (${detail})` : name }));
  if (alsoParty.value && !options.some(option => option.id === alsoParty.value?.id)) options.unshift(alsoParty.value);
  return options;
});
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
  : `Showing ${pageStart.value} to ${total.value ? pageStart.value + rows.value.length - 1 : 0} of ${total.value.toLocaleString('en-IN')} results`);
watch([total, isPlaceholderData], ([count, placeholder]) => {
  if (statement.value && !placeholder) page.value = Math.min(page.value, Math.max(1, Math.ceil(count / Number(pageSize.value))));
});
const { data: journal, isFetching: voucherLoading, isError: voucherError, refetch: loadVoucher } = useQuery({
  queryKey: ['accountant-v2', api.companyId, 'party-account-voucher', statementScope, computed(() => voucher.value?.id)] as const,
  queryFn: ({ queryKey }) => api.get<Voucher>(endpoint + '/voucher/' + encodeURIComponent(queryKey[4]!), { query: queryKey[3] }),
  enabled: computed(() => hasParty.value && Boolean(voucher.value)),
});

const entryOptions = useQuery({
  queryKey: ['accountant-v2', api.companyId, 'party-balance-options'] as const,
  queryFn: () => api.get<{ receivable: LedgerOption[]; payable: LedgerOption[]; offsets: LedgerOption[]; money: LedgerOption[]; requiresApproval: boolean }>(endpoint + '/entry-options'),
  enabled: computed(() => Boolean(entry.value && canAdd.value && api.companyId.value)),
});
const entryStatus = computed(() => {
  if (!entryOptions.data.value) return undefined;
  if (canPost.value && !entryOptions.data.value.requiresApproval) return 'PUBLISHED';
  return canDraft.value ? 'DRAFT' : undefined;
});
const entryKind = computed(() => entryKinds[entry.value?.direction ?? 'RECEIVABLE']);
const isPayment = computed(() => entryKind.value.offset === 'money');
const recipients = computed(() => [
  { value: 'primary', label: party.value?.label ?? '' },
  ...(alsoParty.value ? [{ value: 'secondary', label: alsoParty.value.label }] : []),
]);
const optionsWithLabels = (options: LedgerOption[] = []) => options.map(option => ({
  ...option, label: option.code ? `${option.code} · ${option.name}` : option.name,
}));
const balanceAccounts = computed(() => optionsWithLabels(entryOptions.data.value?.[entryKind.value.balance]));
const offsetAccounts = computed(() => optionsWithLabels(entryOptions.data.value?.[entryKind.value.offset]));
function startEntry(direction: EntryDirection) {
  if (!party.value || !canAdd.value || savingEntry.value) return;
  entry.value = {
    direction, requestId: crypto.randomUUID(), date: format(new Date(), 'yyyy-MM-dd'), reference: '',
    notes: '', amount: '', accountId: '', offsetAccountId: '', recipient: 'primary',
  };
}
const entryActions = [
  (['RECEIVABLE', 'PAYABLE'] as const).map(direction => ({ label: entryKinds[direction].label, click: () => startEntry(direction) })),
  (['RECEIVE', 'PAY'] as const).map(direction => ({ label: entryKinds[direction].label, click: () => startEntry(direction) })),
];
function closeEntry(open = false) {
  if (!open && !savingEntry.value) entry.value = undefined;
}
async function saveEntry() {
  const draft = entry.value;
  const status = entryStatus.value;
  if (!draft || !status || savingEntry.value) return;
  const { recipient, ...values } = draft;
  const secondary = recipient === 'secondary';
  const partyId = secondary ? alsoParty.value?.id : party.value?.id;
  if (!partyId) return;
  savingEntry.value = true;
  try {
    const saved = await api.post<{ id: string; entryNumber: string; status: string }>(endpoint + '/entries', {
      ...values, kind: secondary ? otherKind.value : kind.value, partyId, status,
    });
    if (entry.value !== draft) return;
    entry.value = undefined;
    if (saved.status === 'PUBLISHED') voucher.value = { id: saved.id, number: saved.entryNumber };
    toast.add({ title: saved.status === 'DRAFT' ? 'Journal draft saved' : 'Entry posted', description: saved.entryNumber });
  } catch {
    // The API reports the error. Keep the form and request ID available for retry.
  } finally {
    savingEntry.value = false;
  }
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
  { key: 'date', label: 'Date' }, { key: 'particulars', label: 'Particulars' },
  { key: 'type', label: 'Vch type' }, { key: 'number', label: 'Vch no.' },
  numeric('amount', 'Amount'), numeric('receivable', 'Receivable change'), numeric('payable', 'Payable change'), numeric('net', 'Running net'),
];
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="text-lg font-semibold text-gray-900 dark:text-white">Party accounts</h2>
        <p v-if="company.companyId.value" class="text-sm text-gray-500">{{ company.companyName(company.companyId.value) }}</p>
      </div>
      <UButton v-if="statement" icon="i-heroicons-arrow-down-tray" :loading="exporting" :disabled="isFetching || isError" @click="downloadStatement">
        Download PDF
      </UButton>
    </div>

    <UCard>
      <div class="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <UFormGroup label="Party type"><USelect v-model="kind" :options="kinds" /></UFormGroup>
        <UFormGroup label="Search parties">
          <UInput v-model="search" maxlength="100" icon="i-heroicons-magnifying-glass" placeholder="Name or identifier" />
        </UFormGroup>
        <UFormGroup label="Party">
          <USelectMenu v-model="party" :options="partyOptions" by="id" :loading="matches.isFetching.value" placeholder="Select a party" />
          <p v-if="matches.isError.value" class="mt-1 text-sm text-red-600" role="alert">
            Could not load parties. <button type="button" class="underline" @click="matches.refetch()">Retry</button>
          </p>
          <p v-else-if="matches.data.value?.more" class="mt-1 text-xs text-gray-500">Showing 50 matches. Refine your search to find others.</p>
        </UFormGroup>
      </div>
      <div v-if="party" class="mt-3">
        <UButton v-if="!includeOther" color="gray" variant="soft" size="sm" @click="includeOther = true">
          Include another record for this party
        </UButton>
        <div v-else class="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <UFormGroup label="Second party type"><USelect v-model="otherKind" :options="kinds" /></UFormGroup>
          <UFormGroup label="Search second record">
            <UInput v-model="otherSearch" maxlength="100" icon="i-heroicons-magnifying-glass" placeholder="Name or identifier" />
          </UFormGroup>
          <UFormGroup label="Second record for the same party">
            <USelectMenu v-model="alsoParty" :options="otherOptions" by="id" :loading="otherMatches.isFetching.value" placeholder="Select a record" />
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
      <dl v-if="summary.length && !isError" class="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div v-for="item in summary" :key="item.label"
          class="min-w-0 rounded-lg border border-gray-200 bg-white px-4 py-3 dark:border-gray-700 dark:bg-gray-900">
          <dt class="mb-1 flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
            <UIcon :name="item.icon" class="h-4 w-4 shrink-0" aria-hidden="true" />
            {{ item.label }}
          </dt>
          <dd class="break-words text-base font-semibold tabular-nums text-gray-900 dark:text-white">{{ item.value }}</dd>
        </div>
      </dl>

      <UCard v-if="statement?.additionalBalances?.length && !isError">
        <h3 class="mb-2 text-sm font-medium">Other liabilities and investor capital</h3>
        <UTable :rows="statement.additionalBalances"
          :columns="[{ key: 'name', label: 'Account' }, { key: 'kind', label: 'Type' }, numeric('opening', 'Opening'), numeric('closing', 'Closing')]">
          <template #kind-data="{ row }">{{ row.kind === 'capital' ? 'Investor capital' : 'Liability' }}</template>
          <template #opening-data="{ row }">{{ money(row.opening) }}</template>
          <template #closing-data="{ row }">{{ money(row.closing) }}</template>
        </UTable>
      </UCard>

      <UCard :ui="{ divide: 'divide-y divide-gray-200 dark:divide-gray-700', body: { padding: '' }, footer: { padding: 'p-4' } }">
        <template #header>
          <div class="flex flex-wrap items-center gap-3">
            <USelect v-model="dateMode" :options="[{ value: 'all', label: 'All dates' }, { value: 'range', label: 'Date range' }]"
              class="w-32" aria-label="Statement date filter" />
            <UPopover v-if="dateMode === 'range'" :popper="{ placement: 'bottom-start' }" class="z-10">
              <UButton icon="i-heroicons-calendar-days-20-solid">
                {{ format(selectedDate.start, 'd MMM, yyyy') }} – {{ format(selectedDate.end, 'd MMM, yyyy') }}
              </UButton>
              <template #panel="{ close }"><DatePicker :model-value="selectedDate" @update:model-value="setDateRange" @close="close" /></template>
            </UPopover>
            <p v-if="statement && dateMode === 'range'" class="text-sm text-gray-500">
              Opening receivable {{ money(statement.opening.receivable) }} · Opening payable {{ money(statement.opening.payable) }}
            </p>
          </div>
        </template>
        <div class="flex flex-wrap items-center gap-2 px-4 py-3">
          <span class="text-sm">Rows per page</span>
          <USelect v-model="pageSize" :options="pageSizes" aria-label="Rows per page" size="xs" class="w-20" />
          <UDropdown v-if="canAdd" :items="entryActions" class="ms-auto">
            <UButton icon="i-heroicons-plus">Add entry</UButton>
          </UDropdown>
        </div>
        <div v-if="isError" class="p-5" role="alert">
          <p class="text-sm font-medium">Could not load the statement.</p>
          <UButton class="mt-3" color="gray" variant="outline" @click="refetch()">Retry</UButton>
        </div>
        <UTable v-else :columns="columns" :rows="rows" :loading="isFetching" :aria-busy="isFetching"
          :ui="{ th: { padding: 'px-3 py-2.5' }, td: { padding: 'px-3 py-2.5' } }"
          :progress="{ color: 'primary', animation: 'carousel' }" :empty-state="{ icon: 'i-heroicons-document-text', label: 'No entries for this selection.' }">
          <template #date-data="{ row }"><span class="whitespace-nowrap">{{ date(row.date) }}</span></template>
          <template #number-data="{ row }">
            <UButton variant="link" :padded="false" :title="row.number || 'View voucher'" :disabled="isPlaceholderData"
              @click="voucher = { id: row.id, number: row.number }">
              <span class="max-w-36 truncate">{{ row.number || 'View' }}</span>
            </UButton>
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
            <UPagination v-if="total > Number(pageSize)" v-model="page" :page-count="Number(pageSize)" :total="total"
              :ui="{ wrapper: 'flex items-center gap-1', rounded: '!rounded-full min-w-[32px] justify-center', default: { activeButton: { variant: 'outline' } } }" />
          </div>
        </template>
      </UCard>
    </template>
    <UCard v-else><p class="text-sm text-gray-500">Select a party to view its monetary statement.</p></UCard>

    <AccountantModal :model-value="!!entry" :title="entryKind.label" @update:model-value="closeEntry">
      <template #body>
        <p v-if="entryOptions.isFetching.value && !entryOptions.data.value" role="status">Loading accounts…</p>
        <div v-else-if="entryOptions.isError.value" class="space-y-2" role="alert">
          <p>Could not load accounts.</p>
          <UButton color="gray" variant="soft" @click="entryOptions.refetch()">Retry</UButton>
        </div>
        <form v-else-if="entry" class="space-y-4" @submit.prevent="saveEntry">
          <UFormGroup label="Party">
            <USelect v-if="recipients.length > 1" v-model="entry.recipient" :options="recipients" :disabled="savingEntry" />
            <p v-else class="text-sm">{{ party?.label }}</p>
          </UFormGroup>
          <div class="grid gap-3 sm:grid-cols-2">
            <UFormGroup label="Date" required><UInput v-model="entry.date" type="date" required :disabled="savingEntry" /></UFormGroup>
            <UFormGroup label="Amount" required><UInput v-model="entry.amount" type="number" min="0.01" step="0.01" required :disabled="savingEntry" /></UFormGroup>
            <UFormGroup :label="entryKind.balance === 'receivable' ? 'Receivable account' : 'Payable account'" required>
              <USelectMenu v-model="entry.accountId" :options="balanceAccounts" value-attribute="id" option-attribute="label"
                searchable placeholder="Select an account" :disabled="savingEntry" />
            </UFormGroup>
            <UFormGroup :label="entryKind.offsetLabel" required>
              <USelectMenu v-model="entry.offsetAccountId" :options="offsetAccounts" value-attribute="id" option-attribute="label"
                searchable :placeholder="isPayment ? 'Select a cash or bank account' : 'Select a balancing account'" :disabled="savingEntry" />
            </UFormGroup>
          </div>
          <UFormGroup label="Reference"><UInput v-model="entry.reference" maxlength="100" :disabled="savingEntry" /></UFormGroup>
          <UFormGroup label="Notes" :required="!isPayment"><UTextarea v-model="entry.notes" maxlength="2000" :required="!isPayment" :disabled="savingEntry" /></UFormGroup>
          <p v-if="isPayment" class="text-sm text-gray-500">This payment updates the party balance. Use the original invoice or purchase workflow to settle a specific bill.</p>
          <p v-if="entryStatus === 'DRAFT'" class="text-sm text-gray-500">The entry appears on the statement after it is published in Manual journals.</p>
          <p v-else-if="!entryStatus" class="text-sm text-gray-500">This entry requires a user with permission to save journal drafts.</p>
          <div class="flex justify-end gap-2">
            <UButton color="gray" variant="ghost" :disabled="savingEntry" @click="closeEntry()">Cancel</UButton>
            <UButton type="submit" :loading="savingEntry" :disabled="!entryStatus || !entry.accountId || !entry.offsetAccountId || (!isPayment && !entry.notes.trim())">
              {{ entryStatus === 'PUBLISHED' ? 'Post entry' : 'Save draft' }}
            </UButton>
          </div>
        </form>
      </template>
    </AccountantModal>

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
  </div>
</template>
