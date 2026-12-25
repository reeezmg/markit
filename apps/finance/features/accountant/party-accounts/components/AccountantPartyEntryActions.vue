<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { format } from 'date-fns'
import { computed, ref, toRef, watch } from 'vue'
import type { FinancePermission } from '~/apps/finance/utils/finance-permissions'

type Party = { id: string; kind: string; label: string }
type LedgerOption = { id: string; name: string; code: string | null }
type EntryOptions = {
  receivable: LedgerOption[]; payable: LedgerOption[]; offsets: LedgerOption[]; money: LedgerOption[]
  canLeaveUnallocated: boolean; requiresApproval: boolean
}
type SavedEntry = { id: string; entryNumber: string; status: 'DRAFT' | 'PUBLISHED' }

const props = defineProps<{ companyId: string; party: Party; alsoParty?: Party; active?: boolean }>()
const emit = defineEmits<{ saved: [entry: SavedEntry] }>()
const company = useCompanyScope()
const api = useAccountantApi(toRef(props, 'companyId'))
const toast = useToast()
const endpoint = '/party-accounts'
const entryKinds = {
  RECEIVABLE: { label: 'Add receivable', balance: 'receivable', offset: 'offsets', offsetLabel: 'Balancing account', icon: 'i-heroicons-document-plus' },
  PAYABLE: { label: 'Add payable', balance: 'payable', offset: 'offsets', offsetLabel: 'Balancing account', icon: 'i-heroicons-document-plus' },
  RECEIVE: { label: 'Receive money', balance: 'receivable', offset: 'money', offsetLabel: 'Receive into', icon: 'i-heroicons-arrow-down-left' },
  PAY: { label: 'Pay money', balance: 'payable', offset: 'money', offsetLabel: 'Pay from', icon: 'i-heroicons-arrow-up-right' },
} as const
type EntryDirection = keyof typeof entryKinds
type BalanceEntry = {
  direction: EntryDirection; requestId: string; date: string; reference: string; notes: string
  amount: number | string; accountId: string; offsetAccountId: string; recipient: 'primary' | 'secondary'
}
const entry = ref<BalanceEntry>()
const savingEntry = ref(false)
const submitError = ref('')
const visible = computed(() => props.active !== false && !!props.companyId)
const access = useQuery({
  queryKey: ['finance-party-entry-access', toRef(props, 'companyId')] as const,
  queryFn: ({ queryKey: [, companyId], signal }) =>
    company.fetch<{ access: { actions: FinancePermission[] } }>('/api/erp-sales-access', {
      headers: { 'x-company-id': companyId, 'x-company-filter': companyId }, signal,
    }),
  enabled: visible,
  retry: false,
  staleTime: 0,
})
const permits = (action: FinancePermission) => access.data.value?.access.actions.includes(action) === true
const canDraft = computed(() => permits('finance.journals.edit'))
const canPost = computed(() => permits('finance.journals.post'))
const canAdd = computed(() => visible.value && !access.isError.value && permits('finance.partyAccounts.view') &&
  permits('finance.journals.view') && (canDraft.value || canPost.value))
const entryOptions = useQuery({
  queryKey: ['accountant-v2', toRef(props, 'companyId'), 'party-balance-options'] as const,
  queryFn: () => api.get<EntryOptions>(endpoint + '/entry-options'),
  enabled: computed(() => !!entry.value && canAdd.value),
})
const entryKind = computed(() => entryKinds[entry.value?.direction ?? 'RECEIVABLE'])
const isPayment = computed(() => entryKind.value.offset === 'money')
const canLeaveUnallocated = computed(() => isPayment.value && entryOptions.data.value?.canLeaveUnallocated === true)
const entryStatus = computed(() => {
  if (!entryOptions.data.value || !canAdd.value) return undefined
  if (canPost.value && !entryOptions.data.value.requiresApproval) return 'PUBLISHED'
  return canDraft.value ? 'DRAFT' : undefined
})
const canSaveEntry = computed(() => {
  const draft = entry.value
  return !!(draft && draft.date && Number.isFinite(Number(draft.amount)) && Number(draft.amount) >= 0.01 && entryStatus.value && draft.offsetAccountId &&
    (draft.accountId || canLeaveUnallocated.value) && (isPayment.value || draft.notes.trim()))
})
const recipients = computed(() => [
  { value: 'primary', label: props.party.label },
  ...(props.alsoParty ? [{ value: 'secondary', label: props.alsoParty.label }] : []),
])
const optionsWithLabels = (options: LedgerOption[] = []) => options.map(option => ({
  ...option, label: option.code ? `${option.code} · ${option.name}` : option.name,
}))
const balanceAccounts = computed(() => optionsWithLabels(entryOptions.data.value?.[entryKind.value.balance]))
const offsetAccounts = computed(() => optionsWithLabels(entryOptions.data.value?.[entryKind.value.offset]))
watch(() => [props.companyId, props.party.id, props.party.kind, props.alsoParty?.id, props.alsoParty?.kind, props.active],
  () => { entry.value = undefined }, { flush: 'sync' })

function startEntry(direction: EntryDirection) {
  if (!canAdd.value || savingEntry.value) return
  submitError.value = ''
  entry.value = {
    direction, requestId: crypto.randomUUID(), date: format(new Date(), 'yyyy-MM-dd'), reference: '',
    notes: '', amount: '', accountId: '', offsetAccountId: '', recipient: 'primary',
  }
}
const entryActions = [
  ['RECEIVABLE', 'PAYABLE'], ['RECEIVE', 'PAY'],
] as const
const menuItems = entryActions.map(group => group.map(direction => ({
  label: entryKinds[direction].label, icon: entryKinds[direction].icon, click: () => startEntry(direction),
})))
function closeEntry(open = false) {
  if (!open && !savingEntry.value) entry.value = undefined
}
async function saveEntry() {
  const draft = entry.value
  const status = entryStatus.value
  if (!draft || !status || !canSaveEntry.value || savingEntry.value) return
  const { recipient, ...values } = draft
  const target = recipient === 'secondary' ? props.alsoParty : props.party
  if (!target) return
  submitError.value = ''
  savingEntry.value = true
  try {
    const saved = await api.post<SavedEntry>(endpoint + '/entries', {
      ...values, accountId: values.accountId || undefined, kind: target.kind, partyId: target.id, status,
    })
    if (entry.value !== draft) return
    entry.value = undefined
    emit('saved', saved)
    toast.add({ title: saved.status === 'DRAFT' ? 'Journal draft saved' : 'Entry posted', description: saved.entryNumber })
  } catch (error) {
    if (entry.value === draft) submitError.value = error instanceof Error ? error.message : 'The entry could not be saved. Try again.'
  } finally {
    savingEntry.value = false
  }
}
</script>

<template>
  <div v-if="canAdd">
    <UDropdown :items="menuItems" :popper="{ placement: 'bottom-end' }">
      <UButton type="button" icon="i-heroicons-plus" trailing-icon="i-heroicons-chevron-down-20-solid">Add entry</UButton>
    </UDropdown>
    <AccountantModal :model-value="!!entry" :title="entryKind.label" @update:model-value="closeEntry">
      <template #body>
        <p v-if="entryOptions.isFetching.value && !entryOptions.data.value" class="py-4 text-sm text-gray-500" role="status">Loading accounts…</p>
        <div v-else-if="entryOptions.isError.value" class="space-y-2" role="alert">
          <p>Could not load accounts.</p>
          <UButton color="gray" variant="soft" @click="entryOptions.refetch()">Retry</UButton>
        </div>
        <form v-else-if="entry" id="party-entry-form" @submit.prevent="saveEntry">
          <fieldset :disabled="savingEntry" class="min-w-0 space-y-4">
            <UFormGroup v-if="recipients.length > 1" label="Entry for">
              <USelect v-model="entry.recipient" :options="recipients" :disabled="savingEntry" />
            </UFormGroup>
            <div v-else class="flex items-center gap-3 rounded-md bg-gray-50 px-3 py-2.5 dark:bg-gray-800/60">
              <UAvatar :alt="party.label" size="sm" />
              <p class="min-w-0 break-words text-sm font-medium">{{ party.label }}</p>
            </div>
            <div class="grid gap-4 sm:grid-cols-2">
              <UFormGroup label="Date" required><UInput v-model="entry.date" type="date" required :disabled="savingEntry" /></UFormGroup>
              <UFormGroup label="Amount" required><UInput v-model="entry.amount" type="number" inputmode="decimal" min="0.01" step="0.01" placeholder="0.00" required :disabled="savingEntry" /></UFormGroup>
              <UFormGroup :label="entryKind.balance === 'receivable' ? 'Receivable account' : 'Payable account'" :required="!canLeaveUnallocated">
                <USelectMenu v-model="entry.accountId" :options="balanceAccounts" value-attribute="id" option-attribute="label"
                  searchable :placeholder="canLeaveUnallocated ? 'Leave unallocated' : 'Select an account'" :disabled="savingEntry" />
                <UButton v-if="canLeaveUnallocated && entry.accountId" type="button" color="gray" variant="link"
                  size="xs" class="mt-1" :disabled="savingEntry" label="Clear account" @click="entry.accountId = ''" />
              </UFormGroup>
              <UFormGroup :label="entryKind.offsetLabel" required>
                <USelectMenu v-model="entry.offsetAccountId" :options="offsetAccounts" value-attribute="id" option-attribute="label"
                  searchable :placeholder="isPayment ? 'Select a cash or bank account' : 'Select a balancing account'" :disabled="savingEntry" />
              </UFormGroup>
            </div>
            <p v-if="isPayment" class="text-sm text-gray-500 dark:text-gray-400">
              {{ entry.accountId ? 'Applies to the party balance. To settle a specific bill, open the original invoice or purchase.'
                : canLeaveUnallocated ? 'Leave the party account blank to use Receive / Pay clearing. Trade balances stay the same.'
                : 'Select a party account. Receive / Pay clearing is unavailable.' }}
            </p>
            <div class="grid items-start gap-4 border-t border-gray-200 pt-4 dark:border-gray-800 sm:grid-cols-3">
              <UFormGroup label="Notes" :required="!isPayment" class="sm:col-span-2">
                <UTextarea v-model="entry.notes" :rows="3" maxlength="2000" :required="!isPayment" :disabled="savingEntry" />
              </UFormGroup>
              <UFormGroup label="Reference"><UInput v-model="entry.reference" maxlength="100" :disabled="savingEntry" /></UFormGroup>
            </div>
            <p v-if="entryStatus === 'DRAFT'" class="text-sm text-gray-500 dark:text-gray-400">This draft appears on the statement after publication in Manual journals.</p>
            <UAlert v-else-if="!entryStatus" color="amber" variant="soft" title="Draft permission required"
              description="A user with permission to save journal drafts can create this entry." />
            <UAlert v-if="submitError" role="alert" color="red" variant="soft" title="Could not save entry" :description="submitError" />
          </fieldset>
        </form>
      </template>
      <template v-if="entry && entryOptions.data.value && !entryOptions.isError.value" #footer>
        <div class="flex flex-wrap items-center gap-2">
          <UButton form="party-entry-form" type="submit" :loading="savingEntry" :disabled="!canSaveEntry">
            {{ entryStatus === 'PUBLISHED' ? 'Post entry' : 'Save draft' }}
          </UButton>
          <UButton type="button" color="gray" variant="ghost" :disabled="savingEntry" @click="closeEntry()">Cancel</UButton>
        </div>
      </template>
    </AccountantModal>
  </div>
</template>
