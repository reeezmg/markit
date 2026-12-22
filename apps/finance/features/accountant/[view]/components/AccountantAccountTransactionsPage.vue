<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query';
import { format, isSameDay, sub, type Duration } from 'date-fns';
import { computed, ref, watch } from 'vue';

type Transaction = {
  id: string;
  account: { name: string; code: string | null };
  side: 'DEBIT' | 'CREDIT';
  type: string;
  amount: number;
  description: string | null;
  journal: { journalDate: string; entryNumber: string; referenceNumber: string | null; notes: string | null };
};
type TransactionPage = { data: Transaction[]; total: number; page: number; pageSize: number; currency: string };
type Account = { id: string; name: string; code: string | null };
const partyLabels = { client: 'Client', investor: 'Investor', distributor: 'Distributor', user: 'User', contact: 'Other contact' };
type PartyKind = keyof typeof partyLabels;
type PartyOption = { id: string; kind: PartyKind; name: string; label: string };
type PartyMatch = Omit<PartyOption, 'label'> & { detail: string | null };

const api = useAccountantApi();
const page = ref(1), pageSize = ref('5');
const pageSizes = [3, 5, 10, 20, 30, 40].map(size => ({ label: size, value: size }));
const search = ref(''), appliedSearch = ref('');
const accountId = ref(''), side = ref('');
const dateFilter = ref<'all' | 'range'>('range');
const dateModes = [{ label: 'All dates', value: 'all' }, { label: 'Date range', value: 'range' }];
const selectedDate = ref({ start: new Date(), end: new Date() });
const ranges = [
  { label: 'Last 7 days', duration: { days: 7 } },
  { label: 'Last 14 days', duration: { days: 14 } },
  { label: 'Last 30 days', duration: { days: 30 } },
  { label: 'Last 3 months', duration: { months: 3 } },
  { label: 'Last 6 months', duration: { months: 6 } },
  { label: 'Last year', duration: { years: 1 } },
];
const filtersOpen = ref(false);
const selectedParty = ref<PartyOption>();
const draft = ref<{ accountId: string; side: string; party?: PartyOption }>({ accountId: '', side: '' });
const draftPartyKind = ref<PartyKind | ''>('');
const partySearch = ref(''), appliedPartySearch = ref('');
const partyKinds = [{ label: 'All parties', value: '' }, ...Object.entries(partyLabels).map(([value, label]) => ({ value, label }))];
const sort = ref<{ column: string; direction: 'asc' | 'desc' }>({ column: 'date', direction: 'desc' });
const selected = ref<Transaction>();
const endpoint = '/accountant-management/account-transactions';

const accounts = useQuery({
  queryKey: ['accountant-v2', api.companyId, 'transaction-accounts'],
  queryFn: () => api.get<{ data: Account[] }>(`${endpoint}/accounts`),
  enabled: computed(() => Boolean(api.companyId.value)),
});
const accountOptions = computed(() => [
  { label: 'All accounts', value: '' },
  ...(accounts.data.value?.data ?? []).map(account => ({
    label: account.code ? `${account.code} · ${account.name}` : account.name,
    value: account.id,
  })),
]);
const sides = [{ label: 'Debit and credit', value: '' }, { label: 'Debit', value: 'DEBIT' }, { label: 'Credit', value: 'CREDIT' }];
watch(partySearch, (value, _, onCleanup) => {
  const timer = setTimeout(() => { appliedPartySearch.value = value.trim(); }, 250);
  onCleanup(() => clearTimeout(timer));
});
const partyMatches = useQuery({
  queryKey: ['accountant-v2', api.companyId, 'transaction-parties', draftPartyKind, appliedPartySearch] as const,
  queryFn: ({ queryKey }) => api.get<{ data: PartyMatch[]; more: boolean }>(`${endpoint}/parties`, {
    query: { kind: queryKey[3], search: queryKey[4] },
  }),
  enabled: computed(() => filtersOpen.value && Boolean(api.companyId.value && draftPartyKind.value)),
});
const partyOptions = computed(() => {
  const options = (partyMatches.data.value?.data ?? []).map(({ id, kind, name, detail }) => ({ id, kind, name, label: detail ? `${name} (${detail})` : name }));
  const current = draft.value.party;
  if (current && !options.some(option => option.id === current.id)) options.unshift(current);
  return options;
});
const criteria = computed(() => ({
  pageSize: Number(pageSize.value), search: appliedSearch.value,
  accountId: accountId.value || undefined, side: side.value || undefined,
  partyKind: selectedParty.value?.kind, partyId: selectedParty.value?.id,
  from: dateFilter.value === 'range' ? format(selectedDate.value.start, 'yyyy-MM-dd') : undefined,
  to: dateFilter.value === 'range' ? format(selectedDate.value.end, 'yyyy-MM-dd') : undefined,
  order: sort.value.direction,
}));
const criteriaKey = computed(() => JSON.stringify(criteria.value));
watch(search, (value, _, onCleanup) => {
  const timer = setTimeout(() => { appliedSearch.value = value.trim(); }, 250);
  onCleanup(() => clearTimeout(timer));
});
watch([api.companyId, criteriaKey], () => { page.value = 1; selected.value = undefined; }, { flush: 'sync' });
watch(api.companyId, () => { accountId.value = ''; selectedParty.value = undefined; filtersOpen.value = false; }, { flush: 'sync' });

const { data, isPlaceholderData, isFetching, isError, error, refetch } = useQuery({
  queryKey: ['accountant-v2', api.companyId, 'account-transactions', criteriaKey, page] as const,
  queryFn: ({ queryKey }) => api.get<TransactionPage>(endpoint, { query: { ...JSON.parse(queryKey[3]), page: queryKey[4] } }),
  enabled: computed(() => Boolean(api.companyId.value)),
  placeholderData: (previous, query) => query?.queryKey[1] === api.companyId.value && query.queryKey[3] === criteriaKey.value ? previous : undefined,
});
const rows = computed(() => data.value?.data ?? []);
const total = computed(() => data.value?.total ?? 0);
const currentPage = computed({
  get: () => isPlaceholderData.value ? page.value : (data.value?.page ?? page.value),
  set: (value: number) => { page.value = value; selected.value = undefined; },
});
const rangeStart = computed(() => total.value ? ((data.value?.page ?? 1) - 1) * Number(pageSize.value) + 1 : 0);
const rangeEnd = computed(() => total.value ? rangeStart.value + rows.value.length - 1 : 0);
const appliedFilterCount = computed(() => [accountId.value, side.value, selectedParty.value].filter(Boolean).length);

function isRangeSelected(duration: Duration) {
  const today = new Date();
  return isSameDay(selectedDate.value.start, sub(today, duration)) && isSameDay(selectedDate.value.end, today);
}
function selectRange(duration: Duration) {
  const end = new Date();
  selectedDate.value = { start: sub(end, duration), end };
}
function setDateRange(range: { start?: Date | null; end?: Date | null } | null) {
  if (range?.start && range.end) selectedDate.value = { start: range.start, end: range.end };
}
function openFilters() {
  draft.value = { accountId: accountId.value, side: side.value, party: selectedParty.value };
  draftPartyKind.value = selectedParty.value?.kind ?? '';
  partySearch.value = appliedPartySearch.value = '';
  filtersOpen.value = true;
}
function changePartyKind(kind: PartyKind | '') {
  draftPartyKind.value = kind;
  draft.value.party = undefined;
  partySearch.value = appliedPartySearch.value = '';
}
function applyFilters() {
  accountId.value = draft.value.accountId;
  side.value = draft.value.side;
  selectedParty.value = draft.value.party;
  filtersOpen.value = false;
}
function resetFilters() {
  search.value = appliedSearch.value = accountId.value = side.value = '';
  selectedParty.value = undefined;
  dateFilter.value = 'range';
  selectedDate.value = { start: new Date(), end: new Date() };
  page.value = 1;
}
function money(amount: number) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: data.value?.currency || 'INR' }).format(amount);
}
function date(value: string) {
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(value));
}
const columns = [
  { key: 'date', label: 'Date', sortable: true },
  { key: 'journal', label: 'Journal' },
  { key: 'account', label: 'Account' },
  { key: 'details', label: 'Details' },
  { key: 'debit', label: 'Debit', class: 'text-right' },
  { key: 'credit', label: 'Credit', class: 'text-right' },
];
const selectedColumns = ref([...columns]);
const visibleColumns = computed(() => columns.filter(column => selectedColumns.value.some(selected => selected.key === column.key)));
function setColumns(value: typeof columns) {
  if (value.length) selectedColumns.value = value;
}
</script>

<template>
  <div class="space-y-4">
    <div>
      <h2 class="text-lg font-semibold text-gray-900 dark:text-white">Account Transactions</h2>
      <p class="text-sm text-gray-500 dark:text-gray-400">Published debit and credit entries from the general ledger.</p>
    </div>

    <UCard class="w-full" :ui="{
      base: '',
      divide: 'divide-y divide-gray-200 dark:divide-gray-700',
      header: { padding: 'px-4 py-5' },
      body: { padding: '', base: 'divide-y divide-gray-200 dark:divide-gray-700' },
      footer: { padding: 'p-4' },
    }">
      <template #header>
        <div class="flex w-full flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-3">
            <USelect v-model="dateFilter" :options="dateModes" aria-label="Transaction date filter" class="w-32" />
            <UPopover v-if="dateFilter === 'range'" :popper="{ placement: 'bottom-start' }" class="z-10">
              <UButton icon="i-heroicons-calendar-days-20-solid" class="w-full sm:w-60">
                {{ format(selectedDate.start, 'd MMM, yyyy') }} - {{ format(selectedDate.end, 'd MMM, yyyy') }}
              </UButton>
              <template #panel="{ close }">
                <div class="flex items-center divide-gray-200 sm:divide-x dark:divide-gray-800">
                  <div class="hidden flex-col py-4 sm:flex">
                    <UButton v-for="range in ranges" :key="range.label" :label="range.label" color="gray" variant="ghost"
                      class="rounded-none px-6" :class="isRangeSelected(range.duration) ? 'bg-gray-100 dark:bg-gray-800' : 'hover:bg-gray-50 dark:hover:bg-gray-800/50'"
                      truncate @click="selectRange(range.duration)" />
                  </div>
                  <DatePicker :model-value="selectedDate" @update:model-value="setDateRange" @close="close" />
                </div>
              </template>
            </UPopover>
            <UInput v-model="search" type="text" maxlength="200" icon="i-heroicons-magnifying-glass-20-solid"
              aria-label="Search transactions" placeholder="Journal, account or reference" class="w-full sm:w-52" />
            <UButton v-if="selectedParty" color="gray" variant="soft" size="xs" @click="openFilters">
              {{ partyLabels[selectedParty.kind] }} · {{ selectedParty.name }}
            </UButton>
          </div>
        </div>
      </template>

      <div class="flex w-full flex-wrap items-center justify-between gap-y-2 px-4 py-3">
        <div class="flex items-center gap-1.5">
          <span class="hidden text-sm leading-5 sm:block">Rows per page:</span>
          <USelect v-model="pageSize" :options="pageSizes" aria-label="Rows per page" class="me-2 w-20" size="xs" />
        </div>
        <div class="z-10 flex flex-wrap items-center gap-1.5">
          <USelectMenu :model-value="selectedColumns" :options="columns" multiple @update:model-value="setColumns">
            <UButton icon="i-heroicons-view-columns" color="gray" size="xs">Columns</UButton>
          </USelectMenu>
          <UButton icon="i-heroicons-funnel" color="gray" size="xs" @click="openFilters">{{ appliedFilterCount ? `Filters (${appliedFilterCount})` : 'Filters' }}</UButton>
          <UButton icon="i-heroicons-arrow-path" color="gray" size="xs" @click="resetFilters">Reset</UButton>
        </div>
      </div>
      <div v-if="isError" class="p-5" role="alert">
        <p class="font-medium">Could not load transactions</p>
        <p class="mt-1 text-sm text-gray-500">{{ error?.message }}</p>
        <UButton class="mt-3" color="gray" variant="outline" @click="refetch()">Retry</UButton>
      </div>
      <UTable v-else v-model:sort="sort" :columns="visibleColumns" :rows="rows" :loading="isFetching" :aria-busy="isFetching" sort-mode="manual"
        :progress="{ color: 'primary', animation: 'carousel' }" class="w-full"
        :empty-state="{ icon: 'i-heroicons-document-text', label: 'No transactions match these filters.' }">
        <template #date-data="{ row }">{{ date(row.journal.journalDate) }}</template>
        <template #journal-data="{ row }">
          <UButton variant="link" :padded="false" @click="selected = row">{{ row.journal.entryNumber }}</UButton>
          <div class="text-xs text-gray-500">{{ row.type }}</div>
        </template>
        <template #account-data="{ row }">
          <div>{{ row.account.name }}</div>
          <div v-if="row.account.code" class="text-xs text-gray-500">{{ row.account.code }}</div>
        </template>
        <template #details-data="{ row }">
          <div class="max-w-64 truncate">{{ row.description || row.journal.notes || '—' }}</div>
          <div v-if="row.journal.referenceNumber" class="max-w-64 truncate text-xs text-gray-500">{{ row.journal.referenceNumber }}</div>
        </template>
        <template #debit-data="{ row }"><div class="text-right tabular-nums">{{ row.side === 'DEBIT' ? money(row.amount) : '—' }}</div></template>
        <template #credit-data="{ row }"><div class="text-right tabular-nums">{{ row.side === 'CREDIT' ? money(row.amount) : '—' }}</div></template>
      </UTable>

      <template #footer>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <span class="sr-only" role="status">{{ isFetching ? `Loading page ${currentPage}…` : '' }}</span>
          <span v-if="data && !isError" class="text-sm leading-5">
            Showing <span class="font-medium">{{ rangeStart }}</span> to <span class="font-medium">{{ rangeEnd }}</span>
            of <span class="font-medium">{{ total.toLocaleString('en-IN') }}</span> results
          </span>
          <UPagination v-if="total && !isError" v-model="currentPage" :page-count="Number(pageSize)" :total="total"
            :ui="{ wrapper: 'flex items-center gap-1', rounded: '!rounded-full min-w-[32px] justify-center', default: { activeButton: { variant: 'outline' } } }" />
        </div>
      </template>
    </UCard>

    <UModal v-model="filtersOpen">
      <UCard>
        <template #header><div class="text-base font-semibold">Account Transaction Filters</div></template>
        <div class="space-y-3">
          <UFormGroup label="Account">
            <USelectMenu v-model="draft.accountId" :options="accountOptions" value-attribute="value" searchable placeholder="All accounts" :loading="accounts.isFetching.value" />
          </UFormGroup>
          <p v-if="accounts.isError.value" class="text-sm text-red-600" role="status">
            Could not load account choices. <button type="button" class="underline" @click="accounts.refetch()">Retry</button>
          </p>
          <UFormGroup label="Entry type">
            <USelect v-model="draft.side" :options="sides" />
          </UFormGroup>
          <UFormGroup label="Party type">
            <USelect :model-value="draftPartyKind" :options="partyKinds" @update:model-value="changePartyKind($event as PartyKind | '')" />
          </UFormGroup>
          <template v-if="draftPartyKind">
            <UFormGroup label="Search parties">
              <UInput v-model="partySearch" maxlength="100" icon="i-heroicons-magnifying-glass" placeholder="Name or identifier" />
            </UFormGroup>
            <UFormGroup label="Party">
              <USelectMenu v-model="draft.party" :options="partyOptions" by="id" :loading="partyMatches.isFetching.value" placeholder="Select a party" />
              <p v-if="partyMatches.isError.value" class="mt-1 text-sm text-red-600" role="status">
                Could not load parties. <button type="button" class="underline" @click="partyMatches.refetch()">Retry</button>
              </p>
              <p v-else-if="partyMatches.data.value?.more" class="mt-1 text-sm text-gray-500">Showing the first 50 matches. Refine your search to see others.</p>
            </UFormGroup>
          </template>
        </div>
        <template #footer>
          <div class="flex w-full justify-end gap-2">
            <UButton color="gray" variant="ghost" @click="filtersOpen = false">Cancel</UButton>
            <UButton color="primary" :disabled="!!draftPartyKind && !draft.party" @click="applyFilters">Apply Filter</UButton>
          </div>
        </template>
      </UCard>
    </UModal>

    <AccountantModal :model-value="!!selected" :title="selected?.journal.entryNumber || 'Transaction details'" @update:model-value="(value: boolean) => { if (!value) selected = undefined }">
      <template #body>
        <dl v-if="selected" class="grid gap-4 text-sm sm:grid-cols-2">
          <div><dt class="text-gray-500">Date</dt><dd>{{ date(selected.journal.journalDate) }}</dd></div>
          <div><dt class="text-gray-500">Transaction type</dt><dd>{{ selected.type }}</dd></div>
          <div><dt class="text-gray-500">Account</dt><dd>{{ selected.account.name }}</dd></div>
          <div><dt class="text-gray-500">{{ selected.side === 'DEBIT' ? 'Debit' : 'Credit' }}</dt><dd class="font-medium">{{ money(selected.amount) }}</dd></div>
          <div v-if="selected.journal.referenceNumber"><dt class="text-gray-500">Reference</dt><dd class="break-words">{{ selected.journal.referenceNumber }}</dd></div>
          <div v-if="selected.description" class="sm:col-span-2"><dt class="text-gray-500">Description</dt><dd class="whitespace-pre-wrap break-words">{{ selected.description }}</dd></div>
          <div v-if="selected.journal.notes && selected.journal.notes !== selected.description" class="sm:col-span-2"><dt class="text-gray-500">Journal note</dt><dd class="whitespace-pre-wrap break-words">{{ selected.journal.notes }}</dd></div>
        </dl>
      </template>
    </AccountantModal>
  </div>
</template>
