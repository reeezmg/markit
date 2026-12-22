import { createError, type H3Event } from 'h3'
import { readSalesGrants } from '~/apps/erp/server/features/erp/billing/sales-access'
import type { SalesAction } from '~/apps/erp/features/erp/shared/utils/sales-access'
import { requireRequestCompanyId } from '~/server/utils/companyRequestScope'

const orderRequestActions = {
  return: ['viewOrderReturns', 'manageOrderReturns'],
  exchange: ['viewOrderExchanges', 'manageOrderExchanges'],
} as const satisfies Record<string, readonly SalesAction[]>

export async function orderRequestAccess(event: H3Event, write = false, requestedType?: string) {
  const companyId = await requireRequestCompanyId(event)
  const grant = (await readSalesGrants(event, [companyId])).get(companyId)
  const types = Object.entries(orderRequestActions).filter(([type, [view, manage]]) =>
    (!requestedType || type === requestedType) && grant?.actions.includes(view) && (!write || grant.actions.includes(manage)),
  ).map(([type]) => type)
  if (!grant || !types.length) throw createError({ statusCode: 403, statusMessage: 'Order request access is required for this branch.' })
  return { companyId, userId: grant.userId, types }
}
