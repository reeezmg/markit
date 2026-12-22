import { createError, defineEventHandler, getQuery } from 'h3'
import { pool } from '../../../../../server/db'
import { getReadCompanyIds } from '../../../../../server/utils/organizationReadScope'
import { assertSalesActions, readSalesGrants } from '../../features/erp/billing/sales-access'
import { invoiceListQuery } from '../../features/erp/billing/invoice-lists'
export default defineEventHandler(async event => {
  const grants = await readSalesGrants(event, await getReadCompanyIds(event))
  const ids = [...grants].filter(([, grant]) => grant.actions.includes('viewPayments') || grant.actions.includes('reversePayment')).map(([id]) => id)
  const canCollectPayment = [...grants.values()].some(grant => grant.actions.includes('collectPayment'))
  if (!ids.length && !canCollectPayment) {
    throw createError({ statusCode: 403, statusMessage: 'You do not have customer payment access for this selection.' })
  }
  const params = getQuery(event)
  if (params.export === '1') for (const id of ids) assertSalesActions(grants.get(id), 'exportErpReports')
  const query = invoiceListQuery(ids, params, true)
  const result = await pool.query(query.sql,query.values)
  return { ...result.rows[0], total: Number(result.rows[0].total), canCollectPayment }
})
