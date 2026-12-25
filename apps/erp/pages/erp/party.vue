<script setup lang="ts">
import { billingErrorMessage } from '~/apps/erp/features/erp/billing/shared/utils/billing-error'

const scope = useCompanyScope('table')
const toast = useToast()
const { invalidateModels } = useModelCache()
const types = { client: 'Client', user: 'User', distributor: 'Distributor', other: 'Other', investor: 'Investor' } as const
type PartyType = keyof typeof types
type PartyRow = {
  id: string; companyId: string; kind: PartyType; name: string
  phone?: string; email?: string; role?: string; active: boolean
}
type Branch = { id: string; role: string; createTypes: PartyType[] }
const tabs = [{ value: 'all' as const, label: 'All' }, ...Object.entries(types).map(([value, label]) => ({ value: value as PartyType, label }))]
const type = ref<PartyType | 'all'>('all')
const search = ref('')
const appliedSearch = ref('')
const page = ref(1)
const size = ref(20)
const sort = ref<{ column: string; direction: 'asc' | 'desc' }>({ column: 'name', direction: 'asc' })
watch(search, (value, _, cleanup) => {
  const timer = setTimeout(() => { appliedSearch.value = value.trim() }, 250)
  cleanup(() => clearTimeout(timer))
})
watch([type, appliedSearch, size, sort, scope.readIds], () => { page.value = 1 }, { flush: 'sync' })

const { data, status, error, refresh } = await useAsyncData('erp-party-directory', async () => {
  await scope.ready
  return scope.fetch<{ rows: PartyRow[]; total: number; branches: Branch[] }>('/api/erp/parties', {
    query: { type: type.value, search: appliedSearch.value, page: page.value, size: size.value,
      sort: sort.value.column || 'name', direction: sort.value.direction || 'asc' },
  })
}, { watch: [type, appliedSearch, page, size, sort, scope.readIds] })
const rows = computed(() => (data.value?.rows ?? []).map(row => ({ ...row, key: `${row.companyId}:${row.kind}:${row.id}` })))
const columns = computed(() => scope.columns([
  { key: 'name', label: 'Name', sortable: true, class: 'w-1/4' },
  { key: 'kind', label: 'Type', sortable: true },
  { key: 'email', label: 'Email', sortable: true },
  { key: 'phone', label: 'Phone', sortable: true },
  ...(type.value === 'all' || type.value === 'user' ? [{ key: 'role', label: 'Role' }] : []),
  { key: 'active', label: 'Status', sortable: true },
  { key: 'details', label: '', class: 'w-12' },
]))
const selectedParty = ref<(typeof rows.value)[number] | null>(null)
const kindColors = { client: 'blue', user: 'purple', distributor: 'amber', other: 'gray', investor: 'teal' } as const
const paginationUi = { rounded: '!rounded-full min-w-8 justify-center', default: { activeButton: { variant: 'outline' as const } } }
function openParty(row: (typeof rows.value)[number]) {
  selectedParty.value = row
}
async function closeParty() {
  const key = selectedParty.value?.key
  selectedParty.value = null
  await nextTick()
  const trigger = key ? document.getElementById(`open-party-${key}`) : null
  const focusTarget = trigger ?? document.getElementById('party-search')
  focusTarget?.focus()
}
watch([type, scope.readIds], () => { selectedParty.value = null }, { flush: 'sync' })
const total = computed(() => data.value?.total ?? 0)
watch([total, status], () => {
  if (status.value === 'success') page.value = Math.min(page.value, Math.max(1, Math.ceil(total.value / size.value)))
})

const choosing = ref(false)
const formType = ref<PartyType | ''>('')
const targetId = ref('')
const activeForm = ref<PartyType | null>(null)
const clientOpen = ref(false)
const distributorOpen = ref(false)
const distributorBusy = ref(false)
const busy = ref(false)
const saveError = ref('')
const draft = reactive({ id: '', name: '', email: '', phone: '', role: 'user', openingBalance: 0 })
const eligible = computed(() => (data.value?.branches ?? []).filter(branch => branch.createTypes.length))
const target = computed(() => eligible.value.find(branch => branch.id === targetId.value))
const branchOptions = computed(() => eligible.value.map(branch => ({ label: scope.companyName(branch.id), value: branch.id })))
const typeOptions = computed(() => target.value?.createTypes.map(value => ({ value, label: types[value] })) ?? [])
const roles = computed(() => [
  { label: 'User', value: 'user' }, { label: 'Biller', value: 'biller' },
  { label: 'Accountant', value: 'accountant' }, { label: 'Investor', value: 'investor' },
  { label: 'Manager', value: 'manager' },
  ...(target.value?.role === 'admin' ? [{ label: 'Admin', value: 'admin' }] : []),
])
const basicOpen = computed({
  get: () => activeForm.value === 'user' || activeForm.value === 'other',
  set: value => { if (!value && !busy.value) activeForm.value = null },
})
watch(targetId, () => {
  if (formType.value && !target.value?.createTypes.includes(formType.value)) formType.value = ''
})
function chooseType() {
  targetId.value = eligible.value.find(branch => branch.id === (scope.selected.value || scope.companyId.value))?.id ?? eligible.value[0]?.id ?? ''
  formType.value = type.value !== 'all' && target.value?.createTypes.includes(type.value) ? type.value : ''
  choosing.value = true
}
function openForm() {
  if (!formType.value || !target.value?.createTypes.includes(formType.value)) return
  activeForm.value = formType.value
  choosing.value = false
  if (activeForm.value === 'client') clientOpen.value = true
  if (activeForm.value === 'distributor') distributorOpen.value = true
  Object.assign(draft, { id: crypto.randomUUID(), name: '', email: '', phone: '', role: 'user', openingBalance: 0 })
  saveError.value = ''
}
async function added(kind: PartyType, name?: string) {
  activeForm.value = null
  clientOpen.value = false
  distributorOpen.value = false
  search.value = name?.slice(0, 150) ?? ''
  appliedSearch.value = search.value.trim()
  type.value = kind
  page.value = 1
  await refresh()
}
async function saveBasic() {
  const kind = activeForm.value
  if (busy.value || (kind !== 'user' && kind !== 'other') || !draft.name.trim() ||
      !target.value?.createTypes.includes(kind)) return
  busy.value = true
  saveError.value = ''
  const contact = { name: draft.name.trim(), email: draft.email.trim(), phone: draft.phone.trim() }
  try {
    await scope.fetch(kind === 'user' ? '/api/users/add' : '/api/erp/parties', {
      method: 'POST',
      headers: { 'x-company-id': targetId.value, 'x-company-filter': targetId.value },
      body: kind === 'user' ? { ...contact, role: draft.role, openingBalance: Number(draft.openingBalance) || 0 }
        : { ...contact, id: draft.id },
    })
    if (kind === 'user') void invalidateModels('CompanyUser').catch(() => {})
    toast.add({ title: `${types[kind]} added`, color: 'green' })
    await added(kind, contact.name)
  } catch (failure) {
    saveError.value = billingErrorMessage(failure, 'Could not add the party.')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <UDashboardPanelContent :ui="{ wrapper: 'min-h-0 min-w-0 flex-1 overflow-y-auto' }">
  <section class="shrink-0 space-y-4 px-4 py-5 sm:px-6">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-xl font-semibold">Party</h1>
      <UButton v-if="eligible.length" label="Add party" icon="i-heroicons-plus" :disabled="status !== 'success'" @click="chooseType" />
    </header>
    <nav aria-label="Party types" class="flex flex-wrap gap-1 border-b border-gray-200 dark:border-gray-800">
      <button v-for="tab in tabs" :key="tab.value" type="button"
        class="border-b-2 px-4 py-3 text-sm font-medium"
        :class="type === tab.value ? 'border-primary-500 text-primary-600 dark:text-primary-400' : 'border-transparent text-gray-500'"
        :aria-pressed="type === tab.value" @click="type = tab.value">{{ tab.label }}</button>
    </nav>
    <UCard :ui="{ divide: 'divide-y divide-gray-200 dark:divide-gray-800', body: { padding: '' }, footer: { padding: 'p-4' } }">
      <div class="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <UInput id="party-search" v-model="search" maxlength="150" icon="i-heroicons-magnifying-glass"
          aria-label="Search parties" placeholder="Search by name, phone or email" class="w-full sm:w-72"
          @keydown.enter.prevent="appliedSearch = search.trim()" />
        <CompanyTableFilter />
      </div>
      <div class="flex items-center gap-2 border-t border-gray-200 px-4 py-2.5 text-sm dark:border-gray-800">
        <label for="party-page-size">Rows per page</label>
        <USelect id="party-page-size" v-model.number="size" size="xs" :options="[5, 10, 20, 30, 50]" />
      </div>
      <template v-if="!selectedParty">
        <div v-if="error" class="space-y-3 border-t border-gray-200 p-4 dark:border-gray-800">
          <UAlert color="red" title="Could not load parties" :description="billingErrorMessage(error)" />
          <UButton label="Retry" color="gray" @click="refresh()" />
        </div>
        <UTable v-else v-model:sort="sort" :rows="rows" :columns="columns" by="key"
          class="border-t border-gray-200 dark:border-gray-800" sort-mode="manual"
          sort-asc-icon="i-heroicons-arrow-up" sort-desc-icon="i-heroicons-arrow-down"
          :loading="status === 'pending'" :aria-busy="status === 'pending'"
          :ui="{ td: { padding: 'px-4 py-3' }, tr: { base: 'cursor-pointer' } }"
          :empty-state="{ icon: 'i-heroicons-user-group', label: 'No parties found' }" @select="openParty">
          <template #name-data="{ row }">
            <button :id="`open-party-${row.key}`" type="button" class="flex items-center gap-3 text-left font-medium text-primary-600 hover:underline dark:text-primary-400"
              @click.stop="openParty(row)">
              <UAvatar :alt="row.name" size="xs" />
              <span class="max-w-56 truncate" :title="row.name">{{ row.name }}</span>
            </button>
          </template>
          <template #kind-data="{ row }"><UBadge :color="kindColors[row.kind as PartyType]" variant="subtle" :label="types[row.kind as PartyType]" /></template>
          <template #email-data="{ row }"><span class="block max-w-64 truncate" :title="row.email">{{ row.email || '—' }}</span></template>
          <template #phone-data="{ row }"><span class="font-mono text-xs">{{ row.phone || '—' }}</span></template>
          <template #companyId-data="{ row }">{{ scope.companyName(row.companyId) }}</template>
          <template #role-data="{ row }"><span class="capitalize">{{ row.role || '—' }}</span></template>
          <template #active-data="{ row }">
            <UBadge :label="row.active ? 'Active' : 'Inactive'" :color="row.active ? 'green' : 'gray'" variant="subtle" />
          </template>
          <template #details-data="{ row }">
            <UButton color="gray" variant="ghost" size="xs" icon="i-heroicons-chevron-right"
              :aria-label="'Open account for ' + row.name" @click.stop="openParty(row)" />
          </template>
        </UTable>
      </template>
      <template v-if="!selectedParty && !error" #footer>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <p class="text-sm text-gray-500" aria-live="polite">
            {{ status === 'pending' ? 'Loading parties…' : total ? `Showing ${(page - 1) * size + 1} to ${Math.min(page * size, total)} of ${total}` : '0 parties' }}
          </p>
          <UPagination v-if="total > size" v-model="page" :page-count="size" :total="total" :ui="paginationUi" />
        </div>
      </template>
    </UCard>

    <div v-if="selectedParty" class="party-detail-view flex min-w-0 flex-col items-start gap-4 lg:flex-row">
      <aside class="w-full shrink-0 overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 lg:w-72"
        aria-label="Party list">
        <div v-if="error" class="space-y-2 p-3">
          <p class="text-sm" role="alert">{{ billingErrorMessage(error) }}</p>
          <UButton size="xs" color="gray" label="Retry" @click="refresh()" />
        </div>
        <div v-else class="max-h-48 divide-y divide-gray-200 overflow-auto dark:divide-gray-800 lg:max-h-[65vh]"
          :aria-busy="status === 'pending'">
          <p v-if="!rows.length" class="p-4 text-sm text-gray-500" role="status">{{ status === 'pending' ? 'Loading parties…' : 'No parties found' }}</p>
          <button v-for="row in rows" :key="row.key" type="button"
            class="flex w-full items-center gap-3 px-3 py-2.5 text-left focus-visible:outline-primary-500"
            :class="selectedParty.key === row.key ? 'bg-primary-50 dark:bg-primary-950' : 'hover:bg-gray-50 dark:hover:bg-gray-800/50'"
            :aria-current="selectedParty.key === row.key ? 'true' : undefined" @click="openParty(row)">
            <UAvatar :alt="row.name" size="xs" />
            <span class="min-w-0 flex-1">
              <span class="block truncate text-sm font-medium">{{ row.name }}</span>
              <span class="block truncate text-xs text-gray-500">{{ types[row.kind] }} · {{ row.phone || row.email || scope.companyName(row.companyId) }}</span>
            </span>
            <UIcon name="i-heroicons-chevron-right" class="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
          </button>
        </div>
        <div v-if="total > size && !error" class="border-t border-gray-200 p-3 dark:border-gray-800">
          <UPagination v-model="page" :page-count="size" :total="total" :max="3" :ui="paginationUi" />
        </div>
      </aside>
      <ErpPartyAccountPanel :key="selectedParty.key" class="party-account-panel" :party="selectedParty"
        :type-label="types[selectedParty.kind]" :company-name="scope.companyName(selectedParty.companyId)" @close="closeParty" />
    </div>

    <UModal v-model="choosing">
      <UCard>
        <template #header><h2 class="font-semibold">Add party</h2></template>
        <div class="space-y-4">
          <UFormGroup v-if="branchOptions.length > 1" label="Branch" required>
            <USelect v-model="targetId" :options="branchOptions" />
          </UFormGroup>
          <UFormGroup label="Party type" required>
            <USelect v-model="formType" :options="typeOptions" placeholder="Select party type" />
          </UFormGroup>
        </div>
        <template #footer><UButton label="Continue" :disabled="!formType" @click="openForm" /></template>
      </UCard>
    </UModal>
    <BillingAddClient v-if="clientOpen" v-model:model="clientOpen" :fixed-company-id="targetId"
      :client-added="(_id: string, name: string) => added('client', name)" />
    <UModal v-model="distributorOpen" fullscreen :prevent-close="distributorBusy">
      <DistributorForm v-if="distributorOpen" :company-id="targetId" lock-company
        @busy="distributorBusy = $event" @cancel="distributorOpen = false" @saved="added('distributor', $event?.name)" />
    </UModal>
    <UModal v-model="basicOpen" :prevent-close="busy">
      <UCard>
        <template #header><h2 class="font-semibold">{{ activeForm === 'user' ? 'Add user' : 'Add other party' }}</h2></template>
        <form class="space-y-4" @submit.prevent="saveBasic">
          <p v-if="scope.enabled.value" class="text-sm text-gray-500">{{ scope.companyName(targetId) }}</p>
          <UAlert v-if="saveError" color="red" :description="saveError" />
          <fieldset class="space-y-4" :disabled="busy">
            <UFormGroup label="Name" required><UInput v-model="draft.name" required maxlength="150" autofocus /></UFormGroup>
            <UFormGroup label="Email" :required="activeForm === 'user'">
              <UInput v-model="draft.email" type="email" :required="activeForm === 'user'" maxlength="150" />
            </UFormGroup>
            <UFormGroup label="Phone"><UInput v-model="draft.phone" type="tel" maxlength="40" /></UFormGroup>
            <template v-if="activeForm === 'user'">
              <UFormGroup label="Role" required><USelect v-model="draft.role" :options="roles" /></UFormGroup>
              <UFormGroup label="Opening balance" help="Positive if owed to the user, negative if overpaid.">
                <UInput v-model.number="draft.openingBalance" type="number" step="0.01" />
              </UFormGroup>
            </template>
          </fieldset>
          <div class="flex gap-2">
            <UButton type="submit" label="Save" :loading="busy" />
            <UButton type="button" color="gray" label="Cancel" :disabled="busy" @click="basicOpen = false" />
          </div>
        </form>
      </UCard>
    </UModal>
  </section>
  </UDashboardPanelContent>
</template>

<style scoped>
.party-detail-view { animation: party-detail-in 180ms ease-out both; }
.party-account-panel { animation: party-account-in 220ms ease-out both; }
@keyframes party-detail-in {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes party-account-in {
  from { transform: translateX(1rem); }
  to { transform: translateX(0); }
}
@media (prefers-reduced-motion: reduce) {
  .party-detail-view, .party-account-panel { animation: none; }
}
</style>
