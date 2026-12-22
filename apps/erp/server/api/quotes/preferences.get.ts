import { defineEventHandler, setHeader } from 'h3'
import { pool } from '../../../../../server/db'
import { salesDocumentActor } from '../../features/erp/quotes/erp-quotes'
import { readQuotePreferences } from '../../features/erp/quotes/quote-preferences'
import { readQuoteDocumentCompany } from '../../features/erp/quotes/quote-document'
export default defineEventHandler(async event => {
  const { companyId, grant } = await salesDocumentActor(event, 'viewQuotes')
  setHeader(event, 'Cache-Control', 'no-store')
  return { preferences: await readQuotePreferences(pool, companyId), company: await readQuoteDocumentCompany(pool, companyId), canManage: grant.actions.includes('manageQuotePreferences'), permissions: grant.actions }
})
