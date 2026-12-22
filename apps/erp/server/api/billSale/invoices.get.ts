import { defineEventHandler, getQuery } from 'h3'
import { pool } from '../../../../../server/db'
import { getReadCompanyIds } from '../../../../../server/utils/organizationReadScope'
import { assertSalesActions, readSalesGrants } from '../../features/erp/billing/sales-access'
import { invoiceListQuery } from '../../features/erp/billing/invoice-lists'
export default defineEventHandler(async event => {
  const ids = await getReadCompanyIds(event)
  const grants = await readSalesGrants(event, ids)
  const params = getQuery(event)
  if (params.export === '1') {
    for (const grant of grants.values()) {
      const visible = params.collection === '1' ? grant.actions.includes('collectPayment') : grant.sales !== 'none'
      if (visible) assertSalesActions(grant, 'exportErpReports')
    }
  }
  const query = params.collection === '1'
    ? invoiceListQuery(ids.filter(id => grants.get(id)?.actions.includes('collectPayment')), { ...params, collectible: '1', state: 'unpaid' })
    : invoiceListQuery(ids, params, false, grants)
  const result = await pool.query(query.sql,query.values)
  return {...result.rows[0],total:Number(result.rows[0].total)}
})
