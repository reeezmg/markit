import { defineEventHandler, getQuery } from 'h3'
import { pool } from '../../../../../server/db'
import { quoteCompany } from '../../features/erp/quotes/erp-quotes'
import { quoteListQuery } from '../../features/erp/quotes/quote-list'

export default defineEventHandler(async event => {
  const { companyId } = await quoteCompany(event)
  const query = quoteListQuery(companyId, getQuery(event))
  const { rows } = await pool.query(query.sql, query.values)
  return { ...rows[0], total: Number(rows[0].total) }
})
