import { readSalesGrantsForActor } from '~/apps/erp/server/features/erp/billing/sales-access'
import { storefrontUsesAws } from './storefrontTransport'

export async function hasStorefrontMcpAccess(actor: { userId: string; companyId: string }, write: boolean) {
  const { userId, companyId } = actor
  const grants = await readSalesGrantsForActor({ id: userId, companyId }, [companyId])
  const grant = grants.get(companyId)
  return Boolean(grant?.actions.includes('storefront.editor.view')
    && (!write || grant.actions.includes('storefront.editor.edit'))
    && await storefrontUsesAws(companyId))
}
