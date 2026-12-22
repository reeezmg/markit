import { createError, defineEventHandler, getRequestURL } from 'h3'
import { financeStatementActions, type FinancePermission } from '~/apps/finance/utils/finance-permissions'
import { readSalesGrants } from '~/apps/erp/server/features/erp/billing/sales-access'
import { requireRequestCompanyId } from '~/server/utils/companyRequestScope'

const archive = /^\/api\/accounts\/(?:cashledger|primaryledger|secondaryledger|taxledger|creditledger|cash-ledger\.pdf|bank-ledger\.pdf)\/?$/

export default defineEventHandler(async event => {
  const path = getRequestURL(event).pathname
  const statement = path.startsWith('/api/statement/')
  if (!statement && !archive.test(path)) return
  const companyId = await requireRequestCompanyId(event)
  const grant = (await readSalesGrants(event, [companyId])).get(companyId)
  const required: FinancePermission[] = statement ? financeStatementActions(path, event.method) : ['finance.archives.view']
  if (!grant || (grant.apps?.includes('finance') && required.some(action => !grant.actions.includes(action)))) {
    throw createError({ statusCode: 403, statusMessage: 'Your Finance permissions do not allow this action in this branch.' })
  }
})
