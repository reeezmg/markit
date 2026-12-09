import { defineEventHandler, setHeader } from 'h3'
import { pool } from '../../../../../server/db'
import { quoteCompany } from '../../features/erp/quotes/erp-quotes'
import { readQuotePreferences } from '../../features/erp/quotes/quote-preferences'
import { readQuoteDocumentCompany } from '../../features/erp/quotes/quote-document'
export default defineEventHandler(async event => {
  const { companyId } = await quoteCompany(event)
  const session = await requireAuthSession(event)
  setHeader(event, 'Cache-Control', 'no-store')
  return { preferences: await readQuotePreferences(pool, companyId), company: await readQuoteDocumentCompany(pool, companyId), canManage: ['admin', 'manager', 'accountant'].includes(session.data.role) }
})
