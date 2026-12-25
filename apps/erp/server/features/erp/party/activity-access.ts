import type { SalesAction } from '~/apps/erp/features/erp/shared/utils/sales-access'
import type { SalesGrant } from '~/apps/erp/server/features/erp/billing/sales-access'

export const erpDirectoryPartyKinds = ['client', 'user', 'distributor', 'other', 'investor'] as const
export type ErpDirectoryPartyKind = typeof erpDirectoryPartyKinds[number]

export function canReadPartyFinance(grant: SalesGrant, action: SalesAction) {
  return grant.apps?.includes('finance')
    ? grant.actions.includes(action)
    : ['admin', 'manager', 'accountant'].includes(grant.role)
}

export function canReadParty(grant: SalesGrant, kind: ErpDirectoryPartyKind) {
  switch (kind) {
    case 'client': return !grant.apps?.includes('crm') || grant.actions.includes('viewCrmClients')
    case 'user': return ['admin', 'manager'].includes(grant.role)
    case 'distributor': return grant.actions.includes('viewDistributors')
    case 'investor': return canReadPartyFinance(grant, 'finance.investments.view')
    case 'other': return true
  }
}
