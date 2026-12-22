import { defineEventHandler, setHeader } from 'h3'
import { pool } from '../../../../../server/db'
import { salesDocumentActor } from '../../features/erp/quotes/erp-quotes'
import { readQuotePreferences } from '../../features/erp/quotes/quote-preferences'
export default defineEventHandler(async event => {
  const { companyId, grant } = await salesDocumentActor(event, 'viewSalesOrders')
  setHeader(event, 'Cache-Control', 'no-store')
  return { preferences: await readQuotePreferences(pool, companyId, 'sales-orders'), canManage: grant.actions.includes('manageSalesOrderPreferences'), permissions: grant.actions }
})
