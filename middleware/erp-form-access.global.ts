import { erpDirectPageActions } from '~/apps/erp/features/erp/shared/utils/erp-sidebar-access'
import type { SalesAccess } from '~/apps/erp/features/erp/shared/utils/sales-access'

import { financePageActions } from '~/apps/finance/utils/finance-permissions'
import { storefrontPageActions } from '~/apps/storefront/utils/storefront-permissions'

export default defineNuxtRouteMiddleware(async to => {
  const path = to.path.replace(/\/$/, '')
  const financeRequired = financePageActions(path)
  const storefrontRequired = storefrontPageActions(path)
  const required = erpDirectPageActions(path, to.query.from === 'distributor-purchase-order' || typeof to.query.poId === 'string')
  if (!required && !storefrontRequired && !financeRequired) return
  const session = useNuxtApp().$auth.session.value
  if (!session?.companyId) return
  const usesActiveCompany = Boolean(storefrontRequired) && path !== '/storefront/settings' && path !== '/cleanup'
  const companyId = !usesActiveCompany && typeof to.query.entryCompany === 'string' && to.query.entryCompany
    ? to.query.entryCompany : session.companyId
  try {
    const result = await useRequestFetch()<{ access: SalesAccess }>('/api/erp-sales-access', { headers: { 'x-company-id': companyId } })
    const actions = result.access.actions;
    if (required?.some(action => !actions.includes(action))) {
      return abortNavigation(createError({ statusCode: 403, statusMessage: 'ERP access is required to open this page.' }))
    }
    if (result.access.apps?.includes('storefront') && storefrontRequired?.some(action => !actions.includes(action))) {
      return abortNavigation(createError({ statusCode: 403, statusMessage: 'Storefront access is required to open this page.' }))
    }
    if (result.access.apps?.includes('finance') && financeRequired?.some(action => !actions.includes(action))) {
      return abortNavigation(createError({ statusCode: 403, statusMessage: 'Finance access is required to open this page.' }))
    }
    return
  } catch (error: any) {
    if (error.statusCode !== 403 && error.statusCode !== 404) throw error
  }
  return abortNavigation(createError({ statusCode: 403, statusMessage: 'Staff access is required to open this page.' }))
})
