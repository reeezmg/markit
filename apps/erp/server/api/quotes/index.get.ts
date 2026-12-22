import { defineEventHandler, getQuery } from 'h3'
import { pool } from '../../../../../server/db'
import { salesDocumentActor } from '../../features/erp/quotes/erp-quotes'
import { quoteListQuery } from '../../features/erp/quotes/quote-list'
import { assertSalesActions } from '../../features/erp/billing/sales-access'

export default defineEventHandler(async event => {
  const { companyId, grant } = await salesDocumentActor(event, 'viewQuotes')
  const params = getQuery(event)
  if (params.export === '1') assertSalesActions(grant, 'exportErpReports')
  const query = quoteListQuery(companyId, params)
  const { rows } = await pool.query(query.sql, query.values)
  return { ...rows[0], total: Number(rows[0].total), permissions: grant.actions }
})
