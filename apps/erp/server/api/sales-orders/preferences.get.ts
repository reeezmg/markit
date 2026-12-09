import { defineEventHandler, setHeader } from 'h3'
import { pool } from '../../../../../server/db'
import { quoteCompany } from '../../features/erp/quotes/erp-quotes'
import { readQuotePreferences } from '../../features/erp/quotes/quote-preferences'
export default defineEventHandler(async event => {
  const { companyId } = await quoteCompany(event)
  const session = await requireAuthSession(event)
  setHeader(event, 'Cache-Control', 'no-store')
  return { preferences: await readQuotePreferences(pool, companyId, 'sales-orders'), canManage: ['admin', 'manager', 'accountant'].includes(session.data.role) }
})
