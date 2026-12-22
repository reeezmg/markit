<script setup lang="ts">
const canFinance = await useStaffPermission('finance')
import { yearEndChecklist } from '../../shared/utils/financial-year';

const api = useAccountantApi();
const auth = useAuth();
const toast = useToast();
const years = ref<any[]>([]), detail = ref<any>(null);
const year = ref(0), selectedKey = ref(''), startMonth = ref(4);
const loading = ref(true), saving = ref(false), error = ref('');
const checklist = reactive<Record<string, boolean>>({});
const notes = ref(''), confirmation = ref(''), reopenReason = ref('');
const closeModal = ref(false), reopenModal = ref(false);
const role = computed(() => auth.session.value?.role || '');
const canClose = computed(() => ['admin', 'manager'].includes(role.value));
const closed = computed(() => detail.value?.record.status === 'CLOSED');
const preview = computed(() => detail.value?.preview);
const statements = computed(() => closed.value ? detail.value.record.snapshot : preview.value);
const report = computed(() => statements.value?.report);
const complete = computed(() => yearEndChecklist.every(item => checklist[item.key]));
const reviewDirty = computed(() => detail.value && (notes.value !== detail.value.record.notes || yearEndChecklist.some(item => !!checklist[item.key] !== !!detail.value.record.checklist[item.key])));
const enoughApprovals = computed(() => !reviewDirty.value && preview.value?.reviewed && detail.value.record.approvals.length >= preview.value.policy.required);
const yearsOptions = computed(() => years.value.map(row => ({ value: row.key, label: `${row.label} · ${row.status.toLowerCase()}` })));
const money = (value: unknown) => Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const link = (path: string) => ({ path, query: { entryCompany: api.companyId.value } });
let loadVersion = 0;

async function open(key: string) {
  const version = ++loadVersion;
  detail.value = null; loading.value = true; error.value = '';
  try {
    const result = await api.get(`/financial-years/${key}`);
    if (version !== loadVersion) return;
    detail.value = result;
    for (const item of yearEndChecklist) checklist[item.key] = !!result.record.checklist[item.key];
    notes.value = result.record.notes || '';
    confirmation.value = ''; reopenReason.value = '';
  } catch (e: any) { if (version === loadVersion) error.value = e.message; }
  finally { if (version === loadVersion) loading.value = false; }
}
async function load() {
  loading.value = true; error.value = '';
  try {
    const result = await api.get('/financial-years');
    years.value = result.data; startMonth.value = result.startMonth;
    if (!year.value) year.value = result.defaultYear - 1;
    if (!selectedKey.value && years.value.length) selectedKey.value = years.value[years.value.length - 1].key;
    if (selectedKey.value) await open(selectedKey.value);
  } catch (e: any) { error.value = e.message; }
  finally { loading.value = false; }
}
async function prepare() {
  if (saving.value) return;
  saving.value = true; error.value = '';
  try { const record = await api.post('/financial-years/prepare', { year: Number(year.value) }); selectedKey.value = record.key; await load(); }
  catch (e: any) { error.value = e.message; }
  finally { saving.value = false; }
}
async function act(action: 'checklist' | 'review' | 'close' | 'reopen') {
  if (saving.value || !detail.value) return;
  saving.value = true; error.value = '';
  try {
    const body = { revision: detail.value.record.revision,
      ...(['checklist', 'review'].includes(action) ? { checklist: { ...checklist }, notes: notes.value } : {}),
      ...(action === 'review' ? { previewHash: preview.value.previewHash } : {}),
      ...(action === 'close' ? { previewHash: preview.value.previewHash, confirmation: confirmation.value } : {}),
      ...(action === 'reopen' ? { reason: reopenReason.value } : {}) };
    await api.post(`/financial-years/${detail.value.record.key}/${action}`, body);
    closeModal.value = false; reopenModal.value = false;
    toast.add({ title: action === 'close' ? 'Financial year closed and locked' : action === 'reopen' ? 'Financial year reopened for corrections' : action === 'checklist' ? 'Checklist progress saved' : 'Review approval recorded', color: 'green' });
    await load();
  } catch (e: any) { error.value = e.message; }
  finally { saving.value = false; }
}
function download() {
  if (!detail.value) return;
  const file = new Blob([JSON.stringify({ companyId: api.companyId.value, ...detail.value }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(file), anchor = document.createElement('a');
  anchor.href = url; anchor.download = `${detail.value.record.key}-year-end.json`; anchor.click(); URL.revokeObjectURL(url);
}
onMounted(load);
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div><h1 class="text-2xl font-semibold">Year-end closing</h1><p class="mt-1 text-sm text-gray-500">Prepare the year, review the books, approve the statements and lock the accounts.</p></div>
      <UButton variant="outline" icon="i-heroicons-arrow-path" :loading="loading" :disabled="saving" @click="load">Refresh checks</UButton>
    </div>
    <UAlert v-if="error" color="red" :title="error" />
    <UCard>
      <div class="flex flex-wrap items-end gap-4">
        <UFormGroup label="Financial year starts in" description="Set the calendar in Finance preferences before preparing your first year."><span class="block py-2">{{ new Date(Date.UTC(2000, startMonth - 1, 1)).toLocaleString('en', { month: 'long', timeZone: 'UTC' }) }}</span></UFormGroup>
        <UFormGroup label="Start year"><UInput v-model.number="year" type="number" min="2000" max="2200" :disabled="saving || loading" /></UFormGroup>
        <UButton v-if="canFinance('finance.years.prepare')" :loading="saving" :disabled="loading || !year" @click="prepare">Prepare financial year</UButton>
        <UButton :to="link('/accountant/preferences')" variant="link">Calendar preferences</UButton>
      </div>
      <div v-if="years.length" class="mt-5"><UFormGroup label="Prepared financial years"><USelect v-model="selectedKey" :options="yearsOptions" :disabled="saving || loading" @change="open(selectedKey)" /></UFormGroup></div>
    </UCard>

    <div v-if="loading" role="status" class="py-8 text-center text-gray-500">Loading year-end checks…</div>
    <p v-else-if="!detail" class="py-8 text-center text-gray-500">Prepare a financial year to begin. New-year sales and CRM work can continue while you review the previous year.</p>
    <template v-else>
      <div class="flex flex-wrap items-center gap-3"><h2 class="text-xl font-semibold">{{ detail.record.label }}</h2><UBadge :color="closed ? 'green' : 'blue'">{{ detail.record.status.toLowerCase() }}</UBadge><span class="text-sm text-gray-500">{{ detail.record.from }} to {{ detail.record.to }}</span></div>
      <ol class="grid gap-2 text-sm sm:grid-cols-4" aria-label="Closing steps"><li v-for="(step, index) in ['Prepare year', 'Complete checks', 'Review and approve', 'Close and lock']" :key="step" class="rounded-lg border border-gray-200 p-3 dark:border-gray-700"><span class="mr-2 font-semibold">{{ index + 1 }}.</span>{{ step }}</li></ol>
      <UAlert v-if="closed" color="green" title="This financial year is closed" :description="`Accounts are locked through ${detail.record.to}. New-year balances continue from ${preview.carryForward.nextFrom}.`" />
      <UAlert v-for="blocker in closed ? [] : preview.blockers" :key="blocker" color="amber" :title="blocker" />
      <UAlert v-if="!closed && detail.record.status === 'REVIEWED' && !preview.reviewed" color="amber" title="The books changed after review. Review the refreshed statements and approve them again." />

      <UCard v-if="!closed">
        <template #header><h3 class="font-semibold">Closing checklist</h3><p class="mt-1 text-sm text-gray-500">Confirm these checks against your supporting records. Automatic checks validate the posted books; they cannot confirm missing transactions or bank statements.</p></template>
        <div class="space-y-5"><div v-for="item in yearEndChecklist" :key="item.key" class="flex items-start justify-between gap-4"><div><UCheckbox v-model="checklist[item.key]" :label="item.label" :disabled="saving" /><p class="ml-6 mt-1 text-sm text-gray-500">{{ item.detail }}</p></div><UButton v-if="item.href" :to="link(item.href)" variant="link" size="xs">Review</UButton></div></div>
        <UFormGroup class="mt-5" label="Accountant review notes"><UTextarea v-model="notes" :disabled="saving" :maxlength="2000" /></UFormGroup>
        <UButton v-if="canFinance('finance.years.prepare')" class="mt-4" variant="outline" :loading="saving" @click="act('checklist')">Save checklist progress</UButton>
      </UCard>

      <UCard v-if="report">
        <template #header><div class="flex flex-wrap items-center justify-between gap-2"><h3 class="font-semibold">{{ closed ? 'Saved closing statements' : 'Statements for review' }} · {{ report.currency }}</h3><UButton variant="outline" size="xs" icon="i-heroicons-arrow-down-tray" @click="download">Export review and audit</UButton></div></template>
        <div class="mb-5 grid gap-4 sm:grid-cols-3"><div><p class="text-sm text-gray-500">Income</p><strong>{{ money(report.pnl.totalSales + report.pnl.otherIncome) }}</strong></div><div><p class="text-sm text-gray-500">Expenses including cost of goods</p><strong>{{ money(report.pnl.totalExpenses + report.pnl.totalCOGS) }}</strong></div><div><p class="text-sm text-gray-500">Year profit / loss</p><strong>{{ money(report.pnl.netProfit) }}</strong></div></div>
        <div class="mb-5 grid gap-4 sm:grid-cols-4"><div><p class="text-sm text-gray-500">Assets</p><strong>{{ money(report.balanceSheet.assets) }}</strong></div><div><p class="text-sm text-gray-500">Liabilities</p><strong>{{ money(report.balanceSheet.liabilities) }}</strong></div><div><p class="text-sm text-gray-500">Equity plus accumulated result</p><strong>{{ money(report.balanceSheet.equity + report.balanceSheet.retainedResult) }}</strong></div><div><p class="text-sm text-gray-500">Balance sheet difference</p><strong>{{ money(report.balanceSheet.difference) }}</strong></div></div>
        <h4 class="mb-2 font-medium">Trial balance</h4>
        <div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr class="border-b border-gray-200 dark:border-gray-700"><th class="p-2 text-left">Account</th><th class="p-2 text-right">Debit</th><th class="p-2 text-right">Credit</th></tr></thead><tbody><tr v-for="account in report.accounts" :key="account.id" class="border-b border-gray-100 dark:border-gray-800"><td class="p-2">{{ account.code }} {{ account.name }}</td><td class="p-2 text-right">{{ money(Math.max(0, account.closing)) }}</td><td class="p-2 text-right">{{ money(Math.max(0, -account.closing)) }}</td></tr></tbody><tfoot><tr class="font-semibold"><td class="p-2">Total</td><td class="p-2 text-right">{{ money(statements.trialDebit) }}</td><td class="p-2 text-right">{{ money(statements.trialCredit) }}</td></tr></tfoot></table></div>
      </UCard>
      <UCard>
        <template #header><h3 class="font-semibold">What continues into the next year</h3></template>
        <p class="text-sm text-gray-500">Cash, banks, outstanding invoices, supplier dues, loans, assets and stock continue with their existing records. Profit and loss reports use the selected dates; accumulated profit or loss remains included in the balance sheet. CRM leads, deals and follow-ups continue normally. Bill numbers and counters are preserved.</p>
      </UCard>
      <UCard v-if="!closed">
        <template #header><h3 class="font-semibold">Approve and close</h3></template>
        <p class="mb-4 text-sm text-gray-500">{{ preview.policy.required }} distinct review approval(s) required. {{ preview.policy.allowSelf ? 'The preparer may approve.' : 'The preparer cannot approve their own review.' }} Final closing requires an administrator or manager.</p>
        <p class="mb-4 text-sm">Current approvals: {{ preview.reviewed ? detail.record.approvals.length : 0 }} / {{ preview.policy.required }}</p>
        <div class="flex flex-wrap gap-3"><UButton v-if="canFinance('finance.years.prepare')" :loading="saving" :disabled="!complete || !!preview.blockers.length" @click="act('review')">Approve reviewed statements</UButton><UButton v-if="canFinance('finance.years.close')" color="red" :disabled="saving || !canClose || !enoughApprovals || !!preview.blockers.length" @click="closeModal = true">Close and lock year</UButton></div>
      </UCard>
      <UButton v-else-if="canFinance('finance.years.reopen')"-if="role === 'admin'" color="amber" variant="outline" @click="reopenModal = true">Reopen for corrections</UButton>
      <UCard><template #header><h3 class="font-semibold">Closing history</h3></template><ul class="space-y-3 text-sm"><li v-for="event in detail.history" :key="event.id"><strong>{{ event.action }}</strong> · {{ event.createdAt }} · User {{ event.userId }}<p v-if="event.action === 'reopened'" class="text-gray-500">{{ event.after.reopenReason }}</p></li></ul></UCard>
    </template>
    <UModal v-model="closeModal" :prevent-close="saving"><UCard><template #header><h3 class="font-semibold">Close {{ detail?.record.label }}</h3></template><p class="mb-4 text-sm">This locks accounting entries through {{ detail?.record.to }}. An administrator must reopen the year before corrections can be posted.</p><UFormGroup :label="`Type ${selectedKey} to confirm`"><UInput v-model="confirmation" :disabled="saving" /></UFormGroup><UAlert v-if="error" class="mt-3" color="red" :title="error" /><template #footer><div class="flex justify-end gap-3"><UButton color="gray" :disabled="saving" @click="closeModal = false">Cancel</UButton><UButton v-if="canFinance('finance.years.close')" color="red" :loading="saving" :disabled="confirmation !== selectedKey" @click="act('close')">Confirm close and lock</UButton></div></template></UCard></UModal>
    <UModal v-model="reopenModal" :prevent-close="saving"><UCard><template #header><h3 class="font-semibold">Reopen {{ detail?.record.label }}</h3></template><p class="mb-4 text-sm">Reopening clears review approvals and releases this year's closing lock. Other transaction locks remain in effect. Later closed years must be reopened first.</p><UFormGroup label="Reason for reopening (at least 8 characters)"><UTextarea v-model="reopenReason" :disabled="saving" :maxlength="2000" /></UFormGroup><UAlert v-if="error" class="mt-3" color="red" :title="error" /><template #footer><div class="flex justify-end gap-3"><UButton color="gray" :disabled="saving" @click="reopenModal = false">Cancel</UButton><UButton v-if="canFinance('finance.years.reopen')" color="amber" :loading="saving" :disabled="reopenReason.trim().length < 8" @click="act('reopen')">Reopen year</UButton></div></template></UCard></UModal>
  </div>
</template>
