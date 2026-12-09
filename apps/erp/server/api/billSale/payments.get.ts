import { defineEventHandler, getQuery } from 'h3'
import { pool } from '../../../../../server/db'
import { getReadCompanyIds } from '../../../../../server/utils/organizationReadScope'
import { invoiceListQuery } from '../../features/erp/billing/invoice-lists'
export default defineEventHandler(async event => {
  const query = invoiceListQuery(await getReadCompanyIds(event), getQuery(event),true)
  const result = await pool.query(query.sql,query.values)
  return {...result.rows[0],total:Number(result.rows[0].total)}
})
