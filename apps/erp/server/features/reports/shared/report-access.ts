import { createError, type H3Event } from 'h3'
import { getReadCompanyId, getReadCompanyIds } from '~/server/utils/organizationReadScope'
import { assertSalesActions, readSalesGrants, requireSalesAction } from '../../erp/billing/sales-access'
import type { SalesAction } from '../../../../features/erp/shared/utils/sales-access'

export async function reportCompany(event: H3Event, permission: SalesAction, exporting = false) {
  const companyId = await getReadCompanyId(event)
  const grant = await requireSalesAction(event, companyId, permission)
  if (exporting) assertSalesActions(grant, 'exportErpReports')
  return companyId
}

export async function reportCompanies(event: H3Event, permission: SalesAction, exporting = false) {
  const scoped = await getReadCompanyIds(event)
  const grants = await readSalesGrants(event, scoped)
  const visible = scoped.filter(id => grants.get(id)?.actions.includes(permission))
  if (!visible.length) throw createError({ statusCode: 403, statusMessage: 'Report access is required for this selection.' })
  if (exporting) for (const id of visible) assertSalesActions(grants.get(id), 'exportErpReports')
  return visible
}
