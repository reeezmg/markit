import { useErpAccess } from '~/apps/erp/features/erp/shared/composables/useErpAccess'
import type { SalesAction, StaffAccessApp } from '~/apps/erp/features/erp/shared/utils/sales-access'

export async function useStaffPermission(app: StaffAccessApp, activeCompany = false) {
  const scope = useCompanyScope()
  const session = useNuxtApp().$auth.session
  const companyId = computed(() => activeCompany ? session.value?.companyId || '' : scope.companyId.value)
  const access = await useErpAccess(activeCompany ? {
    ...scope,
    companyId,
    readIds: computed(() => [companyId.value]),
    fetch: (url, options) => scope.fetch(url, {
      ...options,
      headers: { ...options?.headers, 'x-company-id': companyId.value, 'x-company-filter': companyId.value },
    }),
  } : scope)
  return Object.assign(
    (action: SalesAction) => access.available(companyId.value) &&
      (!access.configured(app, companyId.value) || access(action, companyId.value)),
    { shared: (action: SalesAction) => access(action, companyId.value) },
  )
}
