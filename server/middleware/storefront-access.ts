import { createError, defineEventHandler, getRequestURL } from 'h3'
import { storefrontApiActions } from '~/apps/storefront/utils/storefront-permissions'
import { readSalesGrants } from '~/apps/erp/server/features/erp/billing/sales-access'
import type { SalesAction } from '~/apps/erp/features/erp/shared/utils/sales-access'
import { requireRequestCompanyId } from '~/server/utils/companyRequestScope'

const sharedShippingViews: Record<string, SalesAction[]> = {
  '/api/ecommerce-cms/shipping/providers': ['viewOrderPickups'],
  '/api/ecommerce-cms/shipping/track-bulk': ['viewOrderReturns', 'viewOrderExchanges', 'viewDeliveryExceptions'],
}

export default defineEventHandler(async event => {
  const path = getRequestURL(event).pathname
  const required = storefrontApiActions(path, event.method)
  if (!required) return
  const session = await requireAuthSession(event)
  // Cleanup and the carrier test already use a verified request branch. CMS and AI use the active branch.
  const companyId = path.startsWith('/api/cleanup/') || path === '/api/ecommerce-cms/shipping/test'
    ? await requireRequestCompanyId(event)
    : session.data.companyId
  const grant = (await readSalesGrants(event, [companyId])).get(companyId)
  const hasSharedView = sharedShippingViews[path]?.some(action => grant?.actions.includes(action))
  if (!grant || (grant.apps?.includes('storefront') && !hasSharedView && required.some(action => !grant.actions.includes(action)))) {
    throw createError({ statusCode: 403, statusMessage: 'Your Storefront permissions do not allow this action in this branch.' })
  }
  event.context.storefrontGrant = grant
})
