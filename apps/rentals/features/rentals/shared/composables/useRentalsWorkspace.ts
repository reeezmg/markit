import { inject, provide, type InjectionKey, type Ref } from 'vue'
import { emptyRentalPreferences, type RentalPreferenceAccount, type RentalPreferences } from '../../../../utils/rental-preferences'
import type { SalesAction } from '~/apps/erp/features/erp/shared/utils/sales-access'

type Account = { id: string; name: string; type: string }
type Workspace = ReturnType<typeof createWorkspace>
const workspaceKey: InjectionKey<Workspace> = Symbol('rentals')

function createWorkspace(companyId: string) {
  const fetcher = useRequestFetch()
  const headers = { 'x-company-id': companyId }
  const get = <T = any>(view: string, query: Record<string, unknown> = {}) =>
    fetcher<T>('/api/rentals', { query: { view, ...query }, headers, retry: 0 })
  const options = useAsyncData('rental-accounts:' + companyId, () => get<{
    name: string; currency: string; points_value: number; accounts: Account[]; preferences?: RentalPreferences; actions?: SalesAction[]
  }>('options'))
  const accounts = (...types: string[]) => (options.data.value?.accounts || [])
    .filter(account => types.includes(account.type)).map(account => ({ value: account.id, label: account.name }))
  const currency = computed(() => options.data.value?.currency || '')
  const preferences = computed(() => options.data.value?.preferences ?? emptyRentalPreferences())
  const allows = (...actions: SalesAction[]) => actions.every(action => options.data.value?.actions?.includes(action))
  const preferredAccount = (key: RentalPreferenceAccount) => preferences.value.accounts[key]
  async function savePreferences(draft: RentalPreferences) {
    const saved = await fetcher<RentalPreferences>('/api/rentals/preferences', { method: 'PUT', body: draft, headers, retry: 0 })
    if (options.data.value) options.data.value = { ...options.data.value, preferences: saved }
  }
  const link = (path: string, query: Record<string, string> = {}) => ({ path, query: { ...query, entryCompany: companyId } })
  return { companyId, options, get, accounts, currency, link, headers, preferences, preferredAccount, savePreferences, allows }
}

export function provideRentalsWorkspace(companyId: string) {
  const workspace = createWorkspace(companyId)
  provide(workspaceKey, workspace)
  return workspace
}

export function useRentalsWorkspace() {
  const workspace = inject(workspaceKey)
  if (!workspace) throw new Error('Rentals workspace is unavailable')
  return workspace
}

export function useRentalSave() {
  const { headers } = useRentalsWorkspace()
  const busy = ref(false)
  const error = ref('')
  let attempt: { data: string; id: string } | undefined
  async function save<T = any>(body: Record<string, unknown>): Promise<T | undefined> {
    if (busy.value) return
    busy.value = true
    error.value = ''
    const data = JSON.stringify(body)
    try {
      if (attempt?.data !== data) attempt = { data, id: crypto.randomUUID() }
      const result = await $fetch<T>('/api/rentals', { method: 'POST', body: { ...body, requestId: attempt.id }, headers, retry: 0 })
      attempt = undefined
      return result
    } catch (failure) {
      error.value = rentalErrorText(failure)
    } finally {
      busy.value = false
    }
  }
  return { busy, error, save }
}

export function useRentalLookup(view: 'catalog' | 'customers') {
  const { companyId, get } = useRentalsWorkspace()
  const search = ref('')
  const { data, status, error, execute, clear } = useAsyncData('rental-lookup:' + companyId + ':' + view, () => get<any[]>(view, { q: search.value }), { immediate: false })
  return { search, rows: data, status, error, clear, find: () => execute({ dedupe: 'cancel' }) }
}

export function useRentalTable<T extends { rows: any[]; hasMore: boolean } = { rows: any[]; hasMore: boolean }>(
  view: string, filters: Record<string, Ref<string>> = {}, options: { liveSearch?: boolean } = {},
) {
  const { companyId, get } = useRentalsWorkspace()
  const route = useRoute()
  const search = ref(typeof route.query.q === 'string' ? route.query.q.slice(0, 128) : '')
  const applied = ref(search.value)
  const page = ref(1)
  const query = computed(() => ({ q: applied.value, page: page.value,
    ...Object.fromEntries(Object.entries(filters).map(([key, value]) => [key, value.value])) }))
  watch([applied, ...Object.values(filters)], () => { page.value = 1 }, { flush: 'sync' })
  const result = useAsyncData('rental-table:' + companyId + ':' + view, () =>
    get<T>(view, query.value), { watch: [query], dedupe: 'cancel' })
  const applySearch = () => { applied.value = search.value.trim() }
  if (options.liveSearch) watch(search, (_, __, onCleanup) => {
    const timer = setTimeout(applySearch, 250)
    onCleanup(() => clearTimeout(timer))
  })
  return { ...result, search, page, appliedSearch: readonly(applied), applySearch }
}
