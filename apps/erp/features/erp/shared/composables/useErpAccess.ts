import type { SalesAccess, SalesAction, StaffAccessApp } from '../utils/sales-access'
import { useId, type Ref } from 'vue'

type AccessResponse = { companies: ({ id: string; canManage?: boolean } & SalesAccess)[] }
type AccessScope = {
  ready: Promise<void>
  companyId: Ref<string>
  readIds: Readonly<Ref<string[]>>
  fetch<T>(url: string, options?: any): Promise<T>
}

export async function useErpAccess(scope: AccessScope) {
  // Register during setup. The request waits for the form or table to resolve its branch.
  const accessRequest = useAsyncData(
    `erp-access:${useId()}`,
    async () => {
      await scope.ready
      return scope.fetch<AccessResponse>('/api/erp-sales-access', { query: { selection: '1' } })
    },
    { watch: [scope.companyId, () => scope.readIds.value.join(',')] },
  )
  await scope.ready
  const { data } = await accessRequest
  const grant = (companyId = scope.companyId.value) => data.value?.companies.find(company => company.id === companyId)
  return Object.assign(
    (action: SalesAction, companyId?: string) => grant(companyId)?.actions.includes(action) === true,
    {
      sales: (companyId?: string) => grant(companyId)?.sales ?? 'none',
      available: (companyId?: string) => grant(companyId) !== undefined,
      manage: (companyId?: string) => grant(companyId)?.canManage === true,
      configured: (app: StaffAccessApp, companyId?: string) => grant(companyId)?.apps?.includes(app) === true,
    },
  )
}
